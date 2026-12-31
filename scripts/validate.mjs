import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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

function checkPlugins() {
  const directories = fs.readdirSync(pluginRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const directory of directories) {
    const manifestPath = path.join(pluginRoot, directory, 'plugin.json');
    if (!fs.existsSync(manifestPath)) {
      fail(`missing plugin manifest: ${manifestPath}`);
      continue;
    }
    const manifest = parseJson(manifestPath);
    if (manifest) {
      if (manifest.name !== directory) fail(`${manifestPath}: name does not match folder`);
      if (typeof manifest.version !== 'string' || !SEMVER.test(manifest.version)) {
        fail(`${manifestPath}: version missing or not semver (got ${JSON.stringify(manifest.version)})`);
      }
      if (typeof manifest.description !== 'string' || !manifest.description.trim()) {
        fail(`${manifestPath}: description missing or empty`);
      }
      if (!Array.isArray(manifest.keywords) || manifest.keywords.length === 0) {
        fail(`${manifestPath}: keywords missing or empty array`);
      } else {
        const seen = new Set();
        const duplicates = new Set();
        for (const keyword of manifest.keywords) {
          if (seen.has(keyword)) duplicates.add(keyword);
          seen.add(keyword);
        }
        for (const keyword of duplicates) fail(`${manifestPath}: duplicate keyword ${JSON.stringify(keyword)}`);
      }
    }
    counts.plugins += 1;
  }
}

