import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const pluginRoot = path.join(root, '.vibe', 'plugins');
const errors = [];
const counts = { plugins: 0, skills: 0, agents: 0, rules: 0, knowledgeSyncs: 0, knowledgeFiles: 0, mcpDocRefs: 0, versionDocRefs: 0, resourceRefs: 0, hooks: 0, hookSmokeTests: 0, hookMatchChecks: 0, scriptChecks: 0, triggerAdvisories: 0, evalCases: 0, evalPyFiles: 0, guides: 0, guideRefs: 0 };
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
// Minimum k6 version required for `k6 x mcp` (qa_k6 in .vibe/config.toml)
const K6_MIN_VERSION = [0, 50, 0];
// The Vibe host rejects plugin agent documents whose description exceeds 300 chars at load time.
// The validator must enforce the same limit, otherwise it passes while the host refuses to load the agent.
const AGENT_DESCRIPTION_MAX = 300;
// The Vibe host loads <plugin>/ai.mistral.vibe/knowledge/*/KNOWLEDGE.md and validates each
// folder against its _KnowledgeMetadata model (Vibe 3.2.10 host source, vibe/core/plugins/_native.py,
// _load_knowledge). An invalid folder is skipped at load with a plugin.knowledge.invalid issue —
// the same load-error channel that rejects over-long agent descriptions — so the validator
// mirrors those limits here and CI fails before the host does.
const KNOWLEDGE_NAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const KNOWLEDGE_NAME_MAX = 64;
const KNOWLEDGE_DESCRIPTION_MIN = 5;
const KNOWLEDGE_DESCRIPTION_MAX = 300;
const KNOWLEDGE_DISPLAY_NAME_MAX = 100;
const KNOWLEDGE_ICON_MAX = 16;
const KNOWLEDGE_FOLDERS_MAX = 100;
const KNOWLEDGE_ENTRYPOINT_BYTES_MAX = 256 * 1024;
// The Vibe host rejects plugin skill documents whose description exceeds 1024 chars at load time
// (vibe/core/plugins/_native.py, skill metadata description field). The validator must enforce the same
// limit, otherwise it passes while the host refuses to load the skill.
const SKILL_DESCRIPTION_MAX = 1024;
function fail(message) {
  errors.push(message);
}

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function walk(directory, predicate = () => true, output = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(file, predicate, output);
    else if (predicate(file)) output.push(file);
  }
  return output.sort();
}

function parseJson(file) {
  try {
    return JSON.parse(read(file));
  } catch (error) {
    fail(`${file}: invalid JSON: ${error.message}`);
    return null;
  }
}

function frontmatter(file) {
  const text = read(file);
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) {
    fail(`${file}: missing frontmatter`);
    return {};
  }
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (field) fields[field[1]] = field[2].trim().replace(/^['"]|['"]$/g, '');
  }
  return fields;
}
const SCRIPT_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs']);

function scriptStem(file) {
  const base = path.basename(file);
  const ext = path.extname(base).toLowerCase();
  return SCRIPT_EXTENSIONS.has(ext) ? base.slice(0, base.length - ext.length) : null;
}

// Fails when a doc references a repo file that does not exist at that path, while a file
// with the same basename (or the same script stem, catching .js -> .ts renames) exists under
// the same top-level directory — i.e. the file moved and the reference is stale. Example
// paths invented for other projects (basename not present in this repo) are ignored on purpose.
function stripFrontmatter(text) {
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
}

// rules/*.md files have derived copies at <plugin>/ai.mistral.vibe/knowledge/<name>/KNOWLEDGE.md
// (same body, adjusted frontmatter, plus an appended "## Vibe scope note" section). Fail when a
// copy drifts from its source rule, so a future edit cannot silently desynchronize the two.
function firstSentence(text) {
  const match = text.match(/^(.*?[.!?])(\s+(?=[A-Z"“”'])|$)/s);
  return match ? match[1] : text;
}


function withTempDir(callback) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-testers-validator-'));
  try {
    return callback(directory);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function parseTomlStringArray(raw) {
  const items = [];
  let index = 0;
  const skipWsAndComments = () => {
    for (;;) {
      while (index < raw.length && /[\s,]/.test(raw[index])) index += 1;
      if (index < raw.length && raw[index] === '#') {
        while (index < raw.length && raw[index] !== '\n') index += 1;
        continue;
      }
      return;
    }
  };
  while (index < raw.length) {
    skipWsAndComments();
    if (index >= raw.length) break;
    const quote = raw[index];
    if (quote !== '"' && quote !== "'") {
      throw new Error(`unexpected character ${JSON.stringify(quote)} at offset ${index}`);
    }
    index += 1;
    let value = '';
    for (;;) {
      if (index >= raw.length) throw new Error('unterminated string');
      const ch = raw[index];
      if (ch === quote) {
        index += 1;
        break;
      }
      if (quote === '"' && ch === '\\') {
        const escapes = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\' };
        value += escapes[raw[index + 1]] ?? raw[index + 1];
        index += 2;
        continue;
      }
      value += ch;
      index += 1;
    }
    items.push(value);
  }
  return items;
}


export {
  root, pluginRoot, errors, counts, SEMVER, K6_MIN_VERSION, AGENT_DESCRIPTION_MAX, SKILL_DESCRIPTION_MAX,
  KNOWLEDGE_NAME_PATTERN, KNOWLEDGE_NAME_MAX, KNOWLEDGE_DESCRIPTION_MIN, KNOWLEDGE_DESCRIPTION_MAX,
  KNOWLEDGE_DISPLAY_NAME_MAX, KNOWLEDGE_ICON_MAX, KNOWLEDGE_FOLDERS_MAX, KNOWLEDGE_ENTRYPOINT_BYTES_MAX,
  SCRIPT_EXTENSIONS,
  fail, read, walk, parseJson, frontmatter, stripFrontmatter, firstSentence, scriptStem, parseTomlStringArray, withTempDir,
};
