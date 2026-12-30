import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginRoot = path.join(root, '.vibe', 'plugins');
const errors = [];
const counts = { plugins: 0, skills: 0, agents: 0, resourceRefs: 0, hooks: 0, hookSmokeTests: 0 };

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
    if (manifest && manifest.name !== directory) fail(`${manifestPath}: name does not match folder`);
    counts.plugins += 1;
  }
}

function checkSkills() {
  const files = walk(pluginRoot, (file) => file.endsWith('SKILL.md'));
  const names = new Map();
  for (const file of files) {
    const fields = frontmatter(file);
    for (const key of ['name', 'description', 'user-invocable']) {
      if (!fields[key]) fail(`${file}: missing ${key}`);
    }
    if (fields.name && fields.name !== path.basename(path.dirname(file))) {
      fail(`${file}: frontmatter name does not match folder`);
    }
    if (fields.name) {
      if (names.has(fields.name)) fail(`${file}: duplicate skill name ${fields.name}`);
      names.set(fields.name, file);
    }
    if (fields['disable-model-invocation'] && !['true', 'false'].includes(fields['disable-model-invocation'])) {
      fail(`${file}: invalid disable-model-invocation value`);
    }
    counts.skills += 1;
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

function checkMcp(agentFiles) {
  const configPath = path.join(root, '.vibe', 'config.toml');
  if (!fs.existsSync(configPath)) {
    fail('missing .vibe/config.toml');
    return new Set();
  }
  const config = read(configPath);
  const blocks = config.split('[[mcp_servers]]').slice(1);
  const names = new Set();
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
    if (!/^\s*command\s*=\s*"[^"]+"/m.test(block)) fail(`${name}: missing command`);
    const argsMatch = block.match(/args\s*=\s*\[([\s\S]*?)\]/);
    if (!argsMatch) {
      fail(`${name}: missing args`);
      continue;
    }
    try {
      const args = JSON.parse(`[${argsMatch[1].replace(/,\s*$/, '')}]`);
      if (name === 'qa_playwright' && (!args[0]?.startsWith('@playwright/mcp@') || args[0].includes('@latest'))) {
        fail('qa_playwright: package must be pinned and must not use @latest');
      }
    } catch (error) {
      fail(`${name}: invalid args array: ${error.message}`);
    }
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
  return names;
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

function checkHooks() {
  const hookFiles = walk(pluginRoot, (file) => file.endsWith(`${path.sep}ai.mistral.vibe${path.sep}hooks.toml`));
  for (const file of hookFiles) {
    const pluginDirectory = path.dirname(path.dirname(file));
    const pluginName = path.basename(pluginDirectory);
    const readme = path.join(pluginDirectory, 'README.md');
    const names = [...read(file).matchAll(/^name\s*=\s*"([^"]+)"/gm)].map((match) => match[1]);
    if (fs.existsSync(readme)) {
      const documentation = read(readme);
      for (const name of names) {
        if (!documentation.includes(`${pluginName}:${name}`)) fail(`${readme}: missing hook ${pluginName}:${name}`);
      }
    }
    counts.hooks += names.length;
  }
}

function runHook(file, payload) {
  const result = spawnSync(process.execPath, [file], { input: JSON.stringify(payload), encoding: 'utf8' });
  if (result.status !== 0) fail(`${file}: hook exited ${result.status}: ${result.stderr}`);
  return result.stdout;
}

function checkHookSmokeTests() {
  const printHook = path.join(pluginRoot, 'print-tool-info', 'hooks', 'print-tool-info.cjs');
  const output = runHook(printHook, {
    tool_name: 'bash',
    cwd: root,
    tool_input: {
      command: 'curl -H "Authorization: Bearer abc123" --api-key secret123',
      password: 'hunter2',
      safe: 'ok',
      nested: { apiKey: 'xyz' },
    },
  });
  for (const secret of ['abc123', 'secret123', 'hunter2', 'xyz']) {
    if (output.includes(secret)) fail(`print-tool-info leaked ${secret}`);
  }
  if (!output.includes('[redacted]') || !output.includes('ok')) fail('print-tool-info redaction smoke test failed');
  counts.hookSmokeTests += 1;

  const alwaysHook = path.join(pluginRoot, 'always-on-skills', 'hooks', 'always-on-skills.cjs');
  const session = runHook(alwaysHook, { cwd: root });
  try {
    const parsed = JSON.parse(session);
    if (!parsed.hook_specific_output?.additional_context?.includes('unslop-tests')) {
      fail('always-on-skills session smoke test failed');
    }
  } catch (error) {
    fail(`always-on-skills returned invalid JSON: ${error.message}`);
  }
  counts.hookSmokeTests += 1;
}

try {
  checkPlugins();
  checkSkills();
  const agentFiles = checkAgents();
  checkMcp(agentFiles);
  checkGeneratedArtifacts();
  checkResources();
  checkHooks();
  checkHookSmokeTests();
} catch (error) {
  errors.push(`validator crashed: ${error.stack || error.message}`);
}

if (errors.length) {
  console.error(`Validation failed with ${errors.length} error(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log(`Validation passed: ${counts.plugins} plugins, ${counts.skills} skills, ${counts.agents} agents, ${counts.resourceRefs} resource refs, ${counts.hooks} hooks, ${counts.hookSmokeTests} hook smoke tests.`);
