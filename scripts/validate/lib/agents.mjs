import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

import {
  root, pluginRoot, errors, counts, SEMVER, K6_MIN_VERSION, AGENT_DESCRIPTION_MAX, SKILL_DESCRIPTION_MAX,
  KNOWLEDGE_NAME_PATTERN, KNOWLEDGE_NAME_MAX, KNOWLEDGE_DESCRIPTION_MIN, KNOWLEDGE_DESCRIPTION_MAX,
  KNOWLEDGE_DISPLAY_NAME_MAX, KNOWLEDGE_ICON_MAX, KNOWLEDGE_FOLDERS_MAX, KNOWLEDGE_ENTRYPOINT_BYTES_MAX,
  SCRIPT_EXTENSIONS,
  fail, read, walk, parseJson, frontmatter, stripFrontmatter, firstSentence, scriptStem, parseTomlStringArray,
} from './util.mjs';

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

const MCP_PROTOCOL_VERSION = '2024-11-05';

function isMcpInitializeResponse(response) {
  if (!response || response.jsonrpc !== '2.0' || response.id !== 1 || response.error !== undefined) return false;
  const result = response.result;
  if (!result || typeof result !== 'object' || Array.isArray(result)) return false;
  if (result.protocolVersion !== MCP_PROTOCOL_VERSION) return false;
  const { capabilities, serverInfo } = result;
  if (!capabilities || typeof capabilities !== 'object' || Array.isArray(capabilities)) return false;
  return Boolean(
    serverInfo
    && typeof serverInfo === 'object'
    && !Array.isArray(serverInfo)
    && typeof serverInfo.name === 'string'
    && serverInfo.name.trim()
    && typeof serverInfo.version === 'string'
    && serverInfo.version.trim()
  );
}

function parseMcpInitializeResponse(output) {
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const message = JSON.parse(line);
      if (message?.id === 1) return message;
    } catch {
      continue;
    }
  }
  return null;
}

function smokeTestMcpServer(name, server, { timeoutMs = 30000, offlineHint = '', skipIfMissing = true } = {}) {
  const initRequest = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: MCP_PROTOCOL_VERSION,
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
    if (result.error.code === 'ENOENT' && skipIfMissing) {
      console.log(`${server.command} not found on PATH; skipping ${name} MCP smoke test`);
      return;
    }
    fail(`${name} MCP smoke test: failed to spawn: ${result.error.message}${offlineHint}`);
    return;
  }
  if (result.status !== 0) {
    fail(`${name} MCP smoke test: exited ${result.status}. stderr: ${(result.stderr || '').slice(0, 500)}${offlineHint}`);
    return;
  }
  const output = result.stdout || '';
  const response = parseMcpInitializeResponse(output);
  if (!isMcpInitializeResponse(response)) {
    fail(`${name} MCP smoke test: invalid initialize response. stdout: ${output.slice(0, 500)}${offlineHint}`);
    return;
  }
  console.log(`${name} MCP smoke test: OK (initialize handshake succeeded)`);
}

function checkMcpSmokeTests(mcpServers) {
  // Sends a JSON-RPC initialize to configured MCP servers and expects a valid response.
  // Proves each MCP server starts with its pinned flags and speaks the protocol.
  const smokeAll = process.argv.includes('--smoke-all-mcp');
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
        skipIfMissing: !smokeAll,
      });
    }
  }

  if (smokeAll) {
    for (const name of ['qa_playwright', 'qa_chrome_devtools']) {
      const server = mcpServers.get(name);
      if (!server) {
        fail(`${name} not found in .vibe/config.toml; cannot run MCP smoke test`);
        continue;
      }
      smokeTestMcpServer(name, server, {
        timeoutMs: 60000,
        offlineHint: ' (npx MCP servers may need network access on first run to download the pinned package)',
        skipIfMissing: false,
      });
    }
  }
}

function checkMcpSmokeTestHarness() {
  const validResponse = `console.log(JSON.stringify({jsonrpc:'2.0',id:1,result:{protocolVersion:'2024-11-05',capabilities:{},serverInfo:{name:'self-test',version:'1'}}}));`;
  const cases = [
    ['non-zero exit', `${validResponse}process.exit(7);`, 1],
    ['JSON-RPC error', `console.log(JSON.stringify({jsonrpc:'2.0',id:1,error:{code:-1,message:'expected self-test error'}}));`, 1],
    ['malformed result', `console.log(JSON.stringify({id:1,result:{protocolVersion:'not-a-version',serverInfo:true}}));`, 1],
    ['valid response', validResponse, 0],
  ];
  for (const [name, source, expectedErrors] of cases) {
    const errorOffset = errors.length;
    smokeTestMcpServer(`validator self-test ${name}`, {
      command: process.execPath,
      args: ['-e', source],
    }, { skipIfMissing: false });
    const captured = errors.splice(errorOffset);
    counts.scriptChecks += 1;
    if (captured.length !== expectedErrors) {
      fail(`MCP smoke test harness: ${name} expected ${expectedErrors} validation error(s), got ${captured.length}`);
    }
  }
}

export { checkAgents, checkMcp, checkMcpReadmeDocs, checkVersionDocs, parseK6Version, compareNumericVersions, checkK6Version, isMcpInitializeResponse, parseMcpInitializeResponse, smokeTestMcpServer, checkMcpSmokeTests, checkMcpSmokeTestHarness };