function checkGuideReferences() {
  const directories = fs.readdirSync(pluginRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const directory of directories) {
    const pluginDirectory = path.join(pluginRoot, directory);
    const readmePath = path.join(pluginDirectory, 'README.md');
    const guidePath = path.join(pluginDirectory, 'GUIDE.md');
    if (!fs.existsSync(readmePath)) continue;
    const lines = read(readmePath).split(/\r?\n/);

    if (fs.existsSync(guidePath)) {
      counts.guides += 1;
      const text = lines.join('\n');
      if (/\bno guides?\b/i.test(text) || /without (?:any )?guides?\b/i.test(text)) {
        fail(`${readmePath}: claims no guides but ${guidePath} exists`);
      }
    }

    const guidesSection = lines.findIndex((line) => /^##\s+Guides?\s*$/i.test(line));
    if (guidesSection < 0) continue;
    const section = [];
    for (let index = guidesSection + 1; index < lines.length && !/^##\s/.test(lines[index]); index += 1) {
      section.push(lines[index]);
    }
    const referenced = [];
    for (const line of section) {
      for (const match of line.matchAll(/([\w./-]*GUIDE\.md)\b/gi)) referenced.push(match[1]);
    }
    for (const ref of referenced) {
      counts.guideRefs += 1;
      if (!fs.existsSync(path.resolve(pluginDirectory, ref))) {
        fail(`${readmePath}: Guides section references missing file ${ref}`);
      }
    }
    if (fs.existsSync(guidePath) && !referenced.some((ref) => path.resolve(pluginDirectory, ref) === guidePath)) {
      fail(`${readmePath}: has a Guides section but does not list ${guidePath}`);
    }
  }
}

function checkSkills() {
  const files = walk(pluginRoot, (file) => file.endsWith('SKILL.md'));
  const skillsByName = new Map();
  for (const file of files) {
    const fields = frontmatter(file);
    for (const key of ['name', 'description', 'user-invocable']) {
      if (fields[key] === undefined) fail(`${file}: missing ${key}`);
      else if (!fields[key].trim()) fail(`${file}: empty ${key}`);
    }
    if (fields.name && fields.name !== path.basename(path.dirname(file))) {
      fail(`${file}: frontmatter name does not match folder`);
    }
    if (fields.name) {
      if (skillsByName.has(fields.name)) fail(`${file}: duplicate skill name ${fields.name}`);
      skillsByName.set(fields.name, { file, fields });
    }
    if (fields['disable-model-invocation'] && !['true', 'false'].includes(fields['disable-model-invocation'])) {
      fail(`${file}: invalid disable-model-invocation value`);
    }
    counts.skills += 1;
  }
  return skillsByName;
}

function checkAlwaysOnInvariantParity(skillsByName) {
  const configPath = path.join(pluginRoot, 'always-on-skills', 'hooks', 'always-on-skills.json');
  const config = parseJson(configPath);
  if (!config) return;
  if (!Array.isArray(config.skills)) {
    fail(`${configPath}: skills must be an array`);
    return;
  }

  const configuredNames = new Set();
  for (const skill of config.skills) {
    if (!skill.name || !skill.invariant) {
      fail(`${configPath}: every skill needs name and invariant`);
      continue;
    }
    if (configuredNames.has(skill.name)) fail(`${configPath}: duplicate skill ${skill.name}`);
    configuredNames.add(skill.name);

    const entry = skillsByName.get(skill.name);
    if (!entry) {
      fail(`${configPath}: skill not found: ${skill.name}`);
      continue;
    }
    const invariant = entry.fields['always-on-invariant'];
    if (!invariant) {
      fail(`${entry.file}: missing always-on-invariant required by ${configPath}`);
    } else if (invariant !== skill.invariant) {
      fail(`${entry.file}: always-on-invariant does not match ${configPath} for ${skill.name}`);
    }
  }

  for (const [name, entry] of skillsByName) {
    if (entry.fields['always-on-invariant'] && !configuredNames.has(name)) {
      fail(`${entry.file}: always-on-invariant is not referenced by ${configPath}`);
    }
  }
}

// Script extensions whose stem (basename without extension) identifies the same file —
// a .js -> .ts rename must not let a stale reference slip through.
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
function checkRepoPathReferences() {
  const files = walk(root, (file) => (file.endsWith('.md') || (file.endsWith('.toml') && file.includes(`${path.sep}agents${path.sep}`)))
    && !file.includes('node_modules') && !file.includes(`${path.sep}.git${path.sep}`));
  for (const file of files) {
    const text = read(file);
    for (const match of text.matchAll(/(?<![\w-])(?:\.\/)?((?:tests|docs|scripts|\.vibe|\.k6|\.github)\/[A-Za-z0-9_./-]+)/g)) {
      const ref = match[1];
      if (!/\.[a-z0-9]+$/i.test(ref)) continue; // only file-like references, not directories
      if (fs.existsSync(path.join(root, ref))) continue;
      const topDir = path.join(root, ref.split('/')[0]);
      if (!fs.existsSync(topDir)) continue;
      const refStem = scriptStem(ref);
      const moved = walk(topDir, (candidate) => {
        if (path.basename(candidate) === path.basename(ref)) return true;
        const candidateStem = scriptStem(candidate);
        return refStem !== null && candidateStem !== null && candidateStem === refStem;
      });
      if (moved.length) {
        fail(`${file}: references ${ref}, but that file lives at ${path.relative(root, moved[0])} — stale path, update the reference`);
      }
    }
  }
}

function checkRules() {
  const files = walk(pluginRoot, (file) => file.includes(`${path.sep}rules${path.sep}`) && file.endsWith('.md'));
  for (const file of files) {
    const fields = frontmatter(file);
    if (fields.description === undefined || !fields.description.trim()) {
      fail(`${file}: rules file needs a non-empty frontmatter description`);
    }
    counts.rules += 1;
  }
  return files;
}

function stripFrontmatter(text) {
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
}

// rules/*.md files have derived copies at <plugin>/ai.mistral.vibe/knowledge/<name>/KNOWLEDGE.md
// (same body, adjusted frontmatter, plus an appended "## Vibe scope note" section). Fail when a
// copy drifts from its source rule, so a future edit cannot silently desynchronize the two.
function checkKnowledgeSync(ruleFiles) {
  for (const ruleFile of ruleFiles) {
    const name = path.basename(ruleFile, '.md');
    const pluginDir = path.dirname(path.dirname(ruleFile));
    const knowledgeFile = path.join(pluginDir, 'ai.mistral.vibe', 'knowledge', name, 'KNOWLEDGE.md');
    if (!fs.existsSync(knowledgeFile)) continue;
    const source = stripFrontmatter(read(ruleFile)).trim();
    const copy = stripFrontmatter(read(knowledgeFile)).replace(/\r?\n## Vibe scope note[\s\S]*$/, '').trim();
    if (source !== copy) {
      fail(`${knowledgeFile}: body drifted from ${path.relative(root, ruleFile)} — update the copy (frontmatter and the trailing "## Vibe scope note" section are excluded from the comparison)`);
    }
    counts.knowledgeSyncs += 1;
  }
}

// Mirrors the host's knowledge loading rules (see the constants above): every folder under
// <plugin>/ai.mistral.vibe/knowledge/ needs a KNOWLEDGE.md whose frontmatter satisfies
// _KnowledgeMetadata, and the frontmatter name must equal the folder name.
function checkKnowledgeHostConstraints() {
  for (const pluginName of fs.readdirSync(pluginRoot)) {
    const knowledgeRoot = path.join(pluginRoot, pluginName, 'ai.mistral.vibe', 'knowledge');
    if (!fs.existsSync(knowledgeRoot)) continue;
    const folders = fs.readdirSync(knowledgeRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      .map((entry) => entry.name);
    if (folders.length > KNOWLEDGE_FOLDERS_MAX) {
      fail(`${knowledgeRoot}: ${folders.length} knowledge folders exceeds the host limit of ${KNOWLEDGE_FOLDERS_MAX}`);
    }
    for (const folder of folders) {
      const file = path.join(knowledgeRoot, folder, 'KNOWLEDGE.md');
      if (!fs.existsSync(file)) {
        fail(`${file}: knowledge folder "${folder}" has no KNOWLEDGE.md (the host skips the folder with plugin.knowledge.invalid)`);
        continue;
      }
      const size = fs.statSync(file).size;
      if (size > KNOWLEDGE_ENTRYPOINT_BYTES_MAX) {
        fail(`${file}: KNOWLEDGE.md is ${size} bytes, over the host entrypoint limit of ${KNOWLEDGE_ENTRYPOINT_BYTES_MAX}`);
      }
      const fields = frontmatter(file);
      const name = (fields.name || '').trim();
      if (!name) {
        fail(`${file}: knowledge frontmatter needs a name`);
      } else {
        if (name.length > KNOWLEDGE_NAME_MAX || !KNOWLEDGE_NAME_PATTERN.test(name)) {
          fail(`${file}: knowledge name "${name}" violates the host pattern ^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$ (max ${KNOWLEDGE_NAME_MAX} chars)`);
        }
        if (name !== folder) {
          fail(`${file}: knowledge name "${name}" must match its directory "${folder}" (the host rejects mismatches)`);
        }
      }
      const description = (fields.description || '').trim();
      if (description.length < KNOWLEDGE_DESCRIPTION_MIN || description.length > KNOWLEDGE_DESCRIPTION_MAX) {
        fail(`${file}: knowledge description is ${description.length} chars; the host requires ${KNOWLEDGE_DESCRIPTION_MIN}-${KNOWLEDGE_DESCRIPTION_MAX}`);
      }
      const displayName = (fields.display_name || '').trim();
      if (displayName && displayName.length > KNOWLEDGE_DISPLAY_NAME_MAX) {
        fail(`${file}: knowledge display_name is ${displayName.length} chars; the host allows at most ${KNOWLEDGE_DISPLAY_NAME_MAX}`);
      }
      const icon = (fields.icon || '').trim();
      if (icon && icon.length > KNOWLEDGE_ICON_MAX) {
        fail(`${file}: knowledge icon is ${icon.length} chars; the host allows at most ${KNOWLEDGE_ICON_MAX}`);
      }
      counts.knowledgeFiles += 1;
    }
  }
}

// The index table shows only the first sentence of each frontmatter description.
function firstSentence(text) {
  const match = text.match(/^(.*?[.!?])(\s+(?=[A-Z"“”'])|$)/s);
  return match ? match[1] : text;
}

function buildSkillsIndex(skillsByName) {
  const rows = [...skillsByName.values()].map(({ file, fields }) => ({
    plugin: path.relative(pluginRoot, file).split(path.sep)[0],
    name: fields.name,
    type: fields['disable-model-invocation'] === 'true' ? 'command' : 'skill',
    description: firstSentence(fields.description),
  }));
  rows.sort((a, b) => (a.plugin === b.plugin
    ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
    : (a.plugin < b.plugin ? -1 : 1)));
  const commands = rows.filter((row) => row.type === 'command').length;
  const pluginsWithSkills = new Set(rows.map((row) => row.plugin)).size;
  const lines = [
    '# Skills Index',
    '',
    `All ${rows.length} skills shipped in this project, one row per \`SKILL.md\` under \`.vibe/plugins/\`,`,
    'generated from the skill frontmatter and sorted by plugin, then skill name.',
    '',
    '## Command vs. skill convention',
    '',
    'Every skill here is `user-invocable: true`, so the user can start any of them with `/name`.',
    'The **Type** column comes from `disable-model-invocation` in the frontmatter:',
    '',
    '- **command** — `disable-model-invocation: true`. The model never starts it on its own;',
    '  the user invokes it explicitly. By convention it has an imperative name (e.g. `fix-tests`)',
    '  and delegates to its gerund counterpart.',
    '- **skill** — `disable-model-invocation: false`. Model-invocable know-how the agent picks up',
    '  on its own based on the description. By convention it has a gerund name (e.g.',
    '  `fixing-tests`) and holds the shared `resources/` and the actual instructions.',
    '',
    'The **Description** column is the first sentence of the frontmatter `description`.',
    '',
    `Counts: ${commands} commands, ${rows.length - commands} skills, ${pluginsWithSkills} plugins with skills.`,
    '',
    '| Plugin | Skill | Type | Description |',
    '| --- | --- | --- | --- |',
    ...rows.map((row) => `| ${row.plugin} | ${row.name} | ${row.type} | ${row.description} |`),
  ];
  return `${lines.join('\n')}\n`;
}

function checkSkillsIndex(skillsByName) {
  const indexPath = path.join(root, 'docs', 'skills-index.md');
  const expected = buildSkillsIndex(skillsByName);
  if (process.argv.includes('--write-index')) {
    fs.writeFileSync(indexPath, expected);
    console.log(`skills index regenerated: ${indexPath}`);
    return;
  }
  if (!fs.existsSync(indexPath)) {
    fail(`missing ${indexPath} (regenerate with: node scripts/validate.mjs --write-index)`);
    return;
  }
  if (read(indexPath) !== expected) {
    fail(`${indexPath} is stale; regenerate with: node scripts/validate.mjs --write-index`);
  }
}

// Advisory (non-blocking): pairs of model-invocable skills whose descriptions share rare
// trigger vocabulary without naming each other are activation-collision risks (two skills
// competing for the same request, selection effectively random). A token heuristic like
// this has false positives, so it REPORTS instead of failing — the list is printed on every
// run so new overlaps become visible in CI logs when a skill is added or reworded. Pairs
// whose descriptions already name each other are exempt: that sentence is the disambiguation.
const TRIGGER_STOPWORDS = new Set(('a an the and or of to in on for with without when use uses using used is are be been being this that these those it its as at by from into about over after before between not no can could should would may might must will shall do does did done make makes made making you your we our they their them he she his her my me i if then than so such per via etc each every any all some many much more most other another both few own same too very just also only skill skills agent agents prompt prompts instruction instructions project collection asset assets new existing current given based within across onto upon among while').split(' '));

// Readability overrides for common words whose crude stems look like rare trigger
// tokens ("covers" -> "cov", "names" -> "nam"). These are not stopwords: keeping
// the words preserves advisory pair membership while making the log understandable.
const TRIGGER_STEM_EXCEPTIONS = new Map([
  ['covers', 'cover'],
  ['names', 'name'],
  ['plus', 'plus'],
  ['always', 'always'],
]);

function triggerStem(word) {
  if (TRIGGER_STEM_EXCEPTIONS.has(word)) return TRIGGER_STEM_EXCEPTIONS.get(word);
  for (const suffix of ['ing', 'ers', 'ies', 'es', 's']) {
    if (word.length > suffix.length + 2 && word.endsWith(suffix)) {
      return suffix === 'ies' ? `${word.slice(0, -suffix.length)}y` : word.slice(0, -suffix.length);
    }
  }
  return word;
}

function triggerTokens(text) {
  const words = (text.toLowerCase().match(/[a-z][a-z0-9+.#-]*/g) || []).map((w) => w.replace(/[.+#-]+$/, ''));
  return new Set(words.filter((w) => w.length > 2 && !TRIGGER_STOPWORDS.has(w)).map(triggerStem));
}

function checkSkillTriggerCollisions(skillsByName) {
  const skills = [...skillsByName.values()].filter(({ fields }) => fields['disable-model-invocation'] !== 'true');
  const tokenSets = new Map(skills.map(({ fields }) => [fields.name, triggerTokens(fields.description || '')]));
  const df = new Map();
  for (const tokens of tokenSets.values()) {
    for (const token of tokens) df.set(token, (df.get(token) || 0) + 1);
  }
  const crossRefs = (from, to) => {
    const desc = (from.description || '').toLowerCase();
    return desc.includes(to.name) || desc.includes(to.name.replace(/-/g, ' '));
  };

  const pairs = [];
  for (let i = 0; i < skills.length; i += 1) {
    for (let j = i + 1; j < skills.length; j += 1) {
      const a = skills[i].fields;
      const b = skills[j].fields;
      const aTokens = tokenSets.get(a.name);
      const bTokens = tokenSets.get(b.name);
      const shared = [...aTokens].filter((t) => bTokens.has(t));
      const distinctive = shared.filter((t) => (df.get(t) || 0) <= 4); // shared AND rare across the collection
      if (distinctive.length < 3) continue;
      if (crossRefs(a, b) || crossRefs(b, a)) continue;
      const union = new Set([...aTokens, ...bTokens]);
      pairs.push({ a: a.name, b: b.name, distinctive: distinctive.sort(), jaccard: shared.length / union.size });
    }
  }
  pairs.sort((x, y) => y.distinctive.length - x.distinctive.length || y.jaccard - x.jaccard);
  counts.triggerAdvisories = pairs.length;
  if (pairs.length) {
    console.log(`advisory: ${pairs.length} model-invocable skill pair(s) share rare trigger vocabulary without cross-reference (activation-collision risk; heuristic, review when adding or rewording skills):`);
    for (const pair of pairs.slice(0, 10)) {
      const tokens = pair.distinctive.slice(0, 6).join(', ');
      console.log(`  ${pair.a} <-> ${pair.b} (shared: ${tokens}${pair.distinctive.length > 6 ? ', …' : ''})`);
    }
  }
}

function checkAgents() {
  const files = walk(pluginRoot, (file) => file.endsWith('.toml') && file.includes(`${path.sep}agents${path.sep}`));
  const displayNames = new Map();
  for (const file of files) {
    const text = read(file);
    for (const key of ['schema_version', 'agent_type', 'display_name', 'description', 'instructions', 'enabled_tools']) {
      if (!new RegExp(`^${key}\\s*=`, 'm').test(text)) fail(`${file}: missing ${key}`);
    }
    const descriptionMatch = text.match(/^description\s*=\s*'''([\s\S]*?)'''/m)
      || text.match(/^description\s*=\s*"""([\s\S]*?)"""/m)
      || text.match(/^description\s*=\s*"((?:[^"\\]|\\.)*)"/m)
      || text.match(/^description\s*=\s*'([^']*)'/m);
    if (descriptionMatch) {
      const description = descriptionMatch[1].replace(/^\r?\n/, ''); // TOML trims the first newline after '''
      if (description.length > AGENT_DESCRIPTION_MAX) {
        fail(`${file}: description is ${description.length} chars, the host rejects more than ${AGENT_DESCRIPTION_MAX} at load time`);
      }
    }
    const displayName = text.match(/^display_name\s*=\s*"([^"]+)"/m)?.[1];
    if (displayName) {
      if (displayNames.has(displayName)) fail(`${file}: duplicate agent display_name ${displayName}`);
      displayNames.set(displayName, file);
    }
    if (text.includes('Source definition: `src/')) fail(`${file}: stale source definition`);
    counts.agents += 1;
  }
  return files;
}

// Minimal TOML string-array parser: handles "basic" strings (with escapes), 'literal' strings,
// # comments and trailing commas. JSON.parse cannot parse config.toml — it is TOML, not JSON.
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

function checkMcp(agentFiles) {
  const configPath = path.join(root, '.vibe', 'config.toml');
  if (!fs.existsSync(configPath)) {
    fail('missing .vibe/config.toml');
    return new Map();
  }
  const config = read(configPath);
  const blocks = config.split('[[mcp_servers]]').slice(1);
  const names = new Set();
  const servers = new Map();
  const pinnedPackages = {
    qa_playwright: '@playwright/mcp',
    qa_chrome_devtools: 'chrome-devtools-mcp',
  };
  if (blocks.length !== 3) fail(`.vibe/config.toml: expected 3 MCP servers, found ${blocks.length}`);
  for (const block of blocks) {
    const name = block.match(/^\s*name\s*=\s*"([^"]+)"/m)?.[1];
    if (!name) {
      fail('.vibe/config.toml: MCP server without a name');
      continue;
    }
    if (names.has(name)) fail(`.vibe/config.toml: duplicate MCP server ${name}`);
    names.add(name);
    if (!/^\s*transport\s*=\s*"stdio"/m.test(block)) fail(`${name}: expected stdio transport`);
    const command = block.match(/^\s*command\s*=\s*"([^"]+)"/m)?.[1];
    if (!command) fail(`${name}: missing command`);
    const argsMatch = block.match(/args\s*=\s*\[([\s\S]*?)\]/);
    if (!argsMatch) {
      fail(`${name}: missing args`);
      continue;
    }
    let args = [];
    try {
      args = parseTomlStringArray(argsMatch[1]);
    } catch (error) {
      fail(`${name}: invalid args array: ${error.message}`);
      continue;
    }
    const packageName = pinnedPackages[name];
    if (packageName) {
      const prefix = `${packageName}@`;
      const packageArg = args.find((arg) => typeof arg === 'string' && arg.startsWith(prefix));
      const version = packageArg?.slice(prefix.length) || '';
      if (command !== 'npx' || !SEMVER.test(version)) {
        fail(`${name}: expected npx with ${packageName} pinned to an exact version`);
      }
    }
    servers.set(name, { command, args });
  }
  for (const expected of ['qa_playwright', 'qa_k6', 'qa_chrome_devtools']) {
    if (!names.has(expected)) fail(`.vibe/config.toml: missing ${expected}`);
  }
  if (config.includes('@latest')) fail('.vibe/config.toml: contains @latest');
  for (const file of agentFiles) {
    const text = read(file);
    const enabled = text.match(/^enabled_tools\s*=\s*\[([^\]]*)\]/m)?.[1] || '';
    for (const match of enabled.matchAll(/"([^"]+)"/g)) {
      const tool = match[1];
      if (tool.includes('qa_') && ![...names].some((name) => tool.includes(name))) {
        fail(`${file}: unknown project MCP alias in ${tool}`);
      }
    }
  }
  return servers;
}

// Plugin READMEs document the MCP servers their agents use. Fail when a documented
// command drifts from .vibe/config.toml, or when a plugin's agents use a qa_* server
// that its own README does not document.
function checkMcpReadmeDocs(servers) {
  for (const entry of fs.readdirSync(pluginRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const pluginDir = path.join(pluginRoot, entry.name);
    const readme = path.join(pluginDir, 'README.md');
    if (!fs.existsSync(readme)) continue;
    const lines = read(readme).split(/\r?\n/);
    const start = lines.findIndex((line) => line.trim() === '## MCP servers');
    const documented = new Map();
    if (start >= 0) {
      for (let index = start + 1; index < lines.length && !lines[index].startsWith('## '); index += 1) {
        const bullet = lines[index].match(/^- `(qa_[^`]+)` \(source: `[^`]*`\): `([^`]+)`/);
        if (bullet) documented.set(bullet[1], bullet[2]);
      }
    }
    for (const [name, docCommand] of documented) {
      const server = servers.get(name);
      if (!server) {
        fail(`${readme}: documents MCP server ${name}, but .vibe/config.toml does not define it`);
        continue;
      }
      const expected = `${server.command} ${server.args.join(' ')}`;
      if (docCommand !== expected) {
        fail(`${readme}: ${name} command drifted from .vibe/config.toml — doc: "${docCommand}" vs config: "${expected}"`);
      }
      counts.mcpDocRefs += 1;
    }
    const agentsDir = path.join(pluginDir, 'ai.mistral.vibe', 'agents');
    if (!fs.existsSync(agentsDir)) continue;
    const used = new Set();
    for (const agentFile of walk(agentsDir, (file) => file.endsWith('.toml'))) {
      const enabled = read(agentFile).match(/^enabled_tools\s*=\s*\[([^\]]*)\]/m)?.[1] || '';
      for (const match of enabled.matchAll(/"([^"]+)"/g)) {
        const tool = match[1];
        if (!tool.includes('qa_')) continue;
        const serverName = [...servers.keys()].find((name) => tool.includes(name));
        if (serverName) used.add(serverName);
      }
    }
    if (start < 0 && used.size) {
      fail(`${readme}: missing ## MCP servers section, but the plugin's agents use ${[...used].join(', ')}`);
      continue;
    }
    for (const name of used) {
      if (!documented.has(name)) {
        fail(`${readme}: agents use ${name}, but the ## MCP servers section does not document it`);
      }
    }
  }
}

// docs/latest-versions.md claims to mirror the versions pinned in this project.
// Fail when its "W projekcie" column drifts from the real pins in .vibe/config.toml
// and .github/workflows/validate.yml, or when the Status column contradicts the numbers.
function checkVersionDocs(servers) {
  const docPath = path.join(root, 'docs', 'latest-versions.md');
  if (!fs.existsSync(docPath)) return;
  const workflowPath = path.join(root, '.github', 'workflows', 'validate.yml');
  const workflow = fs.existsSync(workflowPath) ? read(workflowPath) : '';
  const packageVersion = (serverName, prefix) => {
    const server = servers.get(serverName);
    const arg = server?.args.find((item) => typeof item === 'string' && item.startsWith(prefix));
    return arg ? arg.slice(prefix.length) : '';
  };
  const actuals = {
    '@playwright/mcp': packageVersion('qa_playwright', '@playwright/mcp@'),
    'chrome-devtools-mcp': packageVersion('qa_chrome_devtools', 'chrome-devtools-mcp@'),
    'Node.js': workflow.match(/node-version:\s*'([^']+)'/)?.[1] || '',
    k6: workflow.match(/k6-v(\d+\.\d+\.\d+)-linux-amd64\.deb/)?.[1] || '',
  };
  const lines = read(docPath).split(/\r?\n/);
  const start = lines.findIndex((line) => line.includes('co mamy zpinowane'));
  if (start < 0) {
    fail(`${docPath}: missing "co mamy zpinowane" section`);
    return;
  }
  const seen = new Set();
  for (let index = start + 1; index < lines.length && !lines[index].startsWith('## '); index += 1) {
    const cells = lines[index].split('|').map((cell) => cell.trim()).filter(Boolean);
    if (cells.length < 4 || cells[0] === 'Narzędzie' || /^-+$/.test(cells[0])) continue;
    const [tool, inProject, latest, status] = cells;
    const key = Object.keys(actuals).find((name) => tool.startsWith(name));
    if (!key) continue;
    seen.add(key);
    counts.versionDocRefs += 1;
    if (inProject !== actuals[key]) {
      fail(`${docPath}: ${tool} "W projekcie" is ${inProject}, but the actual pin is ${actuals[key]} — update the table`);
    }
    if ((inProject === latest) !== status.includes('✅')) {
      fail(`${docPath}: ${tool} status "${status}" contradicts ${inProject} vs ${latest}`);
    }
  }
  for (const key of Object.keys(actuals)) {
    if (!seen.has(key)) fail(`${docPath}: missing row for ${key} in the "co mamy zpinowane" table`);
  }
}

