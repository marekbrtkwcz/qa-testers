#!/usr/bin/env node

// Structural validation for the generated native Vibe project plugins.
// Run after `npm run build`; `npm run lint` runs it after the drift check.

const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const { createLogger } = require('./lib/log');
const {
  repoRoot,
  listFiles,
  listSkills,
  listAgents,
  listRules,
  listCommands,
  listGuides,
  listHooks,
  listPacks,
  loadBundles,
} = require('./lib/collection');
const { renderVibePlugins, VIBE_ROOT } = require('./lib/vibe');

const log = createLogger('validate:vibe');
const errors = [];
const { files, pluginNames } = renderVibePlugins();
const paths = [...files.keys()];
const bundles = loadBundles();
const skills = listSkills();
const commands = listCommands();
const agents = listAgents();
const rules = listRules();
const guides = listGuides();
const hooks = listHooks();
const packs = listPacks();

function count(pattern) {
  return paths.filter((file) => pattern.test(file)).length;
}

function check(condition, message) {
  if (!condition) errors.push(message);
}

function characters(value) {
  return Array.from(value).length;
}

const expectedCounts = {
  plugins: Object.keys(bundles).length + packs.length + hooks.length,
  skills: skills.length + commands.length + packs.length,
  agents: agents.length + packs.flatMap((pack) => pack.agents).length,
  knowledge: rules.length + guides.length + packs.filter((pack) => pack.guide).length,
  mcp: 5,
  hooks: 2,
};
const actualCounts = {
  plugins: pluginNames.length,
  skills: count(/\/skills\/[^/]+\/SKILL\.md$/),
  agents: count(/\/ai\.mistral\.vibe\/agents\/[^/]+\.toml$/),
  knowledge: count(/\/ai\.mistral\.vibe\/knowledge\/[^/]+\/KNOWLEDGE\.md$/),
  mcp: count(/\/mcp\.json$/),
  hooks: count(/\/ai\.mistral\.vibe\/hooks\.toml$/),
};
for (const [name, expected] of Object.entries(expectedCounts)) {
  check(actualCounts[name] === expected, `${name}: expected ${expected}, found ${actualCounts[name]}`);
}
check(pluginNames.length === 13, `plugins: expected the recommended 13, found ${pluginNames.length}`);

// Every expected file must be present on disk and byte-identical to the renderer output.
for (const [file, content] of files) {
  const target = path.join(repoRoot, file);
  if (!fs.existsSync(target)) {
    errors.push(`${file}: missing (run npm run build)`);
  } else if (!fs.readFileSync(target).equals(content)) {
    errors.push(`${file}: out of date (run npm run build)`);
  }
}

