#!/usr/bin/env node
// Native Vibe pre_tool hook for secret leak prevention.
// Default mode: deny (blocks tool call with decision: "deny").
// Set SECRET_GUARD_MODE=warn to notify the user via system_message without blocking
// (the host ignores additional_context in pre_tool — use system_message, which
// reaches the user, not the model).
//
// Scans only the NEW content of a call: write_file content, edit new_string, the
// bash/process.start command (plus the staged diff for git commit). The old_string
// of an edit is deliberately not scanned, so removing a secret is never blocked.
//
// Fail-open by design: if node is missing the host lets the call through. Setting
// strict=true would block every write and bash call in that situation, so the
// enforcement layer for commits is gitleaks (git pre-commit hook + CI), this hook
// is the in-session early warning.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const SECRET_RULES = [
  { id: 'private-key', label: 'PEM private key block', pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/ },
  { id: 'aws-access-key', label: 'AWS access key ID', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: 'github-token', label: 'GitHub personal access token', pattern: /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { id: 'stripe-live-key', label: 'Stripe live secret key', pattern: /\bsk_live_[A-Za-z0-9]{16,}\b/ },
  { id: 'llm-api-key', label: 'LLM provider API key (OpenAI/Anthropic)', pattern: /\b(?:sk-proj-[A-Za-z0-9_-]{20,}|sk-ant-[A-Za-z0-9_-]{20,})\b/ },
  { id: 'slack-token', label: 'Slack API token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { id: 'credentialed-url', label: 'URL with embedded credentials', pattern: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp|https?):\/\/[^:\s/@"']+:[^@\s/"']+@[^\s/"']+/i },
];

const SYNTHETIC_MARKER_RE = /\bsynthetic\b/i;
const SYNTHETIC_VALUES = {
  'aws-access-key': [['AKIA', 'IOSFODNN7REALKEY'].join('')],
};
const MAX_UNTRACKED_FILES = 100;
const MAX_UNTRACKED_FILE_BYTES = 1024 * 1024;

function collectStrings(value, out = []) {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectStrings(item, out);
  }
  return out;
}

function scanText(text) {
  const hits = new Set();
  for (const line of text.split(/\r?\n/)) {
    for (const rule of SECRET_RULES) {
      let candidate = line;
      if (SYNTHETIC_MARKER_RE.test(line)) {
        for (const value of SYNTHETIC_VALUES[rule.id] || []) {
          candidate = candidate.split(value).join('[redacted-synthetic]');
        }
      }
      if (rule.pattern.test(candidate)) hits.add(`${rule.id} (${rule.label})`);
    }
  }
  return [...hits];
}

function addedLines(diff) {
  return diff.split(/\r?\n/).filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n');
}

function shellSegments(command) {
  const segments = [[]];
  let token = '';
  let quote = null;
  let escaped = false;
  let active = false;
  const pushToken = () => {
    if (!active) return;
    segments[segments.length - 1].push(token);
    token = '';
    active = false;
  };
  for (let index = 0; index < command.length; index += 1) {
    const char = command[index];
    if (escaped) {
      token += char;
      active = true;
      escaped = false;
      continue;
    }
    if (quote) {
      if (char === quote) quote = null;
      else if (char === '\\' && quote === '"') escaped = true;
      else if (char === '$' || char === '`') return null;
      else token += char;
      active = true;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      active = true;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      active = true;
      continue;
    }
    if (char === '$' || char === '`' || char === '(' || char === ')' || char === '{' || char === '}') return null;
    if (char === '\n' || char === ';' || char === '|' || char === '&') {
      pushToken();
      if ((char === '|' || char === '&') && command[index + 1] === char) index += 1;
      segments.push([]);
      continue;
    }
    if (/\s/.test(char)) {
      pushToken();
      continue;
    }
    token += char;
    active = true;
  }
  if (quote || escaped) return null;
  pushToken();
  return segments;
}

function analyzeGitCommand(command) {
  const segments = shellSegments(command);
  if (!segments) return { error: 'unsupported shell syntax' };
  const commands = [];
  for (const tokens of segments) {
    const gitIndex = tokens.indexOf('git');
    const nestedShell = tokens.findIndex((token) => /^(?:bash|sh|zsh|ksh|dash|eval)$/.test(token));
    const mentionsGit = tokens.some((token) => /\bgit\b/.test(token));
    if (nestedShell >= 0 && (gitIndex < 0 ? mentionsGit : nestedShell < gitIndex)) {
      return { error: 'unsupported nested shell command' };
    }
    if (gitIndex < 0) continue;
    const validPrefix = tokens.slice(0, gitIndex).every((token) => (
      /^[A-Za-z_][A-Za-z0-9_]*=/.test(token)
      || ['command', 'sudo', 'env'].includes(token)
      || token.startsWith('-')
    ));
    if (!validPrefix) return { error: 'unsupported command prefix' };
    const args = tokens.slice(gitIndex + 1);
    let index = 0;
    let cwdOption = null;
    while (index < args.length && args[index].startsWith('-')) {
      if (args[index] === '-C' && args[index + 1] && !args[index + 1].startsWith('-') && cwdOption === null) {
        cwdOption = args[index + 1];
        index += 2;
        continue;
      }
      const remaining = args.slice(index + 1);
      if (remaining.includes('add') || remaining.includes('commit')) {
        return { error: 'unsupported git global option' };
      }
      index = args.length;
    }
    const subcommand = args[index];
    if (subcommand === 'add' || subcommand === 'commit') {
      commands.push({ subcommand, cwdOption, args: args.slice(index + 1) });
    }
  }
  return { commands };
}