function parseK6Version(output) {
  // Handles formats like: k6 v2.4.0 (commit/dd9395906d, go1.26.11, linux/amd64)
  // and older ones like:  k6 v0.50.0 (go1.21.6, linux/amd64)
  const match = output.match(/k6\s+v(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!match) return null;
  return { numeric: [Number(match[1]), Number(match[2]), Number(match[3])], prerelease: match[4] || '' };
}

function compareNumericVersions(a, b) {
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

function checkK6Version() {
  const result = spawnSync('k6', ['version'], { encoding: 'utf8', timeout: 10000 });
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      console.log('k6 is not installed (not found on PATH); skipping k6 minimum version check');
      return;
    }
    fail(`k6 version: failed to run k6: ${result.error.message}`);
    return;
  }
  if (result.status !== 0) {
    fail(`k6 version: exited with status ${result.status}: ${(result.stderr || '').trim()}`);
    return;
  }
  const output = `${result.stdout || ''}\n${result.stderr || ''}`;
  const version = parseK6Version(output);
  if (!version) {
    fail(`k6 version: could not parse version from output: ${JSON.stringify(output.trim())}`);
    return;
  }
  const order = compareNumericVersions(version.numeric, K6_MIN_VERSION);
  // A prerelease of the minimum version itself (e.g. v0.50.0-rc1) is below the minimum
  const belowMinimum = order < 0 || (order === 0 && version.prerelease !== '');
  if (belowMinimum) {
    const rendered = `v${version.numeric.join('.')}${version.prerelease ? `-${version.prerelease}` : ''}`;
    fail(`k6 ${rendered} is below the minimum v${K6_MIN_VERSION.join('.')} required for k6 x mcp (qa_k6 in .vibe/config.toml)`);
  }
}

