#!/usr/bin/env node
// Native Vibe pre_tool hook for secret leak prevention.
// Default mode: deny (blocks tool call with decision: "deny").
// Set SECRET_GUARD_MODE=warn to report via additional_context without blocking.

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

let payload = {};
try {
  payload = JSON.parse(fs.readFileSync(0, 'utf8'));
} catch {
  process.exit(0);
}

const toolName = String(payload.tool_name || '');
const toolInput = payload.tool_input || {};
const textsToScan = [];

if (/bash/i.test(toolName)) {
  const command = typeof toolInput.command === 'string' ? toolInput.command : '';
  if (/\bgit\s+commit\b/.test(command)) {
    const diff = spawnSync('git', ['diff', '--cached', '--no-color'], {
      cwd: payload.cwd || process.cwd(),
      encoding: 'utf8',
      timeout: 3000,
    });
    if (diff.status === 0 && diff.stdout) {
      const addedLines = diff.stdout.split(/\r?\n/).filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n');
      textsToScan.push(addedLines);
    }
  }
  textsToScan.push(command);
} else {
  collectStrings(toolInput, textsToScan);
}

const findings = scanText(textsToScan.join('\n'));
if (!findings.length) process.exit(0);

const mode = (process.env.SECRET_GUARD_MODE || 'deny').toLowerCase();
const summary = `secret-guard detected potential secret(s): ${findings.join(', ')}. Replace with environment variables or clearly marked synthetic fixtures (see handling-sensitive-test-data).`;

if (mode === 'warn') {
  process.stdout.write(JSON.stringify({ hook_specific_output: { additional_context: summary } }));
} else {
  process.stdout.write(JSON.stringify({ decision: 'deny', reason: summary }));
}
process.exit(0);
