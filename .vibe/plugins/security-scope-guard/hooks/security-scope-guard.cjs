#!/usr/bin/env node
// Native Vibe pre_tool hook enforcing the Phase 0 authorization gate.
// Allows local hosts; requires a valid non-expired entry in .qa/authorized-targets.json for external hosts.

const fs = require('fs');
const path = require('path');

const URL_RE = /\b(?:https?|wss?):\/\/([^\s/"'<>`]+)/gi;

function isAlwaysAllowedHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (['localhost', '127.0.0.1', '::1', '0.0.0.0'].includes(host)) return true;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) return true;
  return false;
}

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

function extractHosts(texts) {
  const hosts = new Set();
  for (const text of texts) {
    for (const match of text.matchAll(URL_RE)) {
      try {
        const parsed = new URL(match[0]);
        if (parsed.hostname) hosts.add(parsed.hostname.toLowerCase());
      } catch {
        // Ignore malformed URL-like fragments
      }
    }
  }
  return [...hosts];
}

function loadAuthorizedTargets(cwd) {
  const file = path.join(cwd, '.qa', 'authorized-targets.json');
  if (!fs.existsSync(file)) return { exists: false, targets: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || !Array.isArray(parsed.targets)) return { exists: true, targets: [] };
    return { exists: true, targets: parsed.targets };
  } catch {
    return { exists: true, targets: [] };
  }
}

function hostMatchesEntry(host, pattern) {
  if (typeof pattern !== 'string' || !pattern.trim()) return false;
  const p = pattern.trim().toLowerCase();
  if (p.startsWith('*.')) {
    const suffix = p.slice(1); // ".example.com"
    return host.endsWith(suffix) && host.length > suffix.length;
  }
  return host === p;
}

let payload = {};
try {
  payload = JSON.parse(fs.readFileSync(0, 'utf8'));
} catch {
  process.exit(0);
}

const texts = collectStrings(payload.tool_input || {});
const hosts = extractHosts(texts).filter((h) => !isAlwaysAllowedHost(h));
if (!hosts.length) process.exit(0);

const cwd = payload.cwd || process.cwd();
const todayIso = process.env.SECURITY_SCOPE_GUARD_TODAY || new Date().toISOString().slice(0, 10);
const { exists, targets } = loadAuthorizedTargets(cwd);

const blocked = [];
for (const host of hosts) {
  const matching = targets.filter((t) => t && hostMatchesEntry(host, t.host));
  if (!matching.length) {
    blocked.push(`${host} (not listed in .qa/authorized-targets.json)`);
    continue;
  }
  const active = matching.some((t) => typeof t.expires === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.expires) && t.expires >= todayIso);
  if (!active) {
    blocked.push(`${host} (authorization expired or missing YYYY-MM-DD expires field)`);
  }
}

if (!blocked.length) process.exit(0);

const hint = exists
  ? 'Update .qa/authorized-targets.json with a valid host and future expires date.'
  : 'Create .qa/authorized-targets.json with { "targets": [{ "host": "...", "expires": "YYYY-MM-DD" }] } before probing external targets.';

process.stdout.write(JSON.stringify({
  decision: 'deny',
  reason: `security-scope-guard blocked external target(s): ${blocked.join('; ')}. ${hint}`,
}));
process.exit(0);