function smokeTestMcpServer(name, server, { timeoutMs = 30000, offlineHint = '' } = {}) {
  const initRequest = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'qa-testers-validator', version: '0.1.0' },
    },
  });
  const result = spawnSync(server.command, server.args, {
    input: `${initRequest}\n`,
    encoding: 'utf8',
    timeout: timeoutMs,
  });
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      console.log(`${server.command} not found on PATH; skipping ${name} MCP smoke test`);
      return;
    }
    fail(`${name} MCP smoke test: failed to spawn: ${result.error.message}`);
    return;
  }
  const output = result.stdout || '';
  if (!output.includes('"result"') && !output.includes('"jsonrpc"')) {
    fail(`${name} MCP smoke test: no JSON-RPC response in stdout. stderr: ${(result.stderr || '').slice(0, 500)}${offlineHint}`);
    return;
  }
  if (!output.includes('"serverInfo"') && !output.includes('"protocolVersion"')) {
    fail(`${name} MCP smoke test: response does not look like an initialize result. stdout: ${output.slice(0, 500)}`);
    return;
  }
  console.log(`${name} MCP smoke test: OK (initialize handshake succeeded)`);
}

function checkMcpSmokeTests(mcpServers) {
  // Sends a JSON-RPC initialize to configured MCP servers and expects a valid response.
  // Proves each MCP server starts with its pinned flags and speaks the protocol.
  if (process.argv.includes('--skip-k6-mcp')) {
    console.log('k6 x mcp smoke test: skipped (--skip-k6-mcp)');
  } else {
    const k6Server = mcpServers.get('qa_k6');
    if (!k6Server) {
      fail('qa_k6 not found in .vibe/config.toml; cannot run the k6 x mcp smoke test');
    } else {
      smokeTestMcpServer('qa_k6', k6Server, {
        timeoutMs: 30000,
        offlineHint: ' (k6 x mcp needs network access on every run for automatic extension resolution — offline it exits 107 before the handshake, even with a warm build cache; in offline environments rerun with --skip-k6-mcp)',
      });
    }
  }

  if (process.argv.includes('--smoke-all-mcp')) {
    for (const name of ['qa_playwright', 'qa_chrome_devtools']) {
      const server = mcpServers.get(name);
      if (!server) {
        fail(`${name} not found in .vibe/config.toml; cannot run MCP smoke test`);
        continue;
      }
      smokeTestMcpServer(name, server, {
        timeoutMs: 60000,
        offlineHint: ' (npx MCP servers may need network access on first run to download the pinned package)',
      });
    }
  }
}

function checkEvals(skillsByName) {
  // Eval assets live outside .vibe/plugins, so the plugin checks above never see them.
  // Case files: one JSON object per line (evals/README.md convention), unique non-empty id,
  // and every skill reference must resolve — otherwise the case silently tests nothing.
  const evalsDir = path.join(root, 'evals');
  if (!fs.existsSync(evalsDir)) return;
  const seenIds = new Map();
  for (const file of walk(evalsDir, (f) => f.endsWith('.cases.jsonl'))) {
    read(file).split(/\r?\n/).forEach((line, index) => {
      if (!line.trim()) return;
      const where = `${path.relative(root, file)}:${index + 1}`;
      let testCase;
      try {
        testCase = JSON.parse(line);
      } catch (error) {
        fail(`${where}: invalid JSON: ${error.message}`);
        return;
      }
      if (!testCase || typeof testCase !== 'object' || Array.isArray(testCase)) {
        fail(`${where}: expected a JSON object`);
        return;
      }
      counts.evalCases += 1;
      const id = typeof testCase.id === 'string' ? testCase.id.trim() : '';
      if (!id) fail(`${where}: missing or empty "id"`);
      else if (seenIds.has(id)) fail(`${where}: duplicate case id "${id}" (first defined at ${seenIds.get(id)})`);
      else seenIds.set(id, where);
      const references = [];
      for (const field of ['asset', 'expect_active']) {
        const value = testCase[field];
        if (typeof value === 'string') references.push([field, value]);
        else if (Array.isArray(value)) value.forEach((v) => references.push([field, v]));
      }
      if (testCase.expect_inactive !== undefined) {
        if (!Array.isArray(testCase.expect_inactive)) {
          fail(`${where}: "expect_inactive" must be an array`);
        } else {
          for (const value of testCase.expect_inactive) references.push(['expect_inactive', value]);
        }
      }
      for (const [field, name] of references) {
        if (typeof name === 'string' && name.trim() && !skillsByName.has(name.trim())) {
          fail(`${where}: ${field} references unknown skill "${name}"`);
        }
      }
    });
  }
  // Python eval tools: parse-only syntax check (ast.parse writes no bytecode), skipped when
  // python3 is not on PATH — the same optional-tool pattern as the k6 checks above; CI runners have python3.
  const pythonFiles = walk(evalsDir, (f) => f.endsWith('.py') && !f.includes(`${path.sep}__pycache__${path.sep}`));
  if (!pythonFiles.length) return;
  const probe = spawnSync('python3', ['--version'], { encoding: 'utf8', timeout: 10000 });
  if (probe.error && probe.error.code === 'ENOENT') {
    console.log('python3 is not installed (not found on PATH); skipping evals Python syntax check');
    return;
  }
  for (const file of pythonFiles) {
    const result = spawnSync('python3', ['-c', 'import ast, sys; ast.parse(open(sys.argv[1], encoding="utf-8").read())', file], { encoding: 'utf8', timeout: 30000 });
    counts.evalPyFiles += 1;
    if (result.error) fail(`${path.relative(root, file)}: failed to run python3: ${result.error.message}`);
    else if (result.status !== 0) {
      const lastLine = (result.stderr || '').trim().split('\n').filter(Boolean).pop() || 'unknown error';
      fail(`${path.relative(root, file)}: Python syntax error: ${lastLine}`);
    }
  }
}

