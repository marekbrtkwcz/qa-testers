#!/usr/bin/env node
// Native Vibe pre_tool hook enforcing the Phase 0 authorization gate.
// Allows local hosts; requires a valid non-expired entry in .qa/authorized-targets.json for external hosts.
//
// Two jobs:
// 1. write_file/edit on .qa/authorized-targets.json is always denied — an agent must
//    never self-authorize a target; the deny message says to ask the user, and the
//    user maintains that file themselves.
// 2. bash / process.start / browser / k6 / devtools calls: every URL with a scheme
//    in the tool payload must point at a local host or an authorized target.
//
// Known limits (documented in the plugin README): only URLs in the tool payload are
// seen — a scheme-less host (`curl prod.acme.test`) or a URL inside a file passed to a
// tool (`k6 run load.ts`) is invisible to a pre_tool hook; hard-block those at the
// network level (proxy/firewall). File contents of ordinary writes are not scanned
// for hosts on purpose: writing a doc that mentions an external URL is fine.

const fs = require('fs');
const path = require('path');

const URL_RE = /\b(?:https?|wss?):\/\/([^\s/"'<>`]+)/gi;
const WRITE_TOOL_RE = /(^|[._])(write_file|edit)$|file_system[._](write_file|edit)/i;

// The authorization file as a shell word: bare, quoted, or behind a path prefix.
const TARGETS_TAIL = String.raw`\.qa/authorized-targets\.json(?![\w.-])["']?`;
const TARGETS_WORD = String.raw`(?:"[^"\n]*${TARGETS_TAIL}|'[^'\n]*${TARGETS_TAIL}|[^\s|;&<>]*${TARGETS_TAIL})`;
// Common shell writes where that file is what gets written. Reading it is fine, also
// when the command redirects elsewhere (`cat <file> 2>/dev/null`, `cp <file> backup`).
const SHELL_WRITE_RES = [
  String.raw`>{1,2}\|?\s*${TARGETS_WORD}`, // > file, >> file, >| file, &> file
  String.raw`\btee\b[^|;&<>\n]*\s${TARGETS_WORD}`,
  String.raw`\b(?:cp|install)\b[^|;&<>\n]*\s${TARGETS_WORD}\s*(?:$|[|;&<>)\n]|\d+>)`, // destination = last argument
  String.raw`\bmv\b[^|;&<>\n]*\s${TARGETS_WORD}`, // as source or destination: both change the file
  String.raw`\bsed\b[^\n]*\s(?:-[a-zA-Z]*i|--in-place)[^\n]*\s${TARGETS_WORD}`,
].map((source) => new RegExp(source, 'i'));

function isAlwaysAllowedHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (['localhost', '127.0.0.1', '::1', '0.0.0.0'].includes(host)) return true;
  if (host.endsWith('.localhost')) return true;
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

function deny(reason) {
  process.stdout.write(JSON.stringify({ decision: 'deny', reason }));
  process.exit(0);
}

function pathsEqual(left, right) {
  return process.platform === 'win32'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

function resolvePathWithLinks(candidate) {
  const absolute = path.resolve(candidate);
  const { root } = path.parse(absolute);
  const components = (value) => value.slice(root.length).split(path.sep).filter(Boolean);
  let current = root;
  let pending = components(absolute);
  const seen = new Set();
  let links = 0;
  while (pending.length) {
    current = path.join(current, pending.shift());
    let stat;
    try {
      stat = fs.lstatSync(current);
    } catch (error) {
      if (error.code === 'ENOENT') return path.join(current, ...pending);
      return null;
    }
    if (!stat.isSymbolicLink()) continue;
    const key = process.platform === 'win32' ? current.toLowerCase() : current;
    if (seen.has(key) || ++links > 40) return null;
    seen.add(key);
    let target;
    try {
      target = fs.readlinkSync(current);
    } catch {
      return null;
    }
    const resolvedTarget = path.resolve(path.dirname(current), target);
    const targetRoot = path.parse(resolvedTarget).root;
    current = targetRoot;
    pending = [...resolvedTarget.slice(targetRoot.length).split(path.sep).filter(Boolean), ...pending];
  }
  return current;
}

function isAuthorizedTargetsPath(file, cwd) {
  if (!file) return false;
  const expected = path.resolve(cwd, '.qa', 'authorized-targets.json');
  const candidate = path.resolve(cwd, file);
  if (pathsEqual(candidate, expected)) return true;
  const resolvedCandidate = resolvePathWithLinks(candidate);
  const resolvedExpected = resolvePathWithLinks(expected);
  if (!resolvedCandidate || !resolvedExpected) return true;
  if (pathsEqual(resolvedCandidate, resolvedExpected)) return true;
  try {
    const candidateStat = fs.statSync(candidate);
    const expectedStat = fs.statSync(expected);
    return candidateStat.dev === expectedStat.dev && candidateStat.ino === expectedStat.ino;
  } catch (error) {
    return error.code !== 'ENOENT';
  }
}

let payload = {};
try {
  payload = JSON.parse(fs.readFileSync(0, 'utf8'));
} catch {
  process.exit(0);
}

const toolName = String(payload.tool_name || '');
const toolInput = payload.tool_input || {};
const cwd = payload.cwd || process.cwd();

// Job 1: the authorization file itself is user-maintained; agents may not write it.
if (WRITE_TOOL_RE.test(toolName)) {
  const file = String(toolInput.file_path || toolInput.path || '');
  if (isAuthorizedTargetsPath(file, cwd)) {
    deny('security-scope-guard: writing .qa/authorized-targets.json is not allowed — an agent must not self-authorize targets. Ask the user to add or update the entry; the user maintains this file.');
  }
  // Ordinary file writes are not host-checked (see header comment).
  process.exit(0);
}

// Job 1b: common shell writes onto the authorization file are the same self-authorization.
// Best effort, not a parser: see "Known limits" in the plugin README.
if (typeof toolInput.command === 'string' && SHELL_WRITE_RES.some((re) => re.test(toolInput.command))) {
  deny('security-scope-guard: modifying .qa/authorized-targets.json from the shell is not allowed — ask the user to maintain that file; it authorizes external targets.');
}

// Job 2: host check on command/browser/k6 tool payloads.
const texts = collectStrings(toolInput);
const hosts = extractHosts(texts).filter((h) => !isAlwaysAllowedHost(h));
if (!hosts.length) process.exit(0);

const todayIso = process.env.SECURITY_SCOPE_GUARD_TODAY || new Date().toISOString().slice(0, 10);
const { targets } = loadAuthorizedTargets(cwd);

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

deny(`security-scope-guard blocked external target(s): ${blocked.join('; ')}. Ask the user to authorize the target — the user adds a valid, non-expired entry to .qa/authorized-targets.json themselves; agents must not create or edit that file.`);
