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
  fail, read, walk, parseJson, frontmatter, stripFrontmatter, firstSentence, scriptStem, parseTomlStringArray, withTempDir,
} from './util.mjs';

function checkRepoScripts() {
  const scriptsDir = path.join(root, 'scripts');
  const scriptFiles = walk(scriptsDir, (f) => f.endsWith('.mjs'));
  for (const file of scriptFiles) {
    const syntax = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8', timeout: 10000 });
    counts.scriptChecks += 1;
    if (syntax.status !== 0) {
      fail(`${path.relative(root, file)}: syntax check failed: ${(syntax.stderr || '').trim()}`);
    }
  }

  for (const name of ['check-versions.mjs', 'audit-skips.mjs']) {
    const scriptPath = path.join(scriptsDir, name);
    if (!fs.existsSync(scriptPath)) {
      fail(`missing expected repo script: scripts/${name}`);
      continue;
    }
    const help = spawnSync(process.execPath, [scriptPath, '--help'], { encoding: 'utf8', timeout: 10000 });
    counts.scriptChecks += 1;
    if (help.status !== 0 || !(help.stdout || '').includes('Usage:')) {
      fail(`scripts/${name} --help smoke test failed (status ${help.status})`);
    }
  }

  const auditScript = path.join(scriptsDir, 'audit-skips.mjs');
  if (fs.existsSync(auditScript)) {
    withTempDir((dir) => {
      fs.writeFileSync(path.join(dir, 'sample.spec.ts'), [
        '// waiver: 2027-06-01 @qa active',
        'test.skip("a", () => {});',
        '// waiver: 2024-01-01 @qa expired',
        'test.skip("b", () => {});',
        'test.describe.fixme("known defect", () => {});',
        'page.waitForTimeout(100);',
      ].join('\n'));
      const jsonRun = spawnSync(process.execPath, [auditScript, dir, '--format', 'json'], { encoding: 'utf8', timeout: 10000 });
      counts.scriptChecks += 1;
      if (jsonRun.status !== 0) {
        fail(`scripts/audit-skips.mjs JSON smoke test exited ${jsonRun.status}`);
        return;
      }
      try {
        const parsed = JSON.parse(jsonRun.stdout);
        assert.equal(parsed.summary.total, 4);
        assert.equal(parsed.summary.unwaived, 2);
        assert.equal(parsed.summary.waivedActive, 1);
        assert.equal(parsed.summary.waivedExpired, 1);
      } catch (error) {
        fail(`scripts/audit-skips.mjs JSON smoke test assertion failed: ${error.message}`);
      }
      const failRun = spawnSync(process.execPath, [auditScript, dir, '--fail-on-expired'], { encoding: 'utf8', timeout: 10000 });
      counts.scriptChecks += 1;
      if (failRun.status !== 1) {
        fail(`scripts/audit-skips.mjs --fail-on-expired expected exit 1, got ${failRun.status}`);
      }
    });
  }

  checkVersionPinConflicts();
  checkGitleaksConfig();
}

function checkVersionPinConflicts() {
  withTempDir((dir) => {
    const copy = (relativeFile) => {
      const target = path.join(dir, relativeFile);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(root, relativeFile), target);
    };
    for (const relativeFile of [
      'scripts/check-versions.mjs',
      '.vibe/config.toml',
      '.github/workflows/validate.yml',
      'docs/latest-versions.md',
      'tests/perf/package.json',
      'tests/a11y/package.json',
      'tests/api/package.json',
    ]) copy(relativeFile);
    const manifestPath = path.join(dir, 'tests/a11y/package.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.devDependencies.typescript = '0.0.0';
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const result = spawnSync(process.execPath, [path.join(dir, 'scripts/check-versions.mjs'), '--json'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 10000,
    });
    counts.scriptChecks += 1;
    if (result.status !== 1 || !(result.stderr || '').includes('conflicting typescript versions')) {
      fail(`check-versions conflict smoke test expected exit 1 with a conflict, got ${result.status}: ${result.stderr || result.stdout}`);
    }
  });
}

function checkGitleaksConfig() {
  const probe = spawnSync('gitleaks', ['version'], { encoding: 'utf8', timeout: 10000 });
  if (probe.error?.code === 'ENOENT') {
    console.log('gitleaks is not installed (not found on PATH); skipping config smoke tests');
    return;
  }
  if (probe.error || probe.status !== 0) {
    fail(`gitleaks version: failed to run: ${probe.error?.message || probe.stderr}`);
    return;
  }

  const config = read(path.join(root, '.gitleaks.toml'));
  const syntheticKey = ['AKIA', 'IOSFODNN7REALKEY'].join('');
  const runCase = (relativeFile) => withTempDir((dir) => {
    const git = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    git(['init', '-q']);
    const file = path.join(dir, relativeFile);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `const key = "${syntheticKey}";\n`);
    fs.writeFileSync(path.join(dir, '.gitleaks.toml'), config);
    git(['add', '.']);
    return spawnSync('gitleaks', ['git', '--staged', '--no-banner', '--redact', '--no-color', '--verbose'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 30000,
    });
  });

  const fixture = runCase('scripts/validate/lib/hooks.mjs');
  counts.scriptChecks += 1;
  if (fixture.status !== 0) {
    fail(`gitleaks allowlisted fixture expected exit 0, got ${fixture.status}: ${fixture.stderr || fixture.stdout}`);
  }

  const historical = runCase('scripts/validate.mjs');
  counts.scriptChecks += 1;
  if (historical.status !== 0) {
    fail(`gitleaks historical fixture expected exit 0, got ${historical.status}: ${historical.stderr || historical.stdout}`);
  }

  const outside = runCase('other/leak.ts');
  counts.scriptChecks += 1;
  const outsideOutput = `${outside.stdout || ''}\n${outside.stderr || ''}`;
  if (outside.status !== 1 || !outsideOutput.includes('other/leak.ts')) {
    fail(`gitleaks non-allowlisted fixture expected exit 1 with other/leak.ts, got ${outside.status}: ${outsideOutput}`);
  }
}

export { checkRepoScripts };
