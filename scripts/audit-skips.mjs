#!/usr/bin/env node
/**
 * Deterministic silent-skip & quality-debt scanner.
 * Supports the `audit-quality-debt` and `governing-quality-waivers` skills.
 *
 * Scans code and CI files for skipped tests, lint/type suppressions, coverage
 * ignores, CI error bypasses, hardcoded waits, and waiver expiry comments.
 *
 * Usage:
 *   node scripts/audit-skips.mjs [targetDir] [options]
 *
 * Options:
 *   --format markdown|json   Output format (default: markdown)
 *   --fail-on-expired        Exit 1 if any dated waiver is expired
 *   --fail-on-unwaived       Exit 1 if any finding has no active waiver
 *   --include-docs           Also scan Markdown files (excluded by default)
 *   -h, --help               Show this help
 */

import fs from 'node:fs';
import path from 'node:path';

const rawArgs = process.argv.slice(2);
if (rawArgs.includes('--help') || rawArgs.includes('-h')) {
  console.log(`Usage: node scripts/audit-skips.mjs [targetDir] [options]

Options:
  --format markdown|json   Output format (default: markdown)
  --fail-on-expired        Exit 1 if any dated waiver is expired
  --fail-on-unwaived       Exit 1 if any finding has no active waiver
  --include-docs           Also scan Markdown files (excluded by default)
  -h, --help               Show this help
`);
  process.exit(0);
}

let targetDir = '.';
let format = 'markdown';
let failOnExpired = false;
let failOnUnwaived = false;
let includeDocs = false;

for (let i = 0; i < rawArgs.length; i += 1) {
  const arg = rawArgs[i];
  if (arg === '--format') {
    format = rawArgs[i + 1] || 'markdown';
    i += 1;
  } else if (arg === '--fail-on-expired') {
    failOnExpired = true;
  } else if (arg === '--fail-on-unwaived') {
    failOnUnwaived = true;
  } else if (arg === '--include-docs') {
    includeDocs = true;
  } else if (!arg.startsWith('-')) {
    targetDir = arg;
  }
}

const resolvedRoot = path.resolve(targetDir);
const IGNORED_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', '__pycache__', '.next', '.nuxt', '.qa']);
const CODE_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.py', '.java', '.kt', '.go', '.rs', '.cs', '.rb']);
const CI_EXTENSIONS = new Set(['.yml', '.yaml']);

const RULES = [
  { id: 'test-only', category: 'test-skip', pattern: /\b(?:test|it|describe|context)\.only\s*\(/, scope: 'code' },
  { id: 'test-skip', category: 'test-skip', pattern: /\b(?:test|it|describe|context)\.skip\s*\(|\btest(?:\.describe)?\.fixme\s*\(|\bx(?:it|describe)\s*\(|@pytest\.mark\.skip\b|@Disabled\b/, scope: 'code' },
  { id: 'lint-disable', category: 'lint-disable', pattern: /\b(?:biome-ignore|eslint-disable(?:-next-line|-line)?)\b/, scope: 'code' },
  { id: 'type-suppress', category: 'type-suppress', pattern: /@ts-(?:expect-error|ignore|nocheck)\b/, scope: 'code' },
  { id: 'coverage-ignore', category: 'coverage-ignore', pattern: /\b(?:istanbul|v8|c8)\s+ignore\b/, scope: 'code' },
  { id: 'hard-wait', category: 'leniency', pattern: /\bwaitForTimeout\s*\(/, scope: 'code' },
  { id: 'ci-continue-on-error', category: 'ci-bypass', pattern: /^\s*(?:continue-on-error|allow_failure)\s*:\s*true\b/, scope: 'ci' },
];

const WAIVER_DATE_RE = /\b(?:waiver|expires|expiry)\s*[:=]\s*(\d{4}-\d{2}-\d{2})\b/i;

function walk(dir, output = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), output);
    } else if (entry.isFile()) {
      output.push(path.join(dir, entry.name));
    }
  }
  return output.sort();
}

function classifyWaiver(lines, lineIndex, todayIso) {
  const windowText = `${lines[lineIndex - 1] || ''}\n${lines[lineIndex] || ''}`;
  const match = windowText.match(WAIVER_DATE_RE);
  if (!match) return { waiverStatus: 'unwaived', expiry: null };
  const expiry = match[1];
  return {
    waiverStatus: expiry < todayIso ? 'waived-expired' : 'waived-active',
    expiry,
  };
}

function shouldSkipSelf(relPath) {
  const normalized = relPath.split(path.sep).join('/');
  return normalized === 'scripts/audit-skips.mjs'
    || normalized === 'scripts/validate.mjs'
    || normalized.endsWith('/hooks/test-slop-guard.cjs');
}

function scan() {
  const todayIso = new Date().toISOString().slice(0, 10);
  const findings = [];
  let filesScanned = 0;

  for (const file of walk(resolvedRoot)) {
    const relPath = path.relative(resolvedRoot, file).split(path.sep).join('/');
    if (shouldSkipSelf(relPath)) continue;
    const ext = path.extname(file).toLowerCase();
    const isCode = CODE_EXTENSIONS.has(ext) || (includeDocs && ext === '.md');
    const isCi = CI_EXTENSIONS.has(ext);
    if (!isCode && !isCi) continue;

    filesScanned += 1;
    let lines;
    try {
      lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    } catch {
      continue;
    }

    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      for (const rule of RULES) {
        if (rule.scope === 'code' && !isCode) continue;
        if (rule.scope === 'ci' && !isCi) continue;
        if (!rule.pattern.test(line)) continue;
        const { waiverStatus, expiry } = classifyWaiver(lines, index, todayIso);
        findings.push({
          file: relPath,
          line: index + 1,
          rule: rule.id,
          category: rule.category,
          waiverStatus,
          expiry,
          snippet: line.trim().slice(0, 120),
        });
      }
    }
  }

  const summary = {
    root: resolvedRoot,
    scannedAt: todayIso,
    filesScanned,
    total: findings.length,
    unwaived: findings.filter((f) => f.waiverStatus === 'unwaived').length,
    waivedActive: findings.filter((f) => f.waiverStatus === 'waived-active').length,
    waivedExpired: findings.filter((f) => f.waiverStatus === 'waived-expired').length,
  };

  if (format === 'json') {
    console.log(JSON.stringify({ summary, findings }, null, 2));
  } else {
    console.log(`# Silent-Skip & Quality-Debt Audit`);
    console.log('');
    console.log(`Scanned **${summary.filesScanned}** files under \`${resolvedRoot}\` on ${summary.scannedAt}.`);
    console.log(`Findings: **${summary.total}** total — **${summary.unwaived}** unwaived, **${summary.waivedActive}** active waivers, **${summary.waivedExpired}** expired waivers.`);
    if (findings.length > 0) {
      console.log('');
      console.log('| Location | Rule | Waiver | Snippet |');
      console.log('| --- | --- | --- | --- |');
      for (const f of findings) {
        const waiverCell = f.expiry ? `${f.waiverStatus} (${f.expiry})` : f.waiverStatus;
        const safeSnippet = f.snippet.replace(/\|/g, '\\|');
        console.log(`| \`${f.file}:${f.line}\` | ${f.rule} | ${waiverCell} | \`${safeSnippet}\` |`);
      }
    }
  }

  if (failOnExpired && summary.waivedExpired > 0) process.exit(1);
  if (failOnUnwaived && summary.unwaived > 0) process.exit(1);
}

scan();