function gitOutput(args, cwd, verificationErrors) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 3000 });
  if (result.status !== 0) {
    verificationErrors.push(`git ${args[0]} failed`);
    return '';
  }
  return result.stdout;
}

function untrackedText(cwd, verificationErrors) {
  const output = gitOutput(['ls-files', '--others', '--exclude-standard'], cwd, verificationErrors);
  const files = output.split(/\r?\n/).filter(Boolean);
  if (files.length > MAX_UNTRACKED_FILES) {
    verificationErrors.push('too many untracked files to verify');
    return '';
  }
  const texts = [];
  for (const file of files) {
    const absolute = path.resolve(cwd, file);
    try {
      const stat = fs.lstatSync(absolute);
      if (!stat.isFile()) continue;
      if (stat.size > MAX_UNTRACKED_FILE_BYTES) {
        verificationErrors.push('untracked file is too large to verify');
        continue;
      }
      texts.push(fs.readFileSync(absolute, 'utf8'));
    } catch {
      verificationErrors.push('could not read an untracked file');
    }
  }
  return texts.join('\n');
}

let payload = {};
try {
  payload = JSON.parse(fs.readFileSync(0, 'utf8'));
} catch {
  process.exit(0);
}

const toolInput = payload.tool_input || {};
const textsToScan = [];
const verificationErrors = [];

if (typeof toolInput.command === 'string') {
  // bash and process.start: scan the command itself.
  const command = toolInput.command;
  textsToScan.push(command);
  const analysis = analyzeGitCommand(command);
  if (analysis.error && /\bgit\b/.test(command)) verificationErrors.push(analysis.error);
  const commands = analysis.commands || [];
  const commitCommands = commands.filter((entry) => entry.subcommand === 'commit');
  const addCommands = commands.filter((entry) => entry.subcommand === 'add');
  // git commit (including `git -C <dir> commit`): scan what would be committed.
  // `git diff --cached` covers the staged case; with -a/--all nothing is staged
  // yet at pre_tool time, so also scan the worktree diff against HEAD.
  if (commitCommands.length) {
    const baseCwd = payload.cwd || process.cwd();
    const directories = [...new Set([...commitCommands, ...addCommands].map((entry) => (
      path.resolve(baseCwd, entry.cwdOption || '.')
    )))];
    if (directories.length > 1) verificationErrors.push('multiple git directories in one command');
    const cwd = directories[0] || baseCwd;
    const staged = gitOutput(['diff', '--cached', '--no-color'], cwd, verificationErrors);
    if (staged) textsToScan.push(addedLines(staged));
    const all = commitCommands.some((entry) => entry.args.some((arg) => (
      arg === '--all' || /^-[A-Za-z]*a[A-Za-z]*$/.test(arg)
    )));
    if (all) { // -a, -am, --all: stages at commit time
      const worktree = gitOutput(['diff', 'HEAD', '--no-color'], cwd, verificationErrors);
      if (worktree) textsToScan.push(addedLines(worktree));
    }
    if (addCommands.length) { // `git add … && git commit` in one call: nothing is staged yet at pre_tool
      const unstaged = gitOutput(['diff', '--no-color'], cwd, verificationErrors);
      if (unstaged) textsToScan.push(addedLines(unstaged));
      const untracked = untrackedText(cwd, verificationErrors);
      if (untracked) textsToScan.push(untracked);
    }
  }
} else if (typeof toolInput.content === 'string') {
  // write_file: scan the new file content.
  textsToScan.push(toolInput.content);
} else if (typeof toolInput.new_string === 'string') {
  // edit: scan only the replacement text — removing a secret must not be blocked.
  textsToScan.push(toolInput.new_string);
} else {
  collectStrings(toolInput, textsToScan);
}

const findings = scanText(textsToScan.join('\n'));
if (!findings.length && !verificationErrors.length) process.exit(0);

const mode = (process.env.SECRET_GUARD_MODE || 'deny').toLowerCase();
const summary = verificationErrors.length
  ? `secret-guard could not verify the git command (${verificationErrors.join(', ')}). Run git add and git commit separately and retry.`
  : `secret-guard detected potential secret(s): ${findings.join(', ')}. Replace with environment variables or clearly marked synthetic fixtures (see handling-sensitive-test-data).`;

if (mode === 'warn') {
  // pre_tool: additional_context is ignored by the host; system_message reaches the user.
  process.stdout.write(JSON.stringify({ system_message: summary }));
} else {
  process.stdout.write(JSON.stringify({ decision: 'deny', reason: summary }));
}
process.exit(0);
