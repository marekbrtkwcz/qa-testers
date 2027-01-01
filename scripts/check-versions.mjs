#!/usr/bin/env node
/**
 * Checks pinned versions in .vibe/config.toml, CI and tests/<dir>/package.json
 * (plus tracked packages in docs/latest-versions.md) against upstream registries.
 *
 * Zero external dependencies — uses Node 26 built-in fetch.
 *
 * Usage:
 *   node scripts/check-versions.mjs                  # check all tracked packages + project pins
 *   node scripts/check-versions.mjs --pinned-only    # check only the 4 project pins
 *   node scripts/check-versions.mjs --json           # machine-readable JSON output
 *   node scripts/check-versions.mjs --fail-on-outdated  # exit 1 if any checked item is outdated
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));

if (args.has('--help') || args.has('-h')) {
  console.log(`Usage: node scripts/check-versions.mjs [options]

Options:
  --pinned-only       Check only the 4 versions pinned in .vibe/config.toml and CI
  --json              Emit JSON report to stdout
  --fail-on-outdated  Exit with code 1 when any checked version is behind upstream
  -h, --help          Show this help
`);
  process.exit(0);
}

const pinnedOnly = args.has('--pinned-only');
const jsonOutput = args.has('--json');
const failOnOutdated = args.has('--fail-on-outdated');

function read(relPath) {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

function getProjectPins() {
  const config = read('.vibe/config.toml');
  const workflow = read('.github/workflows/validate.yml');

  const playwrightMcp = config.match(/@playwright\/mcp@([0-9]+\.[0-9]+\.[0-9]+)/)?.[1] || '';
  const chromeDevtoolsMcp = config.match(/chrome-devtools-mcp@([0-9]+\.[0-9]+\.[0-9]+)/)?.[1] || '';
  const nodeVersion = workflow.match(/node-version:\s*'([^']+)'/)?.[1] || '';
  const k6Version = workflow.match(/k6-v([0-9]+\.[0-9]+\.[0-9]+)-linux-amd64\.deb/)?.[1] || '';

  return [
    { name: '@playwright/mcp', current: playwrightMcp, source: 'npm', pkg: '@playwright/mcp', pinned: true },
    { name: 'chrome-devtools-mcp', current: chromeDevtoolsMcp, source: 'npm', pkg: 'chrome-devtools-mcp', pinned: true },
    { name: 'Node.js (CI)', current: nodeVersion, source: 'node-lts', pkg: 'node', pinned: true },
    { name: 'k6 (CI)', current: k6Version, source: 'github-release', pkg: 'grafana/k6', pinned: true },
  ];
}

function getActualPins() {
  const pins = new Map();
  const origins = new Map();
  for (const directory of ['perf', 'a11y', 'api']) {
    const manifestPath = `tests/${directory}/package.json`;
    const manifest = JSON.parse(read(manifestPath));
    for (const [pkg, version] of Object.entries(manifest.devDependencies || {})) {
      if (pins.has(pkg) && pins.get(pkg) !== version) {
        throw new Error(`conflicting ${pkg} versions: ${origins.get(pkg)}=${pins.get(pkg)} and ${manifestPath}=${version}`);
      }
      pins.set(pkg, version);
      origins.set(pkg, manifestPath);
    }
  }
  const workflow = read('.github/workflows/validate.yml');
  const gitleaks = workflow.match(/gitleaks_(\d+\.\d+\.\d+)_linux_x64\.tar\.gz/)?.[1];
  if (gitleaks) pins.set('gitleaks/gitleaks', gitleaks);
  return pins;
}

const EXTRA_TRACKED = [
  { name: 'TypeScript', docKey: 'TypeScript', source: 'npm', pkg: 'typescript' },
  { name: 'Biome', docKey: 'Biome', source: 'npm', pkg: '@biomejs/biome' },
  { name: 'Playwright', docKey: 'Playwright', source: 'npm', pkg: '@playwright/test' },
  { name: 'Vitest', docKey: 'Vitest', source: 'npm', pkg: 'vitest' },
  { name: 'Zod', docKey: 'zod', source: 'npm', pkg: 'zod' },
  { name: '@types/k6', docKey: '@types/k6', source: 'npm', pkg: '@types/k6' },
  { name: '@types/node', docKey: '@types/node', source: 'npm', pkg: '@types/node' },
  { name: '@axe-core/playwright', docKey: '@axe-core/playwright', source: 'npm', pkg: '@axe-core/playwright' },
  { name: 'oasdiff', docKey: 'oasdiff', source: 'github-release', pkg: 'oasdiff/oasdiff' },
  { name: 'osv-scanner', docKey: 'osv-scanner', source: 'github-release', pkg: 'google/osv-scanner' },
  { name: 'gitleaks', docKey: 'gitleaks', source: 'github-release', pkg: 'gitleaks/gitleaks' },
];

function parseDocsVersions() {
  const docPath = path.join(root, 'docs', 'latest-versions.md');
  if (!fs.existsSync(docPath)) return new Map();
  const map = new Map();
  for (const line of fs.readFileSync(docPath, 'utf8').split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
    if (cells.length < 2 || /^-+$/.test(cells[0])) continue;
    const tool = cells[0].replace(/\*\*/g, '');
    const ver = cells[1].replace(/\*\*/g, '').replace(/^v/, '');
    if (/^\d+\.\d+\.\d+/.test(ver)) map.set(tool, ver);
  }
  return map;
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'qa-testers-check-versions/1.0' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.json();
}