function checkGeneratedArtifacts() {
  const markers = walk(pluginRoot, (file) => file.endsWith('.vibe-generated'));
  if (markers.length) fail(`found ${markers.length} stale .vibe-generated markers`);
  for (const file of walk(pluginRoot, (file) => file.endsWith('README.md'))) {
    if (read(file).includes('Generated by scripts/build.js')) fail(`${file}: stale generated header`);
  }
}

function checkResources() {
  for (const file of walk(pluginRoot, (file) => file.endsWith('SKILL.md'))) {
    const lines = read(file).split(/\r?\n/);
    const start = lines.findIndex((line) => line.trim() === '## Resource Map');
    if (start < 0) continue;
    const section = [];
    for (let index = start + 1; index < lines.length && !lines[index].startsWith('## '); index += 1) {
      section.push(lines[index]);
    }
    for (const line of section) {
      for (const match of line.matchAll(/`([^`]+)`/g)) {
        const ref = match[1].split('#')[0].trim();
        if (!ref || /^https?:/.test(ref)) continue;
        if (!ref.includes('/') && !/\.(md|json|toml|yaml|yml|js|cjs|ts)$/.test(ref)) continue;
        counts.resourceRefs += 1;
        const candidates = [path.resolve(path.dirname(file), ref), path.resolve(root, ref)];
        if (!candidates.some((candidate) => fs.existsSync(candidate))) fail(`${file}: unresolved resource ${ref}`);
      }
    }
  }
}

function parseHookRegistration(file, pluginDirectory, name, block) {
  const type = block.match(/^type\s*=\s*"([^"]+)"/m)?.[1];
  if (!['session_start', 'pre_tool', 'post_tool'].includes(type)) {
    fail(`${file}: ${name}: unsupported or missing hook type`);
    return null;
  }

  const timeoutText = block.match(/^timeout\s*=\s*(\d+(?:\.\d+)?)\s*$/m)?.[1];
  const timeout = Number(timeoutText);
  if (!timeoutText || !Number.isFinite(timeout) || timeout <= 0) {
    fail(`${file}: ${name}: timeout must be a positive number`);
    return null;
  }

  const command = block.match(/^command\s*=\s*'([^']+)'/m)?.[1];
  const commandMatch = command?.match(/^node "\$\{PLUGIN_ROOT\}\/([^"]+)"((?:\s+[\w-]+)*)$/);
  if (!commandMatch) {
    fail(`${file}: ${name}: expected node command with a \${PLUGIN_ROOT} script and simple arguments`);
    return null;
  }

  const scriptPath = path.resolve(pluginDirectory, commandMatch[1]);
  const relativeScript = path.relative(pluginDirectory, scriptPath);
  if (relativeScript === '..' || relativeScript.startsWith(`..${path.sep}`) || path.isAbsolute(relativeScript)) {
    fail(`${file}: ${name}: hook script escapes the plugin directory`);
    return null;
  }
  if (!fs.existsSync(scriptPath) || !fs.statSync(scriptPath).isFile()) {
    fail(`${file}: ${name}: hook script does not exist: ${scriptPath}`);
    return null;
  }

  const args = commandMatch[2].trim() ? commandMatch[2].trim().split(/\s+/) : [];
  // Optional match filter over tool names. Only the re:<pattern> form is supported;
  // it must compile, otherwise the hook would silently never run (or always run).
  const matchText = block.match(/^match\s*=\s*'([^']+)'/m)?.[1] ?? '';
  let match = null;
  if (matchText) {
    const reMatch = matchText.match(/^re:([\s\S]*)$/);
    if (!reMatch) {
      fail(`${file}: ${name}: match must use the re: prefix (got ${JSON.stringify(matchText)})`);
    } else {
      try {
        match = new RegExp(reMatch[1]);
      } catch (error) {
        fail(`${file}: ${name}: match regex does not compile: ${error.message}`);
      }
    }
  }
  return { type, timeout, scriptPath, args, match };
}

// Host tool names carry their connector group as a prefix (mcp_qa_playwright.browser_navigate,
// process.start, file_system.write_file, …). A guard whose match regex misses one of these
// silently never runs for it — that is exactly how process.start bypassed both guards and
// browser_evaluate/evaluate_script bypassed the scope guard. Assert the coverage explicitly
// with real host tool names instead of trusting the regex.
const HOOK_MATCH_COVERAGE = {
  'secret-guard:secret-guard': ['write_file', 'edit', 'file_system.write_file', 'file_system.edit', 'bash', 'process.start'],
  'security-scope-guard:security-scope-guard': ['write_file', 'edit', 'file_system.write_file', 'file_system.edit', 'bash', 'process.start', 'mcp_qa_playwright.browser_navigate', 'mcp_playwright.browser_evaluate', 'mcp_qa_chrome_devtools.evaluate_script', 'mcp_qa_chrome_devtools.navigate_page', 'mcp_qa_k6.run_script'],
  'test-slop-guard:test-slop-guard': ['write_file', 'edit', 'file_system.write_file', 'file_system.edit'],
  'always-on-skills:always-on-skills-post-tool': ['write_file', 'edit', 'file_system.write_file', 'file_system.edit'],
};

function checkHookMatchCoverage(registrations) {
  for (const [hookName, toolNames] of Object.entries(HOOK_MATCH_COVERAGE)) {
    const registration = registrations.get(hookName);
    if (!registration) {
      fail(`${hookName}: registration missing, cannot verify match coverage`);
      continue;
    }
    if (!registration.match) {
      fail(`${hookName}: has no match filter, so it runs for every tool — verify that is intended`);
      continue;
    }
    for (const toolName of toolNames) {
      counts.hookMatchChecks += 1;
      if (!registration.match.test(toolName)) {
        fail(`${hookName}: match does not cover host tool name "${toolName}" — the hook would never run for it`);
      }
    }
  }
}

function checkHooks() {
  const registrations = new Map();
  const hookFiles = walk(pluginRoot, (file) => file.endsWith(`${path.sep}ai.mistral.vibe${path.sep}hooks.toml`));
  for (const file of hookFiles) {
    const pluginDirectory = path.dirname(path.dirname(file));
    const pluginName = path.basename(pluginDirectory);
    const readme = path.join(pluginDirectory, 'README.md');
    const blocks = read(file).split('[[hooks]]').slice(1);
    if (!blocks.length) fail(`${file}: no [[hooks]] entries`);
    counts.hooks += blocks.length;
    for (const block of blocks) {
      const name = block.match(/^name\s*=\s*"([^"]+)"/m)?.[1];
      if (!name) {
        fail(`${file}: hook without a name`);
        continue;
      }
      if (fs.existsSync(readme) && !read(readme).includes(`${pluginName}:${name}`)) {
        fail(`${readme}: missing hook ${pluginName}:${name}`);
      }
      const registration = parseHookRegistration(file, pluginDirectory, name, block);
      if (registration) registrations.set(`${pluginName}:${name}`, registration);
    }
  }
  return registrations;
}

function runHook(registration, payload, env = {}) {
  const result = spawnSync(process.execPath, [registration.scriptPath, ...registration.args], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: registration.timeout * 1000,
  });
  if (result.status !== 0) fail(`${registration.scriptPath}: hook exited ${result.status}: ${result.stderr}`);
  return result.stdout;
}

function checkHookCase(name, callback) {
  try {
    callback();
    counts.hookSmokeTests += 1;
  } catch (error) {
    fail(`${name}: ${error.message}`);
  }
}

function withTempDir(callback) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-testers-validator-'));
  try {
    return callback(directory);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function withProjectConfig(config, callback) {
  return withTempDir((projectDir) => {
    const configDirectory = path.join(projectDir, '.vibe');
    fs.mkdirSync(configDirectory, { recursive: true });
    fs.writeFileSync(
      path.join(configDirectory, 'always-on-skills.json'),
      typeof config === 'string' ? config : JSON.stringify(config),
    );
    callback(projectDir, path.join(projectDir, 'plugin-data'));
  });
}

function runHookCase(registration, payload, pluginData) {
  const result = spawnSync(process.execPath, [registration.scriptPath, ...registration.args], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, PLUGIN_DATA: pluginData },
    timeout: registration.timeout * 1000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);

  let context = '';
  if (result.stdout) {
    const parsed = JSON.parse(result.stdout);
    context = parsed.hook_specific_output?.additional_context;
    assert.equal(typeof context, 'string', 'missing additional_context');
  }
  return { stdout: result.stdout, stderr: result.stderr, context };
}

function checkHookSmokeTests(skillsByName, registrations) {
  const printHook = registrations.get('print-tool-info:print-tool-info');
  const alwaysSessionHook = registrations.get('always-on-skills:always-on-skills-session');
  const alwaysPostToolHook = registrations.get('always-on-skills:always-on-skills-post-tool');
  if (!printHook || !alwaysSessionHook || !alwaysPostToolHook) {
    fail('hook smoke tests require valid print-tool-info and always-on-skills registrations');
    return;
  }

  const printPayload = {
    tool_name: 'bash',
    cwd: root,
    tool_input: {
      command: 'curl -H "Authorization: Bearer abc123" --api-key secret123 -H "Cookie: session=cookie-synthetic-123" "https://user:url-synthetic-456@example.com"',
      password: 'hunter2',
      safe: 'safe-value-synthetic-789',
      nested: { apiKey: 'xyz' },
    },
  };
  const output = runHook(printHook, printPayload, { PRINT_TOOL_INFO_INCLUDE_VALUES: '1' });
  for (const secret of ['abc123', 'secret123', 'hunter2', 'xyz', 'cookie-synthetic-123', 'url-synthetic-456']) {
    if (output.includes(secret)) fail(`print-tool-info leaked ${secret}`);
  }
  if (!output.includes('[redacted]') || !output.includes('safe-value-synthetic-789')) fail('print-tool-info redaction smoke test failed');
  counts.hookSmokeTests += 1;

  checkHookCase('print-tool-info hides argument values by default', () => {
    const defaultOutput = runHook(printHook, printPayload, { PRINT_TOOL_INFO_INCLUDE_VALUES: '' });
    for (const value of ['safe-value-synthetic-789', 'curl', 'abc123', 'secret123', 'hunter2', 'xyz', 'cookie-synthetic-123', 'url-synthetic-456']) {
      assert.equal(defaultOutput.includes(value), false, `print-tool-info exposed ${value} by default`);
    }
    assert.match(defaultOutput, /Tool: bash/);
    assert.match(defaultOutput, /Argument keys: command, nested, password, safe/);
  });

  checkHookCase('print-tool-info redacts Basic auth credentials', () => {
    const basicPayload = {
      tool_name: 'bash',
      cwd: root,
      tool_input: { command: "curl -H 'Authorization: Basic dXNlcjpwYXNzLXN5bnRoZXRpYy0xMjM=' https://api.example.internal" },
    };
    const basicOutput = runHook(printHook, basicPayload, { PRINT_TOOL_INFO_INCLUDE_VALUES: '1' });
    assert.equal(basicOutput.includes('dXNlcjpwYXNzLXN5bnRoZXRpYy0xMjM='), false, 'print-tool-info leaked the Basic auth credential');
    assert.match(basicOutput, /\[redacted\]/);
  });

  checkHookCase('print-tool-info redacts every cookie in a Cookie header', () => {
    const cookiePayload = {
      tool_name: 'bash',
      cwd: root,
      tool_input: { debug: 'Cookie: id=abc-synthetic-1; prefs=secret-synthetic-2; theme=dark' },
    };
    const cookieOutput = runHook(printHook, cookiePayload, { PRINT_TOOL_INFO_INCLUDE_VALUES: '1' });
    for (const value of ['abc-synthetic-1', 'secret-synthetic-2']) {
      assert.equal(cookieOutput.includes(value), false, `print-tool-info leaked cookie value ${value}`);
    }
  });

  const invariant = (name) => skillsByName.get(name)?.fields['always-on-invariant'];
  const alwaysConfig = parseJson(path.join(pluginRoot, 'always-on-skills', 'hooks', 'always-on-skills.json'));
  const scopeOf = (name) => {
    const skill = alwaysConfig.skills.find((entry) => entry.name === name);
    const patterns = skill.appliesTo && skill.appliesTo.length ? skill.appliesTo : ['*'];
    return patterns.length === 1 && patterns[0].trim() === '*' ? null : patterns.join(', ');
  };
  const sessionBlock = (name) => {
    const scope = scopeOf(name);
    return `## ${name}\n\n${invariant(name)}\n\n${scope ? `Scope: ${scope}\n\n` : ''}`;
  };
  const expectedSession = `# Always-Apply Skills\n\nThese skills apply to every response in this workspace. They do not lapse when the topic changes.\n\n${sessionBlock('unslop-tests')}${sessionBlock('unslop-answers')}If one of these conflicts with a task instruction, the task wins and the invariant still applies to how the result is reported.\n`;
  const session = runHook(alwaysSessionHook, { cwd: root });
  try {
    const parsed = JSON.parse(session);
    const context = parsed.hook_specific_output?.additional_context;
    if (typeof context !== 'string') {
      fail('always-on-skills session did not return additional_context');
    } else if (context.includes('## communicating-quality-findings')) {
      fail('always-on-skills session included disabled communicating-quality-findings');
    } else if (context !== expectedSession) {
      fail('always-on-skills session context does not match the canonical enabled invariants');
    }
  } catch (error) {
    fail(`always-on-skills returned invalid JSON: ${error.message}`);
  }
  counts.hookSmokeTests += 1;

  const reminder = (file) => `${file} is in scope of 'unslop-tests': ${skillsByName.get('unslop-tests')?.fields['always-on-invariant']}`;
  const postToolCases = [
    { pattern: '*.test.*', file: 'src/example.test.ts', matches: true },
    { pattern: '*.spec.*', file: 'src/example.spec.ts', matches: true },
    { pattern: 'tests/* across directories', file: 'tests/nested/example.py', matches: true },
    { pattern: 'test/*', file: 'test/example.py', matches: true },
    { pattern: 'e2e/*', file: 'e2e/example.py', matches: true },
    { pattern: '*conftest.py', file: 'nested/conftest.py', matches: true },
    { pattern: '*tests/* monorepo', file: 'packages/app/tests/foo.ts', matches: true },
    { pattern: '*/test/* monorepo', file: 'packages/app/test/foo.ts', matches: true },
    { pattern: '*/e2e/* monorepo', file: 'packages/app/e2e/foo.ts', matches: true },
    { pattern: '*.test-d.* type test', file: 'src/types.test-d.ts', matches: true },
    { pattern: '*.cy.* cypress spec', file: 'cypress/e2e/login.cy.ts', matches: true },
    { pattern: 'cypress/* directory', file: 'cypress/support/commands.ts', matches: true },
    { pattern: '*/cypress/* monorepo', file: 'packages/app/cypress/e2e/a.cy.ts', matches: true },
    { pattern: '*__tests__/* jest/vitest dir', file: 'src/foo/__tests__/bar.ts', matches: true },
    { pattern: 'test_*.py pytest', file: 'src/test_utils.py', matches: true },
    { pattern: '*_test.py pytest next to source', file: 'src/utils_test.py', matches: true },
    { pattern: '*_test.go', file: 'src/calc_test.go', matches: true },
    { pattern: '*_test.rs', file: 'src/lib_test.rs', matches: true },
    { pattern: '*Test.java', file: 'src/CalcTest.java', matches: true },
    { pattern: '*Tests.java', file: 'src/CalcTests.java', matches: true },
    { pattern: 'false positive: contest.py is not a test file', file: 'src/latest/contest.py', matches: false },
    { pattern: 'false positive: latest', file: 'src/latest/index.ts', matches: false },
    { pattern: 'false positive: contest', file: 'src/contest/score.ts', matches: false },
    { pattern: 'false positive: attest', file: 'src/attest/verify.ts', matches: false },
    { pattern: 'false positive: fastest', file: 'src/fastest/cache.ts', matches: false },
    { pattern: 'false positive: contests', file: 'src/contests/foo.ts', matches: false },
    { pattern: 'non-test source', file: 'src/example.ts', matches: false },
    { pattern: 'missing file path', file: null, matches: false },
  ];
  for (const testCase of postToolCases) {
    checkHookCase(`always-on-skills post-tool ${testCase.pattern}`, () => {
      withTempDir((pluginData) => {
        const toolInput = testCase.file ? { file_path: path.join(root, testCase.file) } : {};
        const result = runHookCase(alwaysPostToolHook, {
          cwd: root,
          tool_name: 'edit',
          tool_input: toolInput,
        }, pluginData);
        if (testCase.matches) {
          assert.equal(result.context, reminder(testCase.file));
        } else {
          assert.equal(result.stdout, '');
        }
        assert.equal(fs.existsSync(path.join(pluginData, 'always-on-skills.log')), testCase.matches);
      });
    });
  }

  const projectConfig = {
    version: 1,
    skills: [
      { name: 'project-only', enabled: true, invariant: 'Project invariant literal.', appliesTo: ['src/*'] },
      { name: 'project-disabled', enabled: false, invariant: 'Disabled project invariant.', appliesTo: ['*'] },
    ],
  };
  checkHookCase('always-on-skills project config session override', () => {
    withProjectConfig(projectConfig, (projectDir, pluginData) => {
      const result = runHookCase(alwaysSessionHook, { cwd: projectDir }, pluginData);
      const expected = `# Always-Apply Skills\n\nThese skills apply to every response in this workspace. They do not lapse when the topic changes.\n\n## project-only\n\nProject invariant literal.\n\nScope: src/*\n\nIf one of these conflicts with a task instruction, the task wins and the invariant still applies to how the result is reported.\n`;
      assert.equal(result.context, expected);
    });
  });

  checkHookCase('always-on-skills project config post-tool override', () => {
    withProjectConfig(projectConfig, (projectDir, pluginData) => {
      const result = runHookCase(alwaysPostToolHook, {
        cwd: projectDir,
        tool_name: 'edit',
        tool_input: { file_path: path.join(projectDir, 'src', 'example.ts') },
      }, pluginData);
      assert.equal(result.context, "src/example.ts is in scope of 'project-only': Project invariant literal.");
      assert.equal(fs.existsSync(path.join(pluginData, 'always-on-skills.log')), true);
    });
  });

  const invalidProjectConfigs = [
    ['wrong skills shape', { skills: {} }],
    ['null skill', { skills: [null] }],
    ['empty name', {
      skills: [{ name: '', invariant: 'Project invariant literal.', appliesTo: ['src/*'] }],
    }],
    ['missing invariant', {
      skills: [{ name: 'project-only', appliesTo: ['src/*'] }],
    }],
    ['non-boolean enabled', {
      skills: [{ name: 'project-only', invariant: 'Project invariant literal.', enabled: 'false', appliesTo: ['src/*'] }],
    }],
    ['non-array appliesTo', {
      skills: [{ name: 'project-only', invariant: 'Project invariant literal.', appliesTo: 'src/*' }],
    }],
    ['empty appliesTo pattern', {
      skills: [{ name: 'project-only', invariant: 'Project invariant literal.', appliesTo: [''] }],
    }],
    ['unsupported config version', {
      version: 2,
      skills: [{ name: 'project-only', invariant: 'Project invariant literal.', appliesTo: ['src/*'] }],
    }],
  ];
  for (const [name, config] of invalidProjectConfigs) {
    checkHookCase(`always-on-skills ${name} uses default config`, () => {
      withProjectConfig(config, (projectDir, pluginData) => {
        const result = runHookCase(alwaysPostToolHook, {
          cwd: projectDir,
          tool_name: 'edit',
          tool_input: { file_path: path.join(projectDir, 'src', 'example.test.ts') },
        }, pluginData);
        assert.equal(result.context, reminder('src/example.test.ts'));
        assert.match(result.stderr, /using default/);
        assert.equal(fs.existsSync(path.join(pluginData, 'always-on-skills.log')), true);
      });
    });
  }

  checkHookCase('always-on-skills valid empty project config stays disabled', () => {
    withProjectConfig({ version: 1, skills: [] }, (projectDir, pluginData) => {
      const result = runHookCase(alwaysSessionHook, { cwd: projectDir }, pluginData);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /no skills enabled - nothing armed/);
    });
  });

  checkHookCase('always-on-skills invalid project JSON uses default config', () => {
    withProjectConfig('{invalid', (projectDir, pluginData) => {
      const result = runHookCase(alwaysSessionHook, { cwd: projectDir }, pluginData);
      assert.equal(result.context, expectedSession);
      assert.match(result.stderr, /not valid JSON - using default/);
    });
  });

  const testSlopHook = registrations.get('test-slop-guard:test-slop-guard');
  const secretGuardHook = registrations.get('secret-guard:secret-guard');
  const scopeGuardHook = registrations.get('security-scope-guard:security-scope-guard');
  if (!testSlopHook || !secretGuardHook || !scopeGuardHook) {
    fail('hook smoke tests require valid test-slop-guard, secret-guard, and security-scope-guard registrations');
    return;
  }

  checkHookCase('test-slop-guard flags unwaived skip and waitForTimeout in test file', () => {
    withTempDir((dir) => {
      const testFile = path.join(dir, 'tests', 'login.spec.ts');
      fs.mkdirSync(path.dirname(testFile), { recursive: true });
      fs.writeFileSync(testFile, 'test.skip("flaky", async ({ page }) => {\n  await page.waitForTimeout(500);\n});\n');
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'write_file', tool_input: { file_path: testFile } });
      const parsed = JSON.parse(out);
      assert.match(parsed.hook_specific_output.additional_context, /\[test-skip\]/);
      assert.match(parsed.hook_specific_output.additional_context, /\[hard-wait\]/);
    });
  });

  checkHookCase('test-slop-guard allows active waiver and flags expired waiver', () => {
    withTempDir((dir) => {
      const testFile = path.join(dir, 'tests', 'waived.spec.ts');
      fs.mkdirSync(path.dirname(testFile), { recursive: true });
      fs.writeFileSync(testFile, [
        '// waiver: 2027-06-01 @qa waiting on upstream fix',
        'test.skip("active", () => {});',
        '// waiver: 2025-01-01 @qa old waiver',
        'test.skip("expired", () => {});',
      ].join('\n'));
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'edit', tool_input: { file_path: testFile } }, { TEST_SLOP_GUARD_TODAY: '2026-12-31' });
      const parsed = JSON.parse(out);
      assert.match(parsed.hook_specific_output.additional_context, /waived\.spec\.ts:4/);
      assert.equal(parsed.hook_specific_output.additional_context.includes('waived.spec.ts:2'), false);
    });
  });

  checkHookCase('test-slop-guard accepts the canonical BUG waiver format', () => {
    withTempDir((dir) => {
      const testFile = path.join(dir, 'tests', 'orders.spec.ts');
      fs.mkdirSync(path.dirname(testFile), { recursive: true });
      fs.writeFileSync(testFile, [
        '// waiver: 2027-06-30 @qa BUG-1234',
        "test.fixme('BUG-1234: concurrent submits create two orders');",
        "test.fixme('BUG: no waiver, must be flagged');",
      ].join('\n'));
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'write_file', tool_input: { file_path: testFile } }, { TEST_SLOP_GUARD_TODAY: '2026-12-31' });
      const parsed = JSON.parse(out);
      assert.match(parsed.hook_specific_output.additional_context, /orders\.spec\.ts:3/);
      assert.equal(parsed.hook_specific_output.additional_context.includes('orders.spec.ts:2'), false);
    });
  });

  checkHookCase('test-slop-guard ignores non-test paths like src/latest/index.ts', () => {
    withTempDir((dir) => {
      const srcFile = path.join(dir, 'src', 'latest', 'index.ts');
      fs.mkdirSync(path.dirname(srcFile), { recursive: true });
      fs.writeFileSync(srcFile, 'test.skip("not a test dir", () => {});\n');
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'write_file', tool_input: { file_path: srcFile } });
      assert.equal(out, '');
    });
  });

  checkHookCase('test-slop-guard flags pytest skip in *_test.py next to source', () => {
    withTempDir((dir) => {
      const testFile = path.join(dir, 'src', 'calc_test.py');
      fs.mkdirSync(path.dirname(testFile), { recursive: true });
      fs.writeFileSync(testFile, 'import pytest\n\n@pytest.mark.skip(reason="flaky")\ndef test_x():\n    pass\n');
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'edit', tool_input: { file_path: testFile } });
      const parsed = JSON.parse(out);
      assert.match(parsed.hook_specific_output.additional_context, /\[test-skip\]/);
      assert.match(parsed.hook_specific_output.additional_context, /calc_test\.py:3/);
    });
  });

  checkHookCase('test-slop-guard ignores non-test files like src/latest/contest.py', () => {
    withTempDir((dir) => {
      const srcFile = path.join(dir, 'src', 'latest', 'contest.py');
      fs.mkdirSync(path.dirname(srcFile), { recursive: true });
      fs.writeFileSync(srcFile, 'test.skip("not a test file name", () => {});\n');
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'write_file', tool_input: { file_path: srcFile } });
      assert.equal(out, '');
    });
  });

  checkHookCase('secret-guard denies high-confidence secret in write_file', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'write_file',
      tool_input: { file_path: 'config.ts', content: 'const key = "AKIAIOSFODNN7REALKEY";\n' },
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.decision, 'deny');
    assert.match(parsed.reason, /aws-access-key/);
  });

  checkHookCase('secret-guard allows clearly synthetic fixtures', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'write_file',
      tool_input: { file_path: 'fixture.ts', content: 'const key = "AKIAIOSFODNN7REALKEY"; // synthetic fixture\n' },
    });
    assert.equal(out, '');
  });

  checkHookCase('secret-guard supports SECRET_GUARD_MODE=warn via system_message (pre_tool ignores additional_context)', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'write_file',
      tool_input: { file_path: 'key.pem', content: '-----BEGIN RSA PRIVATE KEY-----\n' },
    }, { SECRET_GUARD_MODE: 'warn' });
    const parsed = JSON.parse(out);
    assert.equal(parsed.decision, undefined);
    assert.equal(parsed.hook_specific_output, undefined);
    assert.match(parsed.system_message, /private-key/);
  });

  checkHookCase('secret-guard allows an edit that removes a secret (old_string is not scanned)', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'edit',
      tool_input: {
        file_path: 'config.ts',
        old_string: 'const key = "AKIAIOSFODNN7REALKEY";',
        new_string: 'const key = process.env.AWS_ACCESS_KEY_ID;',
      },
    });
    assert.equal(out, '');
  });

  checkHookCase('secret-guard scans the edit new_string', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'edit',
      tool_input: {
        file_path: 'config.ts',
        old_string: 'const key = process.env.AWS_ACCESS_KEY_ID;',
        new_string: 'const key = "AKIAIOSFODNN7REALKEY";',
      },
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.decision, 'deny');
    assert.match(parsed.reason, /aws-access-key/);
  });

  checkHookCase('secret-guard scans process.start commands', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'process.start',
      tool_input: { command: 'export AWS_KEY=AKIAIOSFODNN7REALKEY && node server.js' },
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.decision, 'deny');
    assert.match(parsed.reason, /aws-access-key/);
  });

  checkHookCase('secret-guard denies git commit -am with a secret in the worktree', () => {
    withTempDir((dir) => {
      const git = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
      git(['init', '-q']);
      git(['config', 'user.email', 'qa@example.test']);
      git(['config', 'user.name', 'qa']);
      fs.writeFileSync(path.join(dir, 'config.ts'), 'const ok = 1;\n');
      git(['add', 'config.ts']);
      git(['commit', '-qm', 'init']);
      fs.writeFileSync(path.join(dir, 'config.ts'), 'const ok = 1;\nconst key = "AKIAIOSFODNN7REALKEY";\n');
      // -a stages at commit time, so nothing is in the index at pre_tool time:
      // the hook must catch the secret via git diff HEAD.
      const out = runHook(secretGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'git commit -am "add config"' },
      });
      const parsed = JSON.parse(out);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /aws-access-key/);
    });
  });

  checkHookCase('secret-guard denies LLM provider API keys', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'write_file',
      tool_input: { file_path: 'eval.ts', content: 'const apiKey = "sk-ant-api03-1234567890abcdefghijklmnop";\n' },
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.decision, 'deny');
    assert.match(parsed.reason, /llm-api-key/);
  });

  checkHookCase('security-scope-guard allows localhost and blocks unlisted external host', () => {
    withTempDir((dir) => {
      const localOut = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'curl http://localhost:3000/health' },
      });
      assert.equal(localOut, '');

      const extOut = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'mcp_qa_playwright.browser_navigate',
        tool_input: { url: 'https://staging.acme.test/login' },
      });
      const parsed = JSON.parse(extOut);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /staging\.acme\.test/);
      // The deny must route through the user, not tell the agent to self-authorize.
      assert.match(parsed.reason, /ask the user/i);
      assert.equal(/create \.qa\/authorized-targets\.json/i.test(parsed.reason), false);
    });
  });

  checkHookCase('security-scope-guard denies agent writes to .qa/authorized-targets.json', () => {
    withTempDir((dir) => {
      const out = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'write_file',
        tool_input: { file_path: path.join(dir, '.qa', 'authorized-targets.json'), content: '{ "targets": [{ "host": "prod.acme.test", "expires": "2027-01-01" }] }' },
      });
      const parsed = JSON.parse(out);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /ask the user/i);
      const editOut = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'edit',
        tool_input: { file_path: '.qa/authorized-targets.json', old_string: '', new_string: '{}' },
      });
      const editParsed = JSON.parse(editOut);
      assert.equal(editParsed.decision, 'deny');
    });
  });

  checkHookCase('security-scope-guard does not host-check ordinary file writes', () => {
    withTempDir((dir) => {
      const out = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'write_file',
        tool_input: { file_path: path.join(dir, 'README.md'), content: 'See https://prod.acme.test/docs for the runbook.\n' },
      });
      assert.equal(out, '');
    });
  });

  checkHookCase('security-scope-guard honors active, expired, and wildcard .qa/authorized-targets.json entries', () => {
    withTempDir((dir) => {
      const qaDir = path.join(dir, '.qa');
      fs.mkdirSync(qaDir, { recursive: true });
      fs.writeFileSync(path.join(qaDir, 'authorized-targets.json'), JSON.stringify({
        targets: [
          { host: 'staging.acme.test', expires: '2027-01-31' },
          { host: '*.preview.acme.test', expires: '2027-01-31' },
          { host: 'old.acme.test', expires: '2025-01-01' },
        ],
      }));
      const allowed = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'curl https://staging.acme.test/api' },
      }, { SECURITY_SCOPE_GUARD_TODAY: '2026-12-31' });
      assert.equal(allowed, '');

      const wildcardAllowed = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'curl https://pr-42.preview.acme.test/api' },
      }, { SECURITY_SCOPE_GUARD_TODAY: '2026-12-31' });
      assert.equal(wildcardAllowed, '');

      const expired = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'curl https://old.acme.test/api' },
      }, { SECURITY_SCOPE_GUARD_TODAY: '2026-12-31' });
      const parsed = JSON.parse(expired);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /expired/);
    });
  });
}

