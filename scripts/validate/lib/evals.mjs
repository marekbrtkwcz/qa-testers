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
  fail, read, walk, parseJson, frontmatter, stripFrontmatter, firstSentence, scriptStem, parseTomlStringArray,
} from './util.mjs';

function checkEvals(skillsByName) {
  // Eval assets live outside .vibe/plugins, so the plugin checks above never see them.
  // Case files: one JSON object per line (evals/README.md convention), unique non-empty id,
  // and every skill reference must resolve — otherwise the case silently tests nothing.
  const evalsDir = path.join(root, 'evals');
  if (!fs.existsSync(evalsDir)) return;
  const seenIds = new Map();
  for (const file of walk(evalsDir, (f) => f.endsWith('.cases.jsonl'))) {
    read(file).split(/\r?\n/).forEach((line, index) => {
      if (!line.trim()) return;
      const where = `${path.relative(root, file)}:${index + 1}`;
      let testCase;
      try {
        testCase = JSON.parse(line);
      } catch (error) {
        fail(`${where}: invalid JSON: ${error.message}`);
        return;
      }
      if (!testCase || typeof testCase !== 'object' || Array.isArray(testCase)) {
        fail(`${where}: expected a JSON object`);
        return;
      }
      counts.evalCases += 1;
      const id = typeof testCase.id === 'string' ? testCase.id.trim() : '';
      if (!id) fail(`${where}: missing or empty "id"`);
      else if (seenIds.has(id)) fail(`${where}: duplicate case id "${id}" (first defined at ${seenIds.get(id)})`);
      else seenIds.set(id, where);
      const references = [];
      for (const field of ['asset', 'expect_active']) {
        const value = testCase[field];
        if (typeof value === 'string') references.push([field, value]);
        else if (Array.isArray(value)) value.forEach((v) => references.push([field, v]));
      }
      if (testCase.expect_inactive !== undefined) {
        if (!Array.isArray(testCase.expect_inactive)) {
          fail(`${where}: "expect_inactive" must be an array`);
        } else {
          for (const value of testCase.expect_inactive) references.push(['expect_inactive', value]);
        }
      }
      for (const [field, name] of references) {
        if (typeof name === 'string' && name.trim() && !skillsByName.has(name.trim())) {
          fail(`${where}: ${field} references unknown skill "${name}"`);
        }
      }
    });
  }
  // Python eval tools: parse-only syntax check (ast.parse writes no bytecode), skipped when
  // python3 is not on PATH — the same optional-tool pattern as the k6 checks above; CI runners have python3.
  const pythonFiles = walk(evalsDir, (f) => f.endsWith('.py') && !f.includes(`${path.sep}__pycache__${path.sep}`));
  if (!pythonFiles.length) return;
  const probe = spawnSync('python3', ['--version'], { encoding: 'utf8', timeout: 10000 });
  if (probe.error && probe.error.code === 'ENOENT') {
    console.log('python3 is not installed (not found on PATH); skipping evals Python syntax check');
    return;
  }
  for (const file of pythonFiles) {
    const result = spawnSync('python3', ['-c', 'import ast, sys; ast.parse(open(sys.argv[1], encoding="utf-8").read())', file], { encoding: 'utf8', timeout: 30000 });
    counts.evalPyFiles += 1;
    if (result.error) fail(`${path.relative(root, file)}: failed to run python3: ${result.error.message}`);
    else if (result.status !== 0) {
      const lastLine = (result.stderr || '').trim().split('\n').filter(Boolean).pop() || 'unknown error';
      fail(`${path.relative(root, file)}: Python syntax error: ${lastLine}`);
    }
  }
  const testFiles = pythonFiles.filter((file) => path.basename(file).startsWith('test_'));
  if (testFiles.length) {
    const result = spawnSync('python3', ['-m', 'unittest', 'discover', '-s', evalsDir, '-p', 'test_*.py'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 60000,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    });
    counts.scriptChecks += 1;
    if (result.error || result.status !== 0) {
      fail(`eval Python unit tests failed: ${result.error?.message || `${result.stdout || ''}\n${result.stderr || ''}`}`);
    }
  }
}

export { checkEvals };
