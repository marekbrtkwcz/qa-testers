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
        assert.equal(parsed.summary.total, 3);
        assert.equal(parsed.summary.unwaived, 1);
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
}

export { checkRepoScripts };