function checkRepoScripts() {
  const scriptsDir = path.join(root, 'scripts');
  const scriptFiles = walk(scriptsDir, (f) => f.endsWith('.mjs'));
  for (const file of scriptFiles) {
    const syntax = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8', timeout: 10000 });
    counts.scriptChecks += 1;
    if (syntax.status !== 0) {
      fail(`${path.relative(root, file)}: syntax check failed: ${(syntax.stderr || '').trim()}`);
    }
  }

  for (const name of ['check-versions.mjs', 'audit-skips.mjs']) {
    const scriptPath = path.join(scriptsDir, name);
    if (!fs.existsSync(scriptPath)) {
      fail(`missing expected repo script: scripts/${name}`);
      continue;
    }
    const help = spawnSync(process.execPath, [scriptPath, '--help'], { encoding: 'utf8', timeout: 10000 });
    counts.scriptChecks += 1;
    if (help.status !== 0 || !(help.stdout || '').includes('Usage:')) {
      fail(`scripts/${name} --help smoke test failed (status ${help.status})`);
    }
  }

  const auditScript = path.join(scriptsDir, 'audit-skips.mjs');
  if (fs.existsSync(auditScript)) {
    withTempDir((dir) => {
      fs.writeFileSync(path.join(dir, 'sample.spec.ts'), [
        '// waiver: 2027-06-01 @qa active',
        'test.skip("a", () => {});',
        '// waiver: 2024-01-01 @qa expired',
        'test.skip("b", () => {});',
        'page.waitForTimeout(100);',
      ].join('\n'));
      const jsonRun = spawnSync(process.execPath, [auditScript, dir, '--format', 'json'], { encoding: 'utf8', timeout: 10000 });
      counts.scriptChecks += 1;
      if (jsonRun.status !== 0) {
        fail(`scripts/audit-skips.mjs JSON smoke test exited ${jsonRun.status}`);
        return;
      }
      try {
        const parsed = JSON.parse(jsonRun.stdout);
        assert.equal(parsed.summary.total, 3);
        assert.equal(parsed.summary.unwaived, 1);
        assert.equal(parsed.summary.waivedActive, 1);
        assert.equal(parsed.summary.waivedExpired, 1);
      } catch (error) {
        fail(`scripts/audit-skips.mjs JSON smoke test assertion failed: ${error.message}`);
      }
      const failRun = spawnSync(process.execPath, [auditScript, dir, '--fail-on-expired'], { encoding: 'utf8', timeout: 10000 });
      counts.scriptChecks += 1;
      if (failRun.status !== 1) {
        fail(`scripts/audit-skips.mjs --fail-on-expired expected exit 1, got ${failRun.status}`);
      }
    });
  }
}

