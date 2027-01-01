#!/usr/bin/env node
// Native Vibe post_tool hook for deterministic test-slop detection.
// Never blocks: exits 0. Emits additional_context only when findings exist.

const fs = require('fs');
const path = require('path');

const TEST_PATH_PATTERNS = [
  '*.test.*',
  '*.spec.*',
  '*.test-d.*',
  '*.cy.*',
  'tests/*',
  'test/*',
  'e2e/*',
  'cypress/*',
  '*/tests/*',
  '*/test/*',
  '*/e2e/*',
  '*/cypress/*',
  '*__tests__/*',
  '*conftest.py',
  'test_*.py',
  '*/test_*.py',
  '*_test.py',
  '*_test.go',
  '*_test.rs',
  '*Test.java',
  '*Tests.java',
];

const RULES = [
  { id: 'test-only', label: 'focused test (.only)', pattern: /\b(?:test|it|describe|context)\.only\s*\(/ },
  { id: 'test-skip', label: 'skipped test (.skip / fixme)', pattern: /\b(?:test|it|describe|context)\.skip\s*\(|\btest(?:\.describe)?\.fixme\s*\(|\bx(?:it|describe)\s*\(|@pytest\.mark\.skip\b/ },
  { id: 'hard-wait', label: 'hardcoded wait (waitForTimeout)', pattern: /\bwaitForTimeout\s*\(/ },
  { id: 'lint-disable', label: 'inline lint disable', pattern: /\b(?:biome-ignore|eslint-disable(?:-next-line|-line)?)\b/ },
  { id: 'type-suppress', label: 'TypeScript error suppression', pattern: /@ts-(?:expect-error|ignore|nocheck)\b/ },
  { id: 'retries-mask', label: 'retries setting in test file', pattern: /\bretries\s*:\s*[1-9]\d*\b/ },
];

const WAIVER_DATE_RE = /\b(?:waiver|expires|expiry)\s*[:=]\s*(\d{4}-\d{2}-\d{2})\b/i;

function globToRegExp(pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`, process.platform === 'win32' ? 'i' : '');
}

const TEST_REGEXPS = TEST_PATH_PATTERNS.map(globToRegExp);

function relativePath(file, projectDir) {
  const normalized = file.replace(/\\/g, '/');
  const root = projectDir.replace(/\\/g, '/').replace(/\/$/, '');
  const prefix = `${root}/`;
  const sameRoot = process.platform === 'win32'
    ? normalized.toLowerCase().startsWith(prefix.toLowerCase())
    : normalized.startsWith(prefix);
  return (sameRoot ? normalized.slice(prefix.length) : normalized).replace(/^\/+/, '');
}

let payload = {};
try {
  payload = JSON.parse(fs.readFileSync(0, 'utf8'));
} catch {
  process.exit(0);
}

const file = payload.tool_input?.file_path || payload.tool_input?.notebook_path;
if (!file || typeof file !== 'string') process.exit(0);

const projectDir = payload.cwd || process.cwd();
const rel = relativePath(file, projectDir);
if (!TEST_REGEXPS.some((re) => re.test(rel))) process.exit(0);

const absoluteFile = path.isAbsolute(file) ? file : path.resolve(projectDir, file);
let content;
try {
  content = fs.readFileSync(absoluteFile, 'utf8');
} catch {
  process.exit(0);
}

const todayIso = (process.env.TEST_SLOP_GUARD_TODAY || new Date().toISOString().slice(0, 10));
const lines = content.split(/\r?\n/);
const findings = [];

for (let i = 0; i < lines.length; i += 1) {
  const line = lines[i];
  const waiverWindow = `${lines[i - 1] || ''}\n${line}`;
  const waiverMatch = waiverWindow.match(WAIVER_DATE_RE);
  const waiverExpiry = waiverMatch ? waiverMatch[1] : null;
  const hasActiveWaiver = waiverExpiry !== null && waiverExpiry >= todayIso;
  const hasExpiredWaiver = waiverExpiry !== null && waiverExpiry < todayIso;

  for (const rule of RULES) {
    if (!rule.pattern.test(line)) continue;
    if (hasActiveWaiver) continue;
    const status = hasExpiredWaiver ? `expired waiver (${waiverExpiry})` : 'no waiver';
    findings.push(`- ${rel}:${i + 1} [${rule.id}] ${rule.label} (${status})`);
  }
}

if (!findings.length) process.exit(0);

const context = [
  `test-slop-guard detected ${findings.length} unwaived or expired issue(s) in ${rel}:`,
  ...findings.slice(0, 15),
  findings.length > 15 ? `- … and ${findings.length - 15} more` : null,
  'Fix the root cause or document a dated waiver comment (`// waiver: YYYY-MM-DD <owner> <reason>`).',
].filter(Boolean).join('\n');

process.stdout.write(JSON.stringify({ hook_specific_output: { additional_context: context } }));
process.exit(0);
