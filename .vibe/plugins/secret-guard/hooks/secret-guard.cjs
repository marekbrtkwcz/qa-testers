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

const SYNTHETIC_MARKER_RE = /\b(?:synthetic|example|dummy|placeholder|redacted|changeme|fake|mock|localhost|127\.0\.0\.1|your[_-]?)/i;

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
    if (SYNTHETIC_MARKER_RE.test(line)) continue;
    for (const rule of SECRET_RULES) {
      if (rule.pattern.test(line)) hits.add(`${rule.id} (${rule.label})`);
    }
  }
  return [...hits];
}

function addedLines(diff) {
  return diff.split(/\r?\n/).filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n');
}

let payload = {};
try {
  payload = JSON.parse(fs.readFileSync(0, 'utf8'));
} catch {
  process.exit(0);
}

const toolName = String(payload.tool_name || '');
const toolInput = payload.tool_input || {};
const textsToScan = [];

if (typeof toolInput.command === 'string') {
  // bash and process.start: scan the command itself.
  const command = toolInput.command;
  textsToScan.push(command);
  // git commit (including `git -C <dir> commit`): scan what would be committed.
  // `git diff --cached` covers the staged case; with -a/--all nothing is staged
  // yet at pre_tool time, so also scan the worktree diff against HEAD.
  if (/\bgit\s+(?:-C\s+\S+\s+)?commit\b/.test(command)) {
    const cwd = payload.cwd || process.cwd();
    const staged = spawnSync('git', ['diff', '--cached', '--no-color'], { cwd, encoding: 'utf8', timeout: 3000 });
    if (staged.status === 0 && staged.stdout) textsToScan.push(addedLines(staged.stdout));
    if (/(\s-[a-zA-Z]*a[a-zA-Z]*|\s--all)(\s|$)/.test(command)) { // -a, -am, --all: stages at commit time
      const worktree = spawnSync('git', ['diff', 'HEAD', '--no-color'], { cwd, encoding: 'utf8', timeout: 3000 });
      if (worktree.status === 0 && worktree.stdout) textsToScan.push(addedLines(worktree.stdout));
    }
    if (/\bgit\s+add\b/.test(command)) { // `git add … && git commit` in one call: nothing is staged yet at pre_tool
      const unstaged = spawnSync('git', ['diff', '--no-color'], { cwd, encoding: 'utf8', timeout: 3000 });
      if (unstaged.status === 0 && unstaged.stdout) textsToScan.push(addedLines(unstaged.stdout));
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
if (!findings.length) process.exit(0);

const mode = (process.env.SECRET_GUARD_MODE || 'deny').toLowerCase();
const summary = `secret-guard detected potential secret(s): ${findings.join(', ')}. Replace with environment variables or clearly marked synthetic fixtures (see handling-sensitive-test-data).`;

if (mode === 'warn') {
  // pre_tool: additional_context is ignored by the host; system_message reaches the user.
  process.stdout.write(JSON.stringify({ system_message: summary }));
} else {
  process.stdout.write(JSON.stringify({ decision: 'deny', reason: summary }));
}
process.exit(0);