try {
  checkPlugins();
  checkGuideReferences();
  const skillsByName = checkSkills();
  checkAlwaysOnInvariantParity(skillsByName);
  const agentFiles = checkAgents();
  const mcpServers = checkMcp(agentFiles);
  checkMcpReadmeDocs(mcpServers);
  checkVersionDocs(mcpServers);
  checkK6Version();
  checkMcpSmokeTests(mcpServers);
  checkGeneratedArtifacts();
  checkResources();
  checkRepoPathReferences();
  const ruleFiles = checkRules();
  checkKnowledgeSync(ruleFiles);
  checkKnowledgeHostConstraints();
  checkSkillsIndex(skillsByName);
  checkSkillTriggerCollisions(skillsByName);
  checkEvals(skillsByName);
  const hookRegistrations = checkHooks();
  checkHookMatchCoverage(hookRegistrations);
  checkHookSmokeTests(skillsByName, hookRegistrations);
  checkRepoScripts();
} catch (error) {
  errors.push(`validator crashed: ${error.stack || error.message}`);
}

if (errors.length) {
  console.error(`Validation failed with ${errors.length} error(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`Validation passed: ${counts.plugins} plugins, ${counts.skills} skills, ${counts.agents} agents, ${counts.rules} rules, ${counts.knowledgeSyncs} knowledge syncs, ${counts.knowledgeFiles} knowledge files, ${counts.mcpDocRefs} MCP doc refs, ${counts.versionDocRefs} version doc refs, ${counts.resourceRefs} resource refs, ${counts.hooks} hooks, ${counts.hookSmokeTests} hook smoke tests, ${counts.hookMatchChecks} hook match checks, ${counts.scriptChecks} script checks, ${counts.triggerAdvisories} trigger advisories, ${counts.guides} guides, ${counts.guideRefs} guide refs, ${counts.evalCases} eval cases, ${counts.evalPyFiles} eval Python files.`);
