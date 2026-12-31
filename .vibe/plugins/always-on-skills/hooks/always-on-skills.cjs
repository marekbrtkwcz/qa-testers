#!/usr/bin/env node
// Native Vibe adapter for the always-on-skills hook.
// session: return additional_context through hook_specific_output.
// post-tool: restate path-scoped invariants after supported file tools and log under PLUGIN_DATA.
// Never blocks: every path exits 0.

const fs = require('fs');
const path = require('path');

const MODE = process.argv[2] || 'session';

function warn(message) {
  process.stderr.write(`always-on-skills: ${message}\n`);
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function output(value) {
  process.stdout.write(JSON.stringify(value));
}

function isValidConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config) || !Array.isArray(config.skills)) return false;
  if (config.version !== undefined && config.version !== 1) return false;
  return config.skills.every((skill) => {
    if (!skill || typeof skill !== 'object' || Array.isArray(skill)) return false;
    if (typeof skill.name !== 'string' || !skill.name.trim()) return false;
    if (typeof skill.invariant !== 'string' || !skill.invariant.trim()) return false;
    if (skill.enabled !== undefined && typeof skill.enabled !== 'boolean') return false;
    if (skill.appliesTo !== undefined && (!Array.isArray(skill.appliesTo) || !skill.appliesTo.every(
      (pattern) => typeof pattern === 'string' && pattern.trim().length > 0,
    ))) return false;
    return true;
  });
}

function loadConfig(projectDir) {
  const candidates = [
    path.join(projectDir, '.vibe', 'always-on-skills.json'),
    path.join(__dirname, 'always-on-skills.json'),
  ];
  for (const [index, file] of candidates.entries()) {
    if (!fs.existsSync(file)) continue;
    const action = index === 0 ? 'using default' : 'skipping';
    let config;
    try {
      config = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      config = undefined;
    }
    if (config === undefined) {
      warn(`${file} is not valid JSON - ${action}.`);
      if (index === 0) continue;
      return null;
    }
    if (!isValidConfig(config)) {
      warn(`${file} has invalid config - ${action}.`);
      if (index === 0) continue;
      return null;
    }
    return config;
  }
  warn('no always-on-skills.json found - skipping.');
  return null;
}

// Shell-style glob where `*` crosses directory separators, matching the existing hooks.
function globToRegExp(pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`, process.platform === 'win32' ? 'i' : '');
}

function invariantBlock(skills) {
  const lines = ['These skills apply to every response in this workspace. They do not lapse when the topic changes.', ''];
  for (const skill of skills) {
    lines.push(`## ${skill.name}`, '', skill.invariant, '');
    const patterns = skill.appliesTo && skill.appliesTo.length ? skill.appliesTo : ['*'];
    if (!(patterns.length === 1 && patterns[0].trim() === '*')) {
      lines.push(`Scope: ${patterns.join(', ')}`, '');
    }
  }
  lines.push('If one of these conflicts with a task instruction, the task wins and the invariant still applies to how the result is reported.');
  return lines.join('\n');
}

function relativePath(file, projectDir) {
  const normalized = file.replace(/\\/g, '/');
  const root = projectDir.replace(/\\/g, '/').replace(/\/$/, '');
  const prefix = `${root}/`;
  const sameRoot = process.platform === 'win32' ? normalized.toLowerCase().startsWith(prefix.toLowerCase()) : normalized.startsWith(prefix);
  return (sameRoot ? normalized.slice(prefix.length) : normalized).replace(/^\/+/, '');
}

const payload = parse(readStdin()) || {};
const projectDir = payload.cwd || process.cwd();
const config = loadConfig(projectDir);
if (!config) process.exit(0);
const enabled = config.skills.filter((skill) => skill.enabled !== false);

if (MODE === 'session') {
  if (!enabled.length) {
    warn('no skills enabled - nothing armed.');
    process.exit(0);
  }
  output({ hook_specific_output: { additional_context: `# Always-Apply Skills\n\n${invariantBlock(enabled)}\n` } });
  process.exit(0);
}

if (MODE === 'post-tool') {
  const file = payload.tool_input?.file_path || payload.tool_input?.notebook_path;
  if (!file) process.exit(0);
  const rel = relativePath(file, projectDir);
  const reminders = [];
  for (const skill of enabled) {
    const patterns = skill.appliesTo && skill.appliesTo.length ? skill.appliesTo : ['*'];
    if (patterns.length === 1 && patterns[0].trim() === '*') continue;
    if (patterns.some((pattern) => globToRegExp(pattern).test(rel))) {
      reminders.push(`${rel} is in scope of '${skill.name}': ${skill.invariant}`);
    }
  }
  if (!reminders.length) process.exit(0);

  try {
    const log = process.env.PLUGIN_DATA
      ? path.join(process.env.PLUGIN_DATA, 'always-on-skills.log')
      : path.join(projectDir, '.vibe', 'logs', 'always-on-skills.log');
    fs.mkdirSync(path.dirname(log), { recursive: true });
    fs.appendFileSync(log, `${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}\t${payload.tool_name || ''}\t${rel}\n`);
  } catch {
    // Logging is an audit aid; never fail the hook over it.
  }

  output({ hook_specific_output: { additional_context: reminders.join('\n') } });
  process.exit(0);
}

warn(`unknown mode '${MODE}' (expected session or post-tool).`);
process.exit(0);