const mcpAliases = new Set();
for (const plugin of pluginNames) {
  const root = `${VIBE_ROOT}/${plugin}`;
  const manifestFile = `${root}/plugin.json`;
  const manifest = JSON.parse(files.get(manifestFile).toString('utf8'));
  check(manifest.extensions?.['ai.mistral.vibe']?.schemaVersion === 1, `${manifestFile}: missing Vibe extension`);
  check(manifest.name === plugin, `${manifestFile}: name does not match directory`);

  const mcpFile = `${root}/mcp.json`;
  if (files.has(mcpFile)) {
    const config = JSON.parse(files.get(mcpFile).toString('utf8'));
    check(config.$schema === 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json', `${mcpFile}: wrong schema`);
    for (const [name, server] of Object.entries(config.mcpServers || {})) {
      check(!mcpAliases.has(name), `${mcpFile}: duplicate MCP alias ${name}`);
      mcpAliases.add(name);
      check(server.type === 'stdio' && typeof server.command === 'string', `${mcpFile}: ${name} is not stdio`);
      check(!server.env || !('PLUGIN_ROOT' in server.env) && !('PLUGIN_DATA' in server.env), `${mcpFile}: reserved environment variable`);
    }
  }

  const hookFile = `${root}/ai.mistral.vibe/hooks.toml`;
  if (files.has(hookFile)) {
    const text = files.get(hookFile).toString('utf8');
    const types = [...text.matchAll(/^type = "([^"]+)"/gm)].map((match) => match[1]);
    check(types.length > 0, `${hookFile}: no hooks`);
    for (const type of types) check(['pre_agent', 'post_agent', 'pre_llm', 'post_llm', 'pre_tool', 'post_tool', 'notification', 'session_start', 'session_end'].includes(type), `${hookFile}: unsupported type ${type}`);
  }
}

for (const [file, content] of files) {
  const text = content.toString('utf8');
  if (/\/ai\.mistral\.vibe\/agents\/[^/]+\.toml$/.test(file)) {
    check(/^schema_version = 1$/m.test(text), `${file}: missing schema_version`);
    check(/^agent_type = "subagent"$/m.test(text), `${file}: agent_type must be subagent`);
    check(!/^(schemaVersion|agentType|displayName|enabledTools|disabledTools)\s*=/m.test(text), `${file}: camelCase agent field`);
    const description = text.match(/^description = (".*")$/m);
    const displayName = text.match(/^display_name = (".*")$/m);
    const instructions = text.match(/^instructions = (".*")$/m);
    const enabledTools = text.match(/^enabled_tools = (\[.*\])$/m);
    check(Boolean(description && displayName && instructions && enabledTools), `${file}: missing required agent fields`);
    if (description) check(characters(JSON.parse(description[1])) <= 300, `${file}: description exceeds 300 characters`);
    if (displayName) check(characters(JSON.parse(displayName[1])) <= 100, `${file}: display_name exceeds 100 characters`);
    if (instructions) check(characters(JSON.parse(instructions[1])) <= 65_536, `${file}: instructions exceed limit`);
    if (enabledTools) {
      const values = JSON.parse(enabledTools[1]);
      check(Array.isArray(values) && new Set(values).size === values.length, `${file}: duplicate enabled_tools`);
    }
    check(!text.includes('undefined:'), `${file}: unresolved qualified agent reference`);
    check(Buffer.byteLength(content) <= 65_536, `${file}: agent file exceeds 64 KiB`);
    check(/^[a-z0-9]+(?:-[a-z0-9]+)*\.toml$/.test(path.posix.basename(file)), `${file}: agent filename is not kebab-case`);
  }

  if (/\/ai\.mistral\.vibe\/knowledge\/[^/]+\/KNOWLEDGE\.md$/.test(file)) {
    const match = text.match(/^---\n([\s\S]*?)\n---/);
    check(Boolean(match), `${file}: missing frontmatter`);
    if (match) {
      const metadata = YAML.parse(match[1]);
      const folder = path.posix.basename(path.posix.dirname(file));
      check(metadata.name === folder, `${file}: knowledge name does not match folder`);
      check(typeof metadata.description === 'string' && characters(metadata.description) >= 5 && characters(metadata.description) <= 300, `${file}: invalid knowledge description`);
      check(!('applyTo' in metadata), `${file}: applyTo is not a native knowledge field`);
      if (metadata.display_name) check(characters(metadata.display_name) <= 100, `${file}: display_name exceeds 100 characters`);
    }
    check(Buffer.byteLength(content) <= 262_144, `${file}: knowledge entry exceeds 256 KiB`);
  }
}

// Source skill files and resources are copied byte-for-byte, not re-rendered.
const owners = new Map();
for (const [plugin, spec] of Object.entries(bundles)) {
  for (const name of spec.skills || []) owners.set(name, plugin);
}
let sourceSkillFiles = 0;
for (const skill of skills) {
  for (const file of listFiles(skill.dir)) {
    sourceSkillFiles += 1;
    const generated = `${VIBE_ROOT}/${owners.get(skill.folder)}/skills/${skill.folder}/${file}`;
    const expected = files.get(generated);
    check(Boolean(expected), `${generated}: source skill file was dropped`);
    if (expected) check(expected.equals(fs.readFileSync(path.join(skill.dir, file))), `${generated}: skill copy differs from source`);
  }
}
check(sourceSkillFiles === 223, `source skill files: expected 223, found ${sourceSkillFiles}`);

// Command-to-agent and pack-title handoffs must use qualified Vibe names.
const agentOwners = new Map();
const commandOwners = new Map();
for (const [plugin, spec] of Object.entries(bundles)) {
  for (const name of spec.agents || []) agentOwners.set(name, plugin);
  for (const name of spec.commands || []) commandOwners.set(name, plugin);
}
for (const pack of packs) {
  for (const agent of pack.agents) agentOwners.set(agent.slug, pack.slug);
}
let commandHandoffs = 0;
for (const command of commands) {
  if (!command.data.agent) continue;
  commandHandoffs += 1;
  const file = `${VIBE_ROOT}/${commandOwners.get(command.slug)}/skills/${command.slug}/SKILL.md`;
  const text = files.get(file)?.toString('utf8') || '';
  const qualified = `${agentOwners.get(command.data.agent)}:${command.data.agent}`;
  check(text.includes(qualified) && text.includes('config_name'), `${file}: handoff does not use ${qualified}`);
}
check(commandHandoffs === 21, `command handoffs: expected 21, found ${commandHandoffs}`);
for (const pack of packs) {
  const titles = new Map(pack.agents.map((agent) => [agent.data.title, agent]));
  for (const agent of pack.agents) {
    const file = `${VIBE_ROOT}/${pack.slug}/ai.mistral.vibe/agents/${agent.slug}.toml`;
    const text = files.get(file)?.toString('utf8') || '';
    const match = text.match(/^instructions = (".*")$/m);
    const instructions = match ? JSON.parse(match[1]) : '';
    const references = [
      ...(agent.data.copilot?.handoffs || []).map((handoff) => handoff.agent),
      ...(agent.data.copilot?.agents || []),
    ];
    for (const reference of references) {
      if (reference === '*') continue;
      const target = titles.get(reference);
      check(Boolean(target), `${file}: unresolved pack reference ${reference}`);
      if (target) check(instructions.includes(`${pack.slug}:${target.slug}`), `${file}: missing qualified handoff ${pack.slug}:${target.slug}`);
    }
  }
}

log.finish({
  errors,
  ok: `(${actualCounts.plugins} plugins, ${actualCounts.skills} skills, ${actualCounts.agents} agents, ${actualCounts.knowledge} knowledge, ${sourceSkillFiles} byte-identical source files, ${commandHandoffs} command handoffs)`,
  next: [],
});
