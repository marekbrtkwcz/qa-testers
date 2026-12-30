// Native Mistral Vibe project-plugin renderer.
//
// The existing plugins/, rules/, hooks/ and catalog/ trees remain the multi-host build.
// This module adds a second, generated output tree under .vibe/plugins/. Vibe discovers
// project plugins there (the project must be trusted), and reads agents, hooks, MCP and
// knowledge from the ai.mistral.vibe extension directory.

const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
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
  listMcpServers,
  loadBundles,
  loadPackage,
} = require('./collection');
const { CONTEXT_PLACEHOLDERS } = require('./hosts');

const VIBE_ROOT = '.vibe/plugins';
const VIBE_EXTENSION_DIR = 'ai.mistral.vibe';
const AGENT_PLUGINS_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';
const MCP_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json';
const MAX_AGENT_FILE_BYTES = 65_536;
const MAX_AGENT_INSTRUCTIONS = 65_536;
const MAX_AGENT_DESCRIPTION = 300;
const MAX_DISPLAY_NAME = 100;
const MAX_KNOWLEDGE_BYTES = 262_144;

function json(value) {
  return Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
}

function frontmatter(fields, body) {
  return `---\n${YAML.stringify(fields, { lineWidth: 0 })}---\n\n${body}`;
}

function cleanText(value, fallback = '') {
  const text = String(value || fallback).replace(/\s+/g, ' ').trim();
  return text;
}

function characterLength(value) {
  return Array.from(value).length;
}

function truncate(value, max) {
  const text = cleanText(value);
  if (characterLength(text) <= max) return text;
  const chars = Array.from(text);
  const shortened = chars.slice(0, max - 1);
  const lastSpace = shortened.lastIndexOf(' ');
  const cut = lastSpace > max * 0.6 ? shortened.slice(0, lastSpace) : shortened;
  return `${cut.join('').trimEnd()}…`;
}

function tomlString(value) {
  // JSON string escaping is valid TOML basic-string escaping for the strings used here.
  return JSON.stringify(value);
}

function tomlArray(values) {
  return `[${values.map(tomlString).join(', ')}]`;
}