async function fetchLatest(item) {
  if (item.source === 'npm') {
    const data = await fetchJson(`https://registry.npmjs.org/${encodeURIComponent(item.pkg)}/latest`);
    return data.version || null;
  }
  if (item.source === 'github-release') {
    const data = await fetchJson(`https://api.github.com/repos/${item.pkg}/releases/latest`);
    return (data.tag_name || '').replace(/^v/, '') || null;
  }
  if (item.source === 'node-lts') {
    const releases = await fetchJson('https://nodejs.org/dist/index.json');
    const lts = releases.find((entry) => entry.lts);
    return lts ? lts.version.replace(/^v/, '') : null;
  }
  return null;
}

async function main() {
  const items = getProjectPins();
  if (!pinnedOnly) {
    const docVersions = parseDocsVersions();
    const actualPins = getActualPins();
    for (const extra of EXTRA_TRACKED) {
      const matchedKey = [...docVersions.keys()].find((k) => k.toLowerCase().startsWith(extra.docKey.toLowerCase()));
      items.push({
        name: extra.name,
        current: actualPins.get(extra.pkg) || (matchedKey ? docVersions.get(matchedKey) : '(not in doc)'),
        source: extra.source,
        pkg: extra.pkg,
        pinned: actualPins.has(extra.pkg),
      });
    }
  }

  const results = await Promise.all(
    items.map(async (item) => {
      try {
        const latest = await fetchLatest(item);
        const status = !latest
          ? 'unknown'
          : item.current === latest
            ? 'up-to-date'
            : item.current === '(not in doc)'
              ? 'untracked'
              : 'outdated';
        return { ...item, latest, status, error: null };
      } catch (error) {
        return { ...item, latest: null, status: 'error', error: error.message };
      }
    }),
  );

  if (jsonOutput) {
    console.log(JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 2));
  } else {
    console.log('| Tool | Current | Latest | Status |');
    console.log('| --- | --- | --- | --- |');
    for (const r of results) {
      const icon = r.status === 'up-to-date'
        ? '✅ up-to-date'
        : r.status === 'outdated'
          ? '⚠️ outdated'
          : r.status === 'untracked'
            ? 'ℹ️ untracked'
            : `❌ ${r.error}`;
      console.log(`| ${r.name} | ${r.current || '(missing)'} | ${r.latest || '—'} | ${icon} |`);
    }
  }

  const outdated = results.filter((r) => r.status === 'outdated');
  const errored = results.filter((r) => r.status === 'error');
  if (errored.length && !jsonOutput) {
    console.error(`\n${errored.length} lookup(s) failed (network offline or rate-limited).`);
  }
  if (failOnOutdated && outdated.length > 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(`check-versions failed: ${error.message}`);
  process.exit(1);
});