function plainGuide(file) {
  const text = fs.readFileSync(file, 'utf8');
  const normalized = text.replace(/\r\n/g, '\n');
  const summary = normalized
    .split(/\n{2,}/)
    .find((block) => block.trim() && !block.startsWith('#'));
  return {
    file,
    title: (normalized.match(/^# (.+)$/m) || [])[1] || null,
    summary: summary ? summary.replace(/\s+/g, ' ').trim() : '',
    text,
  };
}

function renderVibePlugins() {
  const pkg = loadPackage();
  const bundles = loadBundles();
  const skills = listSkills();
  const regularAgents = listAgents();
  const commands = listCommands();
  const rules = listRules();
  const guides = listGuides();
  const hooks = listHooks();
  const packs = listPacks();
  const mcpServers = listMcpServers();

  const skillsByName = new Map(skills.map((skill) => [skill.folder, skill]));
  const commandsByName = new Map(commands.map((command) => [command.slug, command]));
  const guidesByName = new Map(guides.map((guide) => [guide.slug, guide]));
  const serversByName = new Map(mcpServers.map((server) => [server.slug, server]));
  const regularEntries = regularAgents.map((agent) => {
    const plugin = Object.keys(bundles).find((name) => (bundles[name].agents || []).includes(agent.slug));
    if (!plugin) throw new Error(`src/agents/${agent.slug}.md is not assigned to a bundle`);
    return { ...agent, plugin };
  });
  const regularBySlug = new Map(regularEntries.map((agent) => [agent.slug, agent]));

  const packEntries = packs.map((pack) => ({
    ...pack,
    agents: pack.agents.map((agent) => ({ ...agent, plugin: pack.slug, pack })),
  }));
  const packByName = new Map(packEntries.map((pack) => [pack.slug, pack]));
  const allAgentEntries = [
    ...regularEntries,
    ...packEntries.flatMap((pack) => pack.agents),
  ];
  const agentOwner = new Map(allAgentEntries.map((agent) => [agent.slug, agent]));
  const skillOwner = new Map();
  for (const [plugin, spec] of Object.entries(bundles)) {
    for (const name of [...(spec.skills || []), ...(spec.commands || [])]) skillOwner.set(name, plugin);
  }
  for (const pack of packs) skillOwner.set(pack.slug, pack.slug);

  const repoUrl = pkg.repository.url.replace(/\.git$/, '');
  const author = { name: pkg.author, url: 'https://jaktestowac.pl' };
  const expected = new Map();
  const pluginNames = [
    ...Object.keys(bundles),
    ...packEntries.map((pack) => pack.slug),
    ...hooks.map((hook) => hook.slug),
  ];
  if (new Set(pluginNames).size !== pluginNames.length) throw new Error('duplicate Vibe plugin name');
  const rulesPlugin = 'qa-core';

  function put(file, content) {
    if (expected.has(file)) throw new Error(`duplicate generated Vibe path: ${file}`);
    expected.set(file, Buffer.isBuffer(content) ? content : Buffer.from(content));
  }

  function qualified(agent) {
    return `${agent.plugin}:${agent.slug}`;
  }

  function manifest(plugin, description, keywords) {
    return {
      $schema: AGENT_PLUGINS_SCHEMA,
      name: plugin,
      version: pkg.version,
      description,
      author,
      homepage: repoUrl,
      repository: repoUrl,
      license: pkg.license,
      keywords,
      extensions: { 'ai.mistral.vibe': { schemaVersion: 1 } },
    };
  }

  function keywordsFor(plugin) {
    return [...new Set(['testing', 'quality-engineering', 'mistral-vibe', ...plugin.split('-').filter((word) => word.length > 2)])];
  }

  function serverList(items, explicit = []) {
    const names = [...new Set([...explicit, ...items.flatMap((item) => item.data.mcp || [])])].sort();
    return names.map((name) => {
      const server = serversByName.get(name);
      if (!server) throw new Error(`unknown MCP server: ${name}`);
      return server;
    });
  }

  function normalizedIdentifier(value) {
    return String(value).replace(/[^A-Za-z0-9_$]/g, '_');
  }

  function mcpAlias(server, plugin) {
    // Vibe protects a configured server's name and credentials. A project plugin
    // therefore gets its own stdio alias instead of shadowing the user's server.
    return `${normalizedIdentifier(server.data.name)}_${normalizedIdentifier(plugin)}`;
  }

  function mcpConfig(servers, plugin) {
    const mcpServers = {};
    for (const server of servers) {
      mcpServers[mcpAlias(server, plugin)] = {
        type: 'stdio',
        command: server.data.command,
        args: server.data.args || [],
      };
    }
    return json({ $schema: MCP_SCHEMA, mcpServers });
  }

  function enabledTools(agent) {
    const capabilities = new Set(agent.data.capabilities || []);
    const tools = ['skill*', 'ask_user_question'];
    if (capabilities.has('read')) tools.push('read_file', 'file_system.read_file');
    if (capabilities.has('search')) tools.push('grep', 'search', 'file_system.grep', 'file_system.search');
    if (capabilities.has('edit')) tools.push('write_file', 'file_system.write_file', 'edit', 'file_system.edit');
    if (capabilities.has('execute')) {
      tools.push('bash', 'git_bash', 'powershell', 'file_system.bash', 'process_*', 'process.*');
    }
    if (capabilities.has('web')) tools.push('web_search', 'web_fetch');
    if (capabilities.has('todo')) tools.push('todo', 'todo_*');
    if (capabilities.has('agent')) tools.push('agents.*', 'agents_*');
    for (const name of agent.data.mcp || []) {
      const server = serversByName.get(name);
      if (!server) throw new Error(`unknown MCP server ${name} on ${agent.slug}`);
      const alias = mcpAlias(server, agent.plugin);
      tools.push(`${alias}_*`, `mcp_${alias}.*`, `${alias}.*`);
    }
    return [...new Set(tools)];
  }

  function rewriteGuideLinks(text) {
    return String(text).replace(/(\]\()([^)\s]+)((?:\s+"[^"]*")?\))/g, (match, prefix, href, suffix) => {
      if (/^(https?:|mailto:|#)/.test(href)) return match;
      const [clean, anchor] = href.split('#');
      let target = null;
      const agentMatch = clean.match(/(?:^|\/)agents\/([^/]+)\.md$/);
      const skillMatch = clean.match(/(?:^|\/)skills\/([^/]+)\/SKILL\.md$/);
      const ruleMatch = clean.match(/(?:^|\/)rules(?:\/(?:claude|codex|copilot)\/.+)?\/([^/]+)\.md$/);
      if (agentMatch && agentOwner.has(agentMatch[1])) {
        const agent = agentOwner.get(agentMatch[1]);
        target = `../../${agent.plugin}/${VIBE_EXTENSION_DIR}/agents/${agent.slug}.toml`;
      } else if (skillMatch && skillOwner.has(skillMatch[1])) {
        target = `../../${skillOwner.get(skillMatch[1])}/skills/${skillMatch[1]}/SKILL.md`;
      } else if (ruleMatch && rules.some((rule) => rule.slug === ruleMatch[1])) {
        target = `../../qa-core/rules/${ruleMatch[1]}.md`;
      } else if (/(?:^|\/)rules\/?$/.test(clean)) {
        target = '../../qa-core/rules/';
      }
      if (!target) return match;
      return `${prefix}${target}${anchor ? `#${anchor}` : ''}${suffix}`;
    });
  }

  function rewritePackText(text, pack) {
    let result = String(text || '');
    const titles = pack.agents
      .map((agent) => agent.data.title)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    for (const title of titles) {
      const target = pack.agents.find((agent) => agent.data.title === title);
      if (target) result = result.split(title).join(qualified(target));
    }
    return result;
  }

  function packHandoffInstructions(agent, pack) {
    const copilot = agent.data.copilot || {};
    const handoffs = copilot.handoffs || [];
    const agents = copilot.agents || [];
    if (!handoffs.length && !agents.length) return '';
    const canDelegate = (agent.data.capabilities || []).includes('agent');
    const lines = [
      '',
      '## Vibe handoffs',
      '',
      canDelegate
        ? 'Use `agents.spawn` with the qualified names below. If delegation is unavailable, return the work to the caller and say so.'
        : 'Return the handoff packet to the caller; do not spawn another agent. The caller will route it using the qualified names below.',
    ];
    for (const handoff of handoffs) {
      if (!handoff.agent || handoff.agent === '*') continue;
      const target = pack.agents.find((candidate) => candidate.data.title === handoff.agent);
      if (!target) throw new Error(`unresolved pack handoff ${handoff.agent} on ${agent.slug}`);
      const label = handoff.label || handoff.agent;
      const prompt = handoff.prompt ? ` ${rewritePackText(handoff.prompt, pack)}` : '';
      lines.push(`- ${label} → \`${qualified(target)}\`${prompt}`);
    }
    for (const name of agents) {
      if (name === '*') continue;
      const target = pack.agents.find((candidate) => candidate.data.title === name);
      if (!target) throw new Error(`unresolved pack agent ${name} on ${agent.slug}`);
      lines.push(`- ${canDelegate ? 'Available' : 'Caller-routed'} pack agent: \`${qualified(target)}\``);
    }
    return lines.join('\n');
  }

  function agentInstructions(agent) {
    const capabilities = new Set(agent.data.capabilities || []);
    const pack = agent.pack ? packByName.get(agent.plugin) : null;
    let body = pack ? rewritePackText(agent.body, pack) : agent.body;
    const source = path.relative(repoRoot, agent.file).split(path.sep).join('/');
    const identity = [
      '',
      '## Vibe agent identity',
      '',
      `- Qualified name: \`${qualified(agent)}\`.`,
      `- Source definition: \`${source}\`.`,
      `- Capabilities: ${(agent.data.capabilities || []).join(', ')}.`,
    ];
    if (!capabilities.has('edit')) identity.push('- Do not create, modify or delete files; report the required change instead.');
    if (!capabilities.has('execute')) identity.push('- Do not execute commands or start background processes.');
    if (!capabilities.has('agent')) identity.push('- Do not spawn other agents.');
    if (pack) identity.push('- Vibe 3.2.9 subagent sessions cannot spawn further subagents; return the work to the caller instead.');
    if ((agent.data.mcp || []).length) identity.push(`- Source MCP servers: ${(agent.data.mcp || []).join(', ')}. Vibe 3.2.9 subagent sessions do not inherit MCP; perform MCP-dependent work in the root conversation and do not claim it was performed here.`);
    body = `${body.trimEnd()}\n${identity.join('\n')}`;
    const fullDescription = cleanText(agent.data.description);
    if (characterLength(fullDescription) > MAX_AGENT_DESCRIPTION) {
      const sourceDescription = pack ? rewritePackText(agent.data.description, pack) : agent.data.description;
      body += `\n## Source description\n\n${sourceDescription.trimEnd()}\n`;
    }
    if (pack) body += `\n${packHandoffInstructions(agent, pack)}`;
    return `${body.trimEnd()}\n`;
  }

  function agentToml(agent) {
    const instructions = agentInstructions(agent);
    const pack = agent.pack ? packByName.get(agent.plugin) : null;
    const sourceDescription = pack ? rewritePackText(agent.data.description, pack) : agent.data.description;
    const description = truncate(sourceDescription, MAX_AGENT_DESCRIPTION) || agent.slug;
    const displayName = truncate(agent.data.title || agent.data.name, MAX_DISPLAY_NAME) || agent.slug;
    if (characterLength(instructions) > MAX_AGENT_INSTRUCTIONS) {
      throw new Error(`${agent.file}: Vibe instructions exceed ${MAX_AGENT_INSTRUCTIONS} characters`);
    }
    const content = [
      'schema_version = 1',
      'agent_type = "subagent"',
      `display_name = ${tomlString(displayName)}`,
      `description = ${tomlString(description)}`,
      `instructions = ${tomlString(instructions)}`,
      `enabled_tools = ${tomlArray(enabledTools(agent))}`,
      '',
    ].join('\n');
    if (Buffer.byteLength(content) > MAX_AGENT_FILE_BYTES) {
      throw new Error(`${agent.file}: generated Vibe agent exceeds ${MAX_AGENT_FILE_BYTES} bytes`);
    }
    return Buffer.from(content);
  }

  function commandSkill(command) {
    const data = command.data;
    const inputNames = Object.keys(data.inputs || {});
    const fields = {
      name: data.name,
      description: data.description,
      'user-invocable': true,
      'disable-model-invocation': true,
    };
    if (inputNames.length) fields['argument-hint'] = inputNames.map((name) => `[${name}]`).join(' ');
    const out = [`# ${data.title || data.name}`, ''];
    if (inputNames.length) {
      out.push(
        '## Inputs',
        '',
        'Take these from what the user typed after the command, or from the conversation. Ask for any you need that are missing.',
        '',
        ...inputNames.map((name) => `- \`${name}\`${data.inputs[name] ? `: ${data.inputs[name]}` : ''}`),
        '',
      );
    }
    if (data.agent) {
      const target = agentOwner.get(data.agent);
      if (!target) throw new Error(`command ${command.slug} refers to unknown agent ${data.agent}`);
      out.push(
        '## Who does the work',
        '',
        `Start the subagent \`${qualified(target)}\` with \`agents.spawn\`: set \`config_name\` to that qualified name and put the task in \`message\`.`,
        'If the agent is unavailable or nested delegation is blocked, do the task yourself following the steps below and say so.',
        '',
        ...((target.data.mcp || []).length ? ['Vibe 3.2.9 subagent sessions do not inherit MCP; perform MCP-dependent steps in this root conversation and do not claim subagent browser/API exploration.', ''] : []),
      );
    }
    const text = command.body.replace(/\{\{([A-Za-z]+)\}\}/g, (_, name) => CONTEXT_PLACEHOLDERS[name] || `<${name}>`);
    return frontmatter(fields, `${out.join('\n')}\n${text}`);
  }

  function packSkill(pack) {
    const orchestrator = pack.agents.find((agent) => agent.slug === pack.data.orchestrator);
    if (!orchestrator) throw new Error(`pack ${pack.slug} has no orchestrator`);
    const helpers = pack.agents.filter((agent) => agent !== orchestrator);
    const hasMcp = pack.agents.some((agent) => (agent.data.mcp || []).length > 0);
    const fields = {
      name: pack.slug,
      description: `${pack.data.description} Runs the ${pack.data.title} orchestration pack in Mistral Vibe.`,
      'user-invocable': true,
      'disable-model-invocation': true,
    };
    const rows = helpers.map((agent) => `| ${agent.data.title || agent.slug} | \`${qualified(agent)}\` |`);
    const out = [
      `# ${pack.data.title}`,
      '',
      '## How to run this pack',
      '',
      'You are the orchestrator in this conversation. Coordinate the work and hand each step to a pack subagent with `agents.spawn` (`config_name` is the qualified name below).',
      '',
      'The root conversation can spawn one level in Vibe 3.2.9. A spawned orchestrator cannot spawn further subagents in this version; in that case return the packet to this conversation and perform the step here. If an agent is unavailable, state the fallback in the summary.',
      '',
      ...(hasMcp ? ['Vibe 3.2.9 subagent sessions do not inherit MCP; perform browser, OpenAPI or other MCP-dependent exploration in this root conversation.', ''] : []),
      `| Source title | Vibe subagent |`,
      '| --- | --- |',
      ...rows,
      '',
      `The orchestrator is also available as \`${qualified(orchestrator)}\`; normally coordinate in this conversation instead of spawning a second orchestrator.`,
      '',
      '---',
      '',
    ];
    return frontmatter(fields, `${out.join('\n')}\n${rewritePackText(orchestrator.body, pack)}`);
  }

  function knowledgeDescription(value, fallback) {
    const description = truncate(value || fallback, 300);
    return characterLength(description) >= 5 ? description : `Knowledge: ${fallback}`;
  }

  function putKnowledge(root, name, title, description, body, link) {
    const fields = { name, description: knowledgeDescription(description, name) };
    if (title) fields.display_name = truncate(title, MAX_DISPLAY_NAME);
    const linkLine = link ? `\nFull source document: [Open the document](${link}).\n` : '';
    const content = frontmatter(fields, `${body.trimEnd()}\n${linkLine}`);
    if (Buffer.byteLength(content) > MAX_KNOWLEDGE_BYTES) throw new Error(`knowledge entry ${root}/${name} is too large`);
    put(`${root}/${VIBE_EXTENSION_DIR}/knowledge/${name}/KNOWLEDGE.md`, Buffer.from(content));
  }

  function pluginReadme(plugin, description, skillNames, agentEntries, knowledgeNames, servers, hookNames = []) {
    const out = [
      '<!-- Generated by scripts/build.js from src/ and bundles.yaml. Do not edit. -->',
      '',
      `# ${plugin} — Mistral Vibe`,
      '',
      description,
      '',
      'This directory is a native project plugin discovered from `.vibe/plugins/` when the project folder is trusted.',
      '',
      '## Skills',
      '',
      ...(skillNames.length ? skillNames.map((name) => `- \`${plugin}:${name}\``) : ['- None.']),
      '',
      '## Subagents',
      '',
      ...(agentEntries.length ? agentEntries.map((agent) => `- \`${qualified(agent)}\` — ${truncate(agent.data.description, 180)}`) : ['- None.']),
      '',
      '## Knowledge',
      '',
      ...(knowledgeNames.length ? knowledgeNames.map((name) => `- \`${plugin}:${name}\` (documentation; no automatic path scope)`) : ['- None.']),
      '',
    ];
    if (servers.length) {
      out.push('## MCP servers', '', ...servers.map((server) => `- \`${mcpAlias(server, plugin)}\` (source: \`${server.data.name}\`): \`${[server.data.command, ...(server.data.args || [])].join(' ')}\``), '', 'Vibe 3.2.9 subagent sessions do not inherit MCP; use the root conversation for MCP-dependent steps.', '');
    }
    if (hookNames.length) {
      out.push('## Hooks', '', ...hookNames.map((name) => `- \`${plugin}:${name}\` — native Vibe hook`), '');
    }
    return Buffer.from(`${out.join('\n')}\n`);
  }

  // The root readme is inside the generated subtree and documents the accepted compatibility limits.
  const totalSkills = skills.length + commands.length + packs.length;
  const totalAgents = allAgentEntries.length;
  const totalKnowledge = rules.length + guides.length + packs.filter((pack) => pack.guide).length;
  const rootLines = [
    '<!-- Generated by scripts/build.js from src/ and bundles.yaml. Do not edit. -->',
    '',
    '# Mistral Vibe project plugins',
    '',
    `Generated ${pluginNames.length} plugins: ${totalSkills} skill entry points (${skills.length} source skills, ${commands.length} commands, ${packs.length} pack orchestrators), ${totalAgents} native subagents and ${totalKnowledge} knowledge entries.`,
    '',
    '## Use',
    '',
    '1. Trust this project folder in Vibe, then run `/reload-plugins`.',
    '2. Inspect `/plugins`, `/skills`, `/mcp` and `/hooks` as applicable.',
    '3. Start a new session after changing hooks. Plugin agents are subagents only; they are not primary `--agent` profiles.',
    '',
    '## Compatibility notes',
    '',
    '- Commands are explicit, user-invocable skills with model invocation disabled; there is no separate native Vibe command component.',
    '- Rules and guides are knowledge/documentation. Their source `applyTo` globs are retained as documentation, not automatic path-scoped injection.',
    '- Pack orchestrators have both a native subagent and an orchestrator skill. Tested on Vibe 3.2.9: the root can spawn one level, but child sessions have nested subagents disabled; use the root orchestrator skill or perform the step directly.',
    '- MCP uses native stdio configuration with per-plugin aliases such as `playwright_qa_core`, avoiding collisions with a configured user server. Playwright requires `npx` and network access on first use.',
    '- Vibe 3.2.9 subagent sessions do not inherit MCP servers; MCP-dependent agent steps must run in the root conversation or root orchestrator skill.',
    '- Hook scripts require Node.js and use `PLUGIN_DATA` for persistent logs.',
    '',
    '## Plugins',
    '',
    ...pluginNames.map((name) => `- \`.vibe/plugins/${name}/\``),
    '',
  ];
  put(`${VIBE_ROOT}/README.md`, Buffer.from(rootLines.join('\n')));

  // Bundles: copy source skills byte-for-byte, render commands and agents, and add native MCP/knowledge.
  for (const [plugin, spec] of Object.entries(bundles)) {
    const root = `${VIBE_ROOT}/${plugin}`;
    const agentEntries = (spec.agents || []).map((name) => regularBySlug.get(name));
    const commandEntries = (spec.commands || []).map((name) => commandsByName.get(name));
    const servers = serverList([...agentEntries, ...commandEntries], spec.mcp || []);
    const skillNames = [...(spec.skills || []), ...commandEntries.map((command) => command.slug)];
    const knowledgeNames = plugin === rulesPlugin ? rules.map((rule) => rule.slug) : [];
    put(`${root}/plugin.json`, json(manifest(plugin, spec.description, keywordsFor(plugin))));
    put(`${root}/.vibe-generated`, 'Generated by scripts/build.js; edit src/ or bundles.yaml instead.\n');
    for (const name of spec.skills || []) {
      const source = skillsByName.get(name);
      if (!source) throw new Error(`unknown skill ${name} in ${plugin}`);
      for (const file of listFiles(source.dir)) {
        put(`${root}/skills/${name}/${file}`, fs.readFileSync(path.join(source.dir, file)));
      }
    }
    for (const command of commandEntries) {
      put(`${root}/skills/${command.slug}/SKILL.md`, Buffer.from(commandSkill(command)));
    }
    for (const agent of agentEntries) {
      put(`${root}/${VIBE_EXTENSION_DIR}/agents/${agent.slug}.toml`, agentToml(agent));
    }
    for (const name of spec.guides || []) {
      const guide = guidesByName.get(name);
      if (!guide) throw new Error(`unknown guide ${name} in ${plugin}`);
      put(`${root}/guides/${name}.md`, Buffer.from(rewriteGuideLinks(fs.readFileSync(guide.file, 'utf8'))));
      knowledgeNames.push(name);
      putKnowledge(root, name, guide.title || name, guide.summary, `# ${guide.title || name}\n\n${guide.summary}`, `../../../guides/${name}.md`);
    }
    if (servers.length) put(`${root}/mcp.json`, mcpConfig(servers, plugin));
    put(`${root}/README.md`, pluginReadme(plugin, spec.description, skillNames, agentEntries, knowledgeNames, servers));
  }

  // Rules live in qa-core so the conversion keeps the recommended 13-plugin shape.
  if (!bundles[rulesPlugin]) throw new Error('qa-core bundle is required for Vibe rules knowledge');
  const rulesRoot = `${VIBE_ROOT}/${rulesPlugin}`;
  for (const rule of rules) {
    const source = fs.readFileSync(rule.file);
    put(`${rulesRoot}/rules/${rule.slug}.md`, source);
    const scope = (rule.data.applyTo || []).map((glob) => `- \`${glob}\``).join('\n');
    const body = `${rule.body.trimEnd()}\n\n## Vibe scope note\n\nThe source \`applyTo\` globs are documentation only; Vibe does not automatically inject this knowledge based on paths.\n\n${scope}\n`;
    putKnowledge(rulesRoot, rule.slug, rule.slug, rule.data.description, body, `../../../rules/${rule.slug}.md`);
  }

  // Packs: every source agent becomes a native subagent, while the orchestrator also gets a skill entry point.
  for (const pack of packEntries) {
    const root = `${VIBE_ROOT}/${pack.slug}`;
    const servers = serverList(pack.agents);
    const knowledgeNames = [];
    put(`${root}/plugin.json`, json(manifest(pack.slug, pack.data.description, ['orchestration', 'subagents', 'testing', 'quality-engineering', 'mistral-vibe'])));
    put(`${root}/.vibe-generated`, 'Generated by scripts/build.js; edit src/ or bundles.yaml instead.\n');
    for (const agent of pack.agents) {
      put(`${root}/${VIBE_EXTENSION_DIR}/agents/${agent.slug}.toml`, agentToml(agent));
    }
    put(`${root}/skills/${pack.slug}/SKILL.md`, Buffer.from(packSkill(pack)));
    if (servers.length) put(`${root}/mcp.json`, mcpConfig(servers, pack.slug));
    if (pack.guide) {
      const guide = plainGuide(pack.guide);
      const name = `${pack.slug}-guide`;
      knowledgeNames.push(name);
      put(`${root}/GUIDE.md`, fs.readFileSync(pack.guide));
      putKnowledge(root, name, guide.title || pack.data.title, guide.summary, `# ${guide.title || pack.data.title}\n\n${guide.summary}`, '../../../GUIDE.md');
    }
    put(`${root}/README.md`, pluginReadme(pack.slug, pack.data.description, [pack.slug], pack.agents, knowledgeNames, servers));
  }

  // Hook plugins use source-owned Vibe TOML and scripts; existing Claude/Copilot files are untouched.
  for (const hook of hooks) {
    const root = `${VIBE_ROOT}/${hook.slug}`;
    const vibeSource = path.join(hook.dir, 'vibe');
    const vibeFiles = listFiles(vibeSource);
    if (!vibeFiles.includes('hooks.toml')) throw new Error(`${hook.dir}/vibe/hooks.toml is missing`);
    put(`${root}/plugin.json`, json(manifest(hook.slug, hook.data.description, ['hooks', 'testing', 'quality-engineering', 'mistral-vibe'])));
    put(`${root}/.vibe-generated`, 'Generated by scripts/build.js; edit src/ or bundles.yaml instead.\n');
    for (const file of vibeFiles) {
      const target = file === 'hooks.toml' ? `${root}/${VIBE_EXTENSION_DIR}/hooks.toml` : `${root}/hooks/${file}`;
      put(target, fs.readFileSync(path.join(vibeSource, file)));
    }
    for (const file of hook.shared) put(`${root}/hooks/${file}`, fs.readFileSync(path.join(hook.dir, file)));
    put(`${root}/README.md`, pluginReadme(hook.slug, hook.data.description, [], [], [], [], [hook.slug]));
  }

  return { files: expected, pluginNames };
}

module.exports = { renderVibePlugins, VIBE_ROOT };
