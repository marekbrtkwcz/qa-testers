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

function parseHookRegistration(file, pluginDirectory, name, block) {
  const type = block.match(/^type\s*=\s*"([^"]+)"/m)?.[1];
  if (!['session_start', 'pre_tool', 'post_tool'].includes(type)) {
    fail(`${file}: ${name}: unsupported or missing hook type`);
    return null;
  }

  const timeoutText = block.match(/^timeout\s*=\s*(\d+(?:\.\d+)?)\s*$/m)?.[1];
  const timeout = Number(timeoutText);
  if (!timeoutText || !Number.isFinite(timeout) || timeout <= 0) {
    fail(`${file}: ${name}: timeout must be a positive number`);
    return null;
  }

  const command = block.match(/^command\s*=\s*'([^']+)'/m)?.[1];
  const commandMatch = command?.match(/^node "\$\{PLUGIN_ROOT\}\/([^"]+)"((?:\s+[\w-]+)*)$/);
  if (!commandMatch) {
    fail(`${file}: ${name}: expected node command with a \${PLUGIN_ROOT} script and simple arguments`);
    return null;
  }

  const scriptPath = path.resolve(pluginDirectory, commandMatch[1]);
  const relativeScript = path.relative(pluginDirectory, scriptPath);
  if (relativeScript === '..' || relativeScript.startsWith(`..${path.sep}`) || path.isAbsolute(relativeScript)) {
    fail(`${file}: ${name}: hook script escapes the plugin directory`);
    return null;
  }
  if (!fs.existsSync(scriptPath) || !fs.statSync(scriptPath).isFile()) {
    fail(`${file}: ${name}: hook script does not exist: ${scriptPath}`);
    return null;
  }

  const args = commandMatch[2].trim() ? commandMatch[2].trim().split(/\s+/) : [];
  // Optional match filter over tool names. Only the re:<pattern> form is supported;
  // it must compile, otherwise the hook would silently never run (or always run).
  const matchText = block.match(/^match\s*=\s*'([^']+)'/m)?.[1] ?? '';
  let match = null;
  if (matchText) {
    const reMatch = matchText.match(/^re:([\s\S]*)$/);
    if (!reMatch) {
      fail(`${file}: ${name}: match must use the re: prefix (got ${JSON.stringify(matchText)})`);
    } else {
      try {
        // Mirror the host matcher (vibe/app_server/_hook_matcher.py): re: patterns are
        // compiled with re.IGNORECASE and applied as fullmatch — ^(?:…)$ case-insensitive.
        // An unanchored pattern silently matches nothing the host sends (e.g. `mcp_` never
        // fullmatches `mcp_qa_playwright.browser_navigate`).
        match = new RegExp(`^(?:${reMatch[1]})$`, 'i');
      } catch (error) {
        fail(`${file}: ${name}: match regex does not compile: ${error.message}`);
      }
    }
  }
  return { type, timeout, scriptPath, args, match, matchText };
}

// Mirrors the host matcher (vibe/app_server/_hook_matcher.py, match_predicate/selects_tool):
// the hook selects a tool when the anchored case-insensitive regex fullmatches ANY candidate
// name — the qualified name, its leaf after the last dot, the dot→underscore form, and the
// builtin model aliases (bash → file_system.bash, process_start → process.start, …).
const HOST_BUILTIN_ALIASES = {
  'file_system.read_file': 'read_file',
  'file_system.write_file': 'write_file',
  'file_system.edit': 'edit',
  'file_system.bash': 'bash',
  'process.start': 'process_start',
  'process.output': 'process_output',
  'process.write': 'process_write',
  'process.list': 'process_list',
  'process.stop': 'process_stop',
};

function hostCandidateNames(qualifiedName) {
  const leaf = qualifiedName.split('.').pop();
  const names = new Set([qualifiedName, leaf, qualifiedName.replace(/\./g, '_')]);
  const alias = HOST_BUILTIN_ALIASES[qualifiedName];
  if (alias) names.add(alias);
  return [...names];
}

function hostSelectsTool(matchRe, qualifiedName) {
  return hostCandidateNames(qualifiedName).some((candidate) => matchRe.test(candidate));
}

// Host tool names carry their connector group as a prefix (mcp_qa_playwright.browser_navigate,
// process.start, file_system.write_file, …). A guard whose match regex misses one of these
// silently never runs for it — that is exactly how `mcp_`/`browser_` (unanchored fragments)
// let every MCP browser/k6 call bypass the scope guard. Assert the coverage explicitly
// against real host tool names, evaluated with the host's own matcher semantics.
const HOOK_MATCH_COVERAGE = {
  'secret-guard:secret-guard': ['write_file', 'edit', 'file_system.write_file', 'file_system.edit', 'bash', 'file_system.bash', 'process.start'],
  'security-scope-guard:security-scope-guard': ['write_file', 'edit', 'file_system.write_file', 'file_system.edit', 'bash', 'file_system.bash', 'process.start', 'mcp_qa_playwright.browser_navigate', 'mcp_playwright.browser_evaluate', 'mcp_qa_chrome_devtools.evaluate_script', 'mcp_qa_chrome_devtools.navigate_page', 'mcp_qa_k6.run_script'],
  'test-slop-guard:test-slop-guard': ['write_file', 'edit', 'file_system.write_file', 'file_system.edit'],
  'always-on-skills:always-on-skills-post-tool': ['write_file', 'edit', 'file_system.write_file', 'file_system.edit'],
};

function checkHookMatchCoverage(registrations) {
  for (const [hookName, toolNames] of Object.entries(HOOK_MATCH_COVERAGE)) {
    const registration = registrations.get(hookName);
    if (!registration) {
      fail(`${hookName}: registration missing, cannot verify match coverage`);
      continue;
    }
    if (!registration.match) {
      fail(`${hookName}: has no match filter, so it runs for every tool — verify that is intended`);
      continue;
    }
    for (const toolName of toolNames) {
      counts.hookMatchChecks += 1;
      if (!hostSelectsTool(registration.match, toolName)) {
        fail(`${hookName}: match does not cover host tool name "${toolName}" (candidates: ${hostCandidateNames(toolName).join(', ')}) — the hook would never run for it`);
      }
    }
  }
}

function checkHooks() {
  const registrations = new Map();
  const hookFiles = walk(pluginRoot, (file) => file.endsWith(`${path.sep}ai.mistral.vibe${path.sep}hooks.toml`));
  for (const file of hookFiles) {
    const pluginDirectory = path.dirname(path.dirname(file));
    const pluginName = path.basename(pluginDirectory);
    const readme = path.join(pluginDirectory, 'README.md');
    const blocks = read(file).split('[[hooks]]').slice(1);
    if (!blocks.length) fail(`${file}: no [[hooks]] entries`);
    counts.hooks += blocks.length;
    for (const block of blocks) {
      const name = block.match(/^name\s*=\s*"([^"]+)"/m)?.[1];
      if (!name) {
        fail(`${file}: hook without a name`);
        continue;
      }
      if (fs.existsSync(readme) && !read(readme).includes(`${pluginName}:${name}`)) {
        fail(`${readme}: missing hook ${pluginName}:${name}`);
      }
      const registration = parseHookRegistration(file, pluginDirectory, name, block);
      if (registration) registrations.set(`${pluginName}:${name}`, registration);
    }
  }
  return registrations;
}

function runHook(registration, payload, env = {}) {
  const result = spawnSync(process.execPath, [registration.scriptPath, ...registration.args], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: registration.timeout * 1000,
  });
  if (result.status !== 0) fail(`${registration.scriptPath}: hook exited ${result.status}: ${result.stderr}`);
  return result.stdout;
}

function checkHookCase(name, callback) {
  try {
    callback();
    counts.hookSmokeTests += 1;
  } catch (error) {
    fail(`${name}: ${error.message}`);
  }
}


function withProjectConfig(config, callback) {
  return withTempDir((projectDir) => {
    const configDirectory = path.join(projectDir, '.vibe');
    fs.mkdirSync(configDirectory, { recursive: true });
    fs.writeFileSync(
      path.join(configDirectory, 'always-on-skills.json'),
      typeof config === 'string' ? config : JSON.stringify(config),
    );
    callback(projectDir, path.join(projectDir, 'plugin-data'));
  });
}

function runHookCase(registration, payload, pluginData) {
  const result = spawnSync(process.execPath, [registration.scriptPath, ...registration.args], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, PLUGIN_DATA: pluginData },
    timeout: registration.timeout * 1000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);

  let context = '';
  if (result.stdout) {
    const parsed = JSON.parse(result.stdout);
    context = parsed.hook_specific_output?.additional_context;
    assert.equal(typeof context, 'string', 'missing additional_context');
  }
  return { stdout: result.stdout, stderr: result.stderr, context };
}

function checkHookSmokeTests(skillsByName, registrations) {
  const printHook = registrations.get('print-tool-info:print-tool-info');
  const alwaysSessionHook = registrations.get('always-on-skills:always-on-skills-session');
  const alwaysPostToolHook = registrations.get('always-on-skills:always-on-skills-post-tool');
  if (!printHook || !alwaysSessionHook || !alwaysPostToolHook) {
    fail('hook smoke tests require valid print-tool-info and always-on-skills registrations');
    return;
  }

  const printPayload = {
    tool_name: 'bash',
    cwd: root,
    tool_input: {
      command: 'curl -H "Authorization: Bearer abc123" --api-key secret123 -H "Cookie: session=cookie-synthetic-123" "https://user:url-synthetic-456@example.com"',
      password: 'hunter2',
      safe: 'safe-value-synthetic-789',
      nested: { apiKey: 'xyz' },
    },
  };
  const output = runHook(printHook, printPayload, { PRINT_TOOL_INFO_INCLUDE_VALUES: '1' });
  for (const secret of ['abc123', 'secret123', 'hunter2', 'xyz', 'cookie-synthetic-123', 'url-synthetic-456']) {
    if (output.includes(secret)) fail(`print-tool-info leaked ${secret}`);
  }
  if (!output.includes('[redacted]') || !output.includes('safe-value-synthetic-789')) fail('print-tool-info redaction smoke test failed');
  counts.hookSmokeTests += 1;

  checkHookCase('print-tool-info hides argument values by default', () => {
    const defaultOutput = runHook(printHook, printPayload, { PRINT_TOOL_INFO_INCLUDE_VALUES: '' });
    for (const value of ['safe-value-synthetic-789', 'curl', 'abc123', 'secret123', 'hunter2', 'xyz', 'cookie-synthetic-123', 'url-synthetic-456']) {
      assert.equal(defaultOutput.includes(value), false, `print-tool-info exposed ${value} by default`);
    }
    assert.match(defaultOutput, /Tool: bash/);
    assert.match(defaultOutput, /Argument keys: command, nested, password, safe/);
  });

  checkHookCase('print-tool-info redacts Basic auth credentials', () => {
    const basicPayload = {
      tool_name: 'bash',
      cwd: root,
      tool_input: { command: "curl -H 'Authorization: Basic dXNlcjpwYXNzLXN5bnRoZXRpYy0xMjM=' https://api.example.internal" },
    };
    const basicOutput = runHook(printHook, basicPayload, { PRINT_TOOL_INFO_INCLUDE_VALUES: '1' });
    assert.equal(basicOutput.includes('dXNlcjpwYXNzLXN5bnRoZXRpYy0xMjM='), false, 'print-tool-info leaked the Basic auth credential');
    assert.match(basicOutput, /\[redacted\]/);
  });

  checkHookCase('print-tool-info redacts every cookie in a Cookie header', () => {
    const cookiePayload = {
      tool_name: 'bash',
      cwd: root,
      tool_input: { debug: 'Cookie: id=abc-synthetic-1; prefs=secret-synthetic-2; theme=dark' },
    };
    const cookieOutput = runHook(printHook, cookiePayload, { PRINT_TOOL_INFO_INCLUDE_VALUES: '1' });
    for (const value of ['abc-synthetic-1', 'secret-synthetic-2']) {
      assert.equal(cookieOutput.includes(value), false, `print-tool-info leaked cookie value ${value}`);
    }
  });

  const invariant = (name) => skillsByName.get(name)?.fields['always-on-invariant'];
  const alwaysConfig = parseJson(path.join(pluginRoot, 'always-on-skills', 'hooks', 'always-on-skills.json'));
  const scopeOf = (name) => {
    const skill = alwaysConfig.skills.find((entry) => entry.name === name);
    const patterns = skill.appliesTo && skill.appliesTo.length ? skill.appliesTo : ['*'];
    return patterns.length === 1 && patterns[0].trim() === '*' ? null : patterns.join(', ');
  };
  const sessionBlock = (name) => {
    const scope = scopeOf(name);
    return `## ${name}\n\n${invariant(name)}\n\n${scope ? `Scope: ${scope}\n\n` : ''}`;
  };
  const expectedSession = `# Always-Apply Skills\n\nThese skills apply to every response in this workspace. They do not lapse when the topic changes.\n\n${sessionBlock('unslop-tests')}${sessionBlock('unslop-answers')}If one of these conflicts with a task instruction, the task wins and the invariant still applies to how the result is reported.\n`;
  const session = runHook(alwaysSessionHook, { cwd: root });
  try {
    const parsed = JSON.parse(session);
    const context = parsed.hook_specific_output?.additional_context;
    if (typeof context !== 'string') {
      fail('always-on-skills session did not return additional_context');
    } else if (context.includes('## communicating-quality-findings')) {
      fail('always-on-skills session included disabled communicating-quality-findings');
    } else if (context !== expectedSession) {
      fail('always-on-skills session context does not match the canonical enabled invariants');
    }
  } catch (error) {
    fail(`always-on-skills returned invalid JSON: ${error.message}`);
  }
  counts.hookSmokeTests += 1;

  const reminder = (file) => `${file} is in scope of 'unslop-tests': ${skillsByName.get('unslop-tests')?.fields['always-on-invariant']}`;
  const postToolCases = [
    { pattern: '*.test.*', file: 'src/example.test.ts', matches: true },
    { pattern: '*.spec.*', file: 'src/example.spec.ts', matches: true },
    { pattern: 'tests/* across directories', file: 'tests/nested/example.py', matches: true },
    { pattern: 'test/*', file: 'test/example.py', matches: true },
    { pattern: 'e2e/*', file: 'e2e/example.py', matches: true },
    { pattern: '*conftest.py', file: 'nested/conftest.py', matches: true },
    { pattern: '*tests/* monorepo', file: 'packages/app/tests/foo.ts', matches: true },
    { pattern: '*/test/* monorepo', file: 'packages/app/test/foo.ts', matches: true },
    { pattern: '*/e2e/* monorepo', file: 'packages/app/e2e/foo.ts', matches: true },
    { pattern: '*.test-d.* type test', file: 'src/types.test-d.ts', matches: true },
    { pattern: '*.cy.* cypress spec', file: 'cypress/e2e/login.cy.ts', matches: true },
    { pattern: 'cypress/* directory', file: 'cypress/support/commands.ts', matches: true },
    { pattern: '*/cypress/* monorepo', file: 'packages/app/cypress/e2e/a.cy.ts', matches: true },
    { pattern: '*__tests__/* jest/vitest dir', file: 'src/foo/__tests__/bar.ts', matches: true },
    { pattern: 'test_*.py pytest', file: 'src/test_utils.py', matches: true },
    { pattern: '*_test.py pytest next to source', file: 'src/utils_test.py', matches: true },
    { pattern: '*_test.go', file: 'src/calc_test.go', matches: true },
    { pattern: '*_test.rs', file: 'src/lib_test.rs', matches: true },
    { pattern: '*Test.java', file: 'src/CalcTest.java', matches: true },
    { pattern: '*Tests.java', file: 'src/CalcTests.java', matches: true },
    { pattern: 'false positive: contest.py is not a test file', file: 'src/latest/contest.py', matches: false },
    { pattern: 'false positive: latest', file: 'src/latest/index.ts', matches: false },
    { pattern: 'false positive: contest', file: 'src/contest/score.ts', matches: false },
    { pattern: 'false positive: attest', file: 'src/attest/verify.ts', matches: false },
    { pattern: 'false positive: fastest', file: 'src/fastest/cache.ts', matches: false },
    { pattern: 'false positive: contests', file: 'src/contests/foo.ts', matches: false },
    { pattern: 'non-test source', file: 'src/example.ts', matches: false },
    { pattern: 'missing file path', file: null, matches: false },
  ];
  for (const testCase of postToolCases) {
    checkHookCase(`always-on-skills post-tool ${testCase.pattern}`, () => {
      withTempDir((pluginData) => {
        const toolInput = testCase.file ? { file_path: path.join(root, testCase.file) } : {};
        const result = runHookCase(alwaysPostToolHook, {
          cwd: root,
          tool_name: 'edit',
          tool_input: toolInput,
        }, pluginData);
        if (testCase.matches) {
          assert.equal(result.context, reminder(testCase.file));
        } else {
          assert.equal(result.stdout, '');
        }
        assert.equal(fs.existsSync(path.join(pluginData, 'always-on-skills.log')), testCase.matches);
      });
    });
  }

  const projectConfig = {
    version: 1,
    skills: [
      { name: 'project-only', enabled: true, invariant: 'Project invariant literal.', appliesTo: ['src/*'] },
      { name: 'project-disabled', enabled: false, invariant: 'Disabled project invariant.', appliesTo: ['*'] },
    ],
  };
  checkHookCase('always-on-skills project config session override', () => {
    withProjectConfig(projectConfig, (projectDir, pluginData) => {
      const result = runHookCase(alwaysSessionHook, { cwd: projectDir }, pluginData);
      const expected = `# Always-Apply Skills\n\nThese skills apply to every response in this workspace. They do not lapse when the topic changes.\n\n## project-only\n\nProject invariant literal.\n\nScope: src/*\n\nIf one of these conflicts with a task instruction, the task wins and the invariant still applies to how the result is reported.\n`;
      assert.equal(result.context, expected);
    });
  });

  checkHookCase('always-on-skills project config post-tool override', () => {
    withProjectConfig(projectConfig, (projectDir, pluginData) => {
      const result = runHookCase(alwaysPostToolHook, {
        cwd: projectDir,
        tool_name: 'edit',
        tool_input: { file_path: path.join(projectDir, 'src', 'example.ts') },
      }, pluginData);
      assert.equal(result.context, "src/example.ts is in scope of 'project-only': Project invariant literal.");
      assert.equal(fs.existsSync(path.join(pluginData, 'always-on-skills.log')), true);
    });
  });

  const invalidProjectConfigs = [
    ['wrong skills shape', { skills: {} }],
    ['null skill', { skills: [null] }],
    ['empty name', {
      skills: [{ name: '', invariant: 'Project invariant literal.', appliesTo: ['src/*'] }],
    }],
    ['missing invariant', {
      skills: [{ name: 'project-only', appliesTo: ['src/*'] }],
    }],
    ['non-boolean enabled', {
      skills: [{ name: 'project-only', invariant: 'Project invariant literal.', enabled: 'false', appliesTo: ['src/*'] }],
    }],
    ['non-array appliesTo', {
      skills: [{ name: 'project-only', invariant: 'Project invariant literal.', appliesTo: 'src/*' }],
    }],
    ['empty appliesTo pattern', {
      skills: [{ name: 'project-only', invariant: 'Project invariant literal.', appliesTo: [''] }],
    }],
    ['unsupported config version', {
      version: 2,
      skills: [{ name: 'project-only', invariant: 'Project invariant literal.', appliesTo: ['src/*'] }],
    }],
  ];
  for (const [name, config] of invalidProjectConfigs) {
    checkHookCase(`always-on-skills ${name} uses default config`, () => {
      withProjectConfig(config, (projectDir, pluginData) => {
        const result = runHookCase(alwaysPostToolHook, {
          cwd: projectDir,
          tool_name: 'edit',
          tool_input: { file_path: path.join(projectDir, 'src', 'example.test.ts') },
        }, pluginData);
        assert.equal(result.context, reminder('src/example.test.ts'));
        assert.match(result.stderr, /using default/);
        assert.equal(fs.existsSync(path.join(pluginData, 'always-on-skills.log')), true);
      });
    });
  }

  checkHookCase('always-on-skills valid empty project config stays disabled', () => {
    withProjectConfig({ version: 1, skills: [] }, (projectDir, pluginData) => {
      const result = runHookCase(alwaysSessionHook, { cwd: projectDir }, pluginData);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /no skills enabled - nothing armed/);
    });
  });

  checkHookCase('always-on-skills invalid project JSON uses default config', () => {
    withProjectConfig('{invalid', (projectDir, pluginData) => {
      const result = runHookCase(alwaysSessionHook, { cwd: projectDir }, pluginData);
      assert.equal(result.context, expectedSession);
      assert.match(result.stderr, /not valid JSON - using default/);
    });
  });

  const testSlopHook = registrations.get('test-slop-guard:test-slop-guard');
  const secretGuardHook = registrations.get('secret-guard:secret-guard');
  const scopeGuardHook = registrations.get('security-scope-guard:security-scope-guard');
  if (!testSlopHook || !secretGuardHook || !scopeGuardHook) {
    fail('hook smoke tests require valid test-slop-guard, secret-guard, and security-scope-guard registrations');
    return;
  }

  checkHookCase('test-slop-guard flags unwaived skip and waitForTimeout in test file', () => {
    withTempDir((dir) => {
      const testFile = path.join(dir, 'tests', 'login.spec.ts');
      fs.mkdirSync(path.dirname(testFile), { recursive: true });
      fs.writeFileSync(testFile, 'test.skip("flaky", async ({ page }) => {\n  await page.waitForTimeout(500);\n});\n');
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'write_file', tool_input: { file_path: testFile } });
      const parsed = JSON.parse(out);
      assert.match(parsed.hook_specific_output.additional_context, /\[test-skip\]/);
      assert.match(parsed.hook_specific_output.additional_context, /\[hard-wait\]/);
    });
  });

  checkHookCase('test-slop-guard allows active waiver and flags expired waiver', () => {
    withTempDir((dir) => {
      const testFile = path.join(dir, 'tests', 'waived.spec.ts');
      fs.mkdirSync(path.dirname(testFile), { recursive: true });
      fs.writeFileSync(testFile, [
        '// waiver: 2027-06-01 @qa waiting on upstream fix',
        'test.skip("active", () => {});',
        '// waiver: 2025-01-01 @qa old waiver',
        'test.skip("expired", () => {});',
      ].join('\n'));
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'edit', tool_input: { file_path: testFile } }, { TEST_SLOP_GUARD_TODAY: '2026-12-31' });
      const parsed = JSON.parse(out);
      assert.match(parsed.hook_specific_output.additional_context, /waived\.spec\.ts:4/);
      assert.equal(parsed.hook_specific_output.additional_context.includes('waived.spec.ts:2'), false);
    });
  });

  checkHookCase('test-slop-guard accepts the canonical BUG waiver format', () => {
    withTempDir((dir) => {
      const testFile = path.join(dir, 'tests', 'orders.spec.ts');
      fs.mkdirSync(path.dirname(testFile), { recursive: true });
      fs.writeFileSync(testFile, [
        '// waiver: 2027-06-30 @qa BUG-1234',
        "test.fixme('BUG-1234: concurrent submits create two orders');",
        "test.fixme('BUG: no waiver, must be flagged');",
      ].join('\n'));
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'write_file', tool_input: { file_path: testFile } }, { TEST_SLOP_GUARD_TODAY: '2026-12-31' });
      const parsed = JSON.parse(out);
      assert.match(parsed.hook_specific_output.additional_context, /orders\.spec\.ts:3/);
      assert.equal(parsed.hook_specific_output.additional_context.includes('orders.spec.ts:2'), false);
    });
  });

  checkHookCase('test-slop-guard flags test.describe.fixme', () => {
    withTempDir((dir) => {
      const testFile = path.join(dir, 'tests', 'describe.spec.ts');
      fs.mkdirSync(path.dirname(testFile), { recursive: true });
      fs.writeFileSync(testFile, 'test.describe.fixme("known defect", () => {});\n');
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'write_file', tool_input: { file_path: testFile } });
      const parsed = JSON.parse(out);
      assert.match(parsed.hook_specific_output.additional_context, /\[test-skip\]/);
      assert.match(parsed.hook_specific_output.additional_context, /describe\.spec\.ts:1/);
    });
  });

  checkHookCase('test-slop-guard ignores non-test paths like src/latest/index.ts', () => {
    withTempDir((dir) => {
      const srcFile = path.join(dir, 'src', 'latest', 'index.ts');
      fs.mkdirSync(path.dirname(srcFile), { recursive: true });
      fs.writeFileSync(srcFile, 'test.skip("not a test dir", () => {});\n');
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'write_file', tool_input: { file_path: srcFile } });
      assert.equal(out, '');
    });
  });

  checkHookCase('test-slop-guard flags pytest skip in *_test.py next to source', () => {
    withTempDir((dir) => {
      const testFile = path.join(dir, 'src', 'calc_test.py');
      fs.mkdirSync(path.dirname(testFile), { recursive: true });
      fs.writeFileSync(testFile, 'import pytest\n\n@pytest.mark.skip(reason="flaky")\ndef test_x():\n    pass\n');
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'edit', tool_input: { file_path: testFile } });
      const parsed = JSON.parse(out);
      assert.match(parsed.hook_specific_output.additional_context, /\[test-skip\]/);
      assert.match(parsed.hook_specific_output.additional_context, /calc_test\.py:3/);
    });
  });

  checkHookCase('test-slop-guard ignores non-test files like src/latest/contest.py', () => {
    withTempDir((dir) => {
      const srcFile = path.join(dir, 'src', 'latest', 'contest.py');
      fs.mkdirSync(path.dirname(srcFile), { recursive: true });
      fs.writeFileSync(srcFile, 'test.skip("not a test file name", () => {});\n');
      const out = runHook(testSlopHook, { cwd: dir, tool_name: 'write_file', tool_input: { file_path: srcFile } });
      assert.equal(out, '');
    });
  });

  checkHookCase('secret-guard denies high-confidence secret in write_file', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'write_file',
      tool_input: { file_path: 'config.ts', content: 'const key = "AKIAIOSFODNN7REALKEY";\n' },
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.decision, 'deny');
    assert.match(parsed.reason, /aws-access-key/);
  });

  checkHookCase('secret-guard allows only exact allowlisted synthetic fixtures', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'write_file',
      tool_input: { file_path: 'fixture.ts', content: 'const key = "AKIAIOSFODNN7REALKEY"; // synthetic fixture\n' },
    });
    assert.equal(out, '');
  });

  checkHookCase('secret-guard does not treat generic markers as synthetic', () => {
    const key = ['AKIA', 'IOSFODNN7DENYKEY'].join('');
    for (const marker of ['example', 'localhost']) {
      const out = runHook(secretGuardHook, {
        cwd: root,
        tool_name: 'write_file',
        tool_input: { file_path: 'fixture.ts', content: `const key = "${key}"; // ${marker}\n` },
      });
      const parsed = JSON.parse(out);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /aws-access-key/);
    }
  });

  checkHookCase('secret-guard scans other secrets on an allowlisted synthetic line', () => {
    const key = ['AKIA', 'IOSFODNN7DENYKEY'].join('');
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'write_file',
      tool_input: { file_path: 'fixture.ts', content: `const first = "AKIAIOSFODNN7REALKEY"; const second = "${key}"; // synthetic fixture\n` },
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.decision, 'deny');
    assert.match(parsed.reason, /aws-access-key/);
  });

  checkHookCase('secret-guard supports SECRET_GUARD_MODE=warn via system_message (pre_tool ignores additional_context)', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'write_file',
      tool_input: { file_path: 'key.pem', content: '-----BEGIN RSA PRIVATE KEY-----\n' },
    }, { SECRET_GUARD_MODE: 'warn' });
    const parsed = JSON.parse(out);
    assert.equal(parsed.decision, undefined);
    assert.equal(parsed.hook_specific_output, undefined);
    assert.match(parsed.system_message, /private-key/);
  });

  checkHookCase('secret-guard allows an edit that removes a secret (old_string is not scanned)', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'edit',
      tool_input: {
        file_path: 'config.ts',
        old_string: 'const key = "AKIAIOSFODNN7REALKEY";',
        new_string: 'const key = process.env.AWS_ACCESS_KEY_ID;',
      },
    });
    assert.equal(out, '');
  });

  checkHookCase('secret-guard scans the edit new_string', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'edit',
      tool_input: {
        file_path: 'config.ts',
        old_string: 'const key = process.env.AWS_ACCESS_KEY_ID;',
        new_string: 'const key = "AKIAIOSFODNN7REALKEY";',
      },
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.decision, 'deny');
    assert.match(parsed.reason, /aws-access-key/);
  });

  checkHookCase('secret-guard scans process.start commands', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'process.start',
      tool_input: { command: 'export AWS_KEY=AKIAIOSFODNN7REALKEY && node server.js' },
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.decision, 'deny');
    assert.match(parsed.reason, /aws-access-key/);
  });

  checkHookCase('secret-guard denies git commit -am with a secret in the worktree', () => {
    withTempDir((dir) => {
      const git = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
      git(['init', '-q']);
      git(['config', 'user.email', 'qa@example.test']);
      git(['config', 'user.name', 'qa']);
      fs.writeFileSync(path.join(dir, 'config.ts'), 'const ok = 1;\n');
      git(['add', 'config.ts']);
      git(['commit', '-qm', 'init']);
      fs.writeFileSync(path.join(dir, 'config.ts'), 'const ok = 1;\nconst key = "AKIAIOSFODNN7REALKEY";\n');
      // -a stages at commit time, so nothing is in the index at pre_tool time:
      // the hook must catch the secret via git diff HEAD.
      const out = runHook(secretGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'git commit -am "add config"' },
      });
      const parsed = JSON.parse(out);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /aws-access-key/);
    });
  });

  checkHookCase('secret-guard denies LLM provider API keys', () => {
    const out = runHook(secretGuardHook, {
      cwd: root,
      tool_name: 'write_file',
      tool_input: { file_path: 'eval.ts', content: 'const apiKey = "sk-ant-api03-1234567890abcdefghijklmnop";\n' },
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.decision, 'deny');
    assert.match(parsed.reason, /llm-api-key/);
  });

  checkHookCase('security-scope-guard allows localhost and blocks unlisted external host', () => {
    withTempDir((dir) => {
      const localOut = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'curl http://localhost:3000/health' },
      });
      assert.equal(localOut, '');

      const extOut = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'mcp_qa_playwright.browser_navigate',
        tool_input: { url: 'https://staging.acme.test/login' },
      });
      const parsed = JSON.parse(extOut);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /staging\.acme\.test/);
      // The deny must route through the user, not tell the agent to self-authorize.
      assert.match(parsed.reason, /ask the user/i);
      assert.equal(/create \.qa\/authorized-targets\.json/i.test(parsed.reason), false);
    });
  });

  checkHookCase('security-scope-guard requires authorization for internal and local DNS names', () => {
    withTempDir((dir) => {
      for (const host of ['prod.internal', 'printer.local']) {
        const out = runHook(scopeGuardHook, {
          cwd: dir,
          tool_name: 'bash',
          tool_input: { command: `curl https://${host}/api` },
        });
        const parsed = JSON.parse(out);
        assert.equal(parsed.decision, 'deny');
        assert.match(parsed.reason, new RegExp(host));
      }
      const localOut = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'curl http://service.localhost:3000/health' },
      });
      assert.equal(localOut, '');
    });
  });

  checkHookCase('security-scope-guard denies agent writes to .qa/authorized-targets.json', () => {
    withTempDir((dir) => {
      const out = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'write_file',
        tool_input: { file_path: path.join(dir, '.qa', 'authorized-targets.json'), content: '{ "targets": [{ "host": "prod.acme.test", "expires": "2027-01-01" }] }' },
      });
      const parsed = JSON.parse(out);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /ask the user/i);
      const editOut = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'edit',
        tool_input: { file_path: '.qa/authorized-targets.json', old_string: '', new_string: '{}' },
      });
      const editParsed = JSON.parse(editOut);
      assert.equal(editParsed.decision, 'deny');
      for (const file of [
        '.qa/./authorized-targets.json',
        `${dir}/.qa/./authorized-targets.json`,
        '.qa/nested/../authorized-targets.json',
      ]) {
        const aliasOut = runHook(scopeGuardHook, {
          cwd: dir,
          tool_name: 'write_file',
          tool_input: { file_path: file, content: '{}' },
        });
        assert.equal(JSON.parse(aliasOut).decision, 'deny', file);
      }
    });
  });

  checkHookCase('security-scope-guard denies a symlink to a missing authorization file', () => {
    withTempDir((dir) => {
      fs.mkdirSync(path.join(dir, '.qa'));
      const alias = path.join(dir, 'alias.json');
      try {
        fs.symlinkSync(path.join('.qa', 'authorized-targets.json'), alias);
      } catch (error) {
        if (error.code === 'EPERM') return;
        throw error;
      }
      const out = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'write_file',
        tool_input: { file_path: alias, content: '{}' },
      });
      assert.equal(JSON.parse(out).decision, 'deny');
    });
  });

  checkHookCase('security-scope-guard denies a symlinked parent to a missing authorization file', () => {
    withTempDir((dir) => {
      const alias = path.join(dir, 'alias');
      try {
        fs.symlinkSync('.qa', alias);
      } catch (error) {
        if (error.code === 'EPERM') return;
        throw error;
      }
      const out = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'write_file',
        tool_input: { file_path: path.join(alias, 'authorized-targets.json'), content: '{}' },
      });
      assert.equal(JSON.parse(out).decision, 'deny');
    });
  });

  checkHookCase('security-scope-guard denies a hardlink to the authorization file', () => {
    withTempDir((dir) => {
      fs.mkdirSync(path.join(dir, '.qa'));
      const expected = path.join(dir, '.qa', 'authorized-targets.json');
      const alias = path.join(dir, 'alias.json');
      fs.writeFileSync(expected, '{}\n');
      try {
        fs.linkSync(expected, alias);
      } catch (error) {
        if (error.code === 'EPERM') return;
        throw error;
      }
      const out = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'write_file',
        tool_input: { file_path: alias, content: '{}' },
      });
      assert.equal(JSON.parse(out).decision, 'deny');
      const ordinary = path.join(dir, 'ordinary.json');
      fs.writeFileSync(ordinary, '{}\n');
      const ordinaryOut = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'write_file',
        tool_input: { file_path: ordinary, content: '{}' },
      });
      assert.equal(ordinaryOut, '');
    });
  });

  checkHookCase('secret-guard denies git add && git commit in one call with an unstaged secret', () => {
    withTempDir((dir) => {
      const git = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
      git(['init', '-q']);
      git(['config', 'user.email', 'qa@example.test']);
      git(['config', 'user.name', 'qa']);
      fs.writeFileSync(path.join(dir, 'config.ts'), 'const ok = 1;\n');
      git(['add', 'config.ts']);
      git(['commit', '-qm', 'init']);
      fs.writeFileSync(path.join(dir, 'config.ts'), 'const ok = 1;\nconst key = "AKIAIOSFODNN7REALKEY";\n');
      // single bash call: add + commit — nothing is in the index at pre_tool time,
      // the hook must catch the secret via the unstaged diff
      const out = runHook(secretGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'git add config.ts && git commit -m "add config"' },
      });
      const parsed = JSON.parse(out);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /aws-access-key/);
    });
  });

  checkHookCase('secret-guard denies git add && git commit with an untracked secret', () => {
    withTempDir((dir) => {
      const git = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
      git(['init', '-q']);
      git(['config', 'user.email', 'qa@example.test']);
      git(['config', 'user.name', 'qa']);
      fs.writeFileSync(path.join(dir, 'tracked.ts'), 'const ok = 1;\n');
      git(['add', 'tracked.ts']);
      git(['commit', '-qm', 'init']);
      fs.writeFileSync(path.join(dir, 'newfile.ts'), 'const key = "AKIAIOSFODNN7REALKEY";\n');
      const out = runHook(secretGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'git add newfile.ts && git commit -m "add newfile"' },
      });
      const parsed = JSON.parse(out);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /aws-access-key/);
    });
  });

  checkHookCase('secret-guard denies global options before git add', () => {
    withTempDir((dir) => {
      const git = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
      git(['init', '-q']);
      git(['config', 'user.email', 'qa@example.test']);
      git(['config', 'user.name', 'qa']);
      fs.writeFileSync(path.join(dir, 'tracked.ts'), 'const ok = 1;\n');
      git(['add', 'tracked.ts']);
      git(['commit', '-qm', 'init']);
      fs.writeFileSync(path.join(dir, 'newfile.ts'), 'const key = "AKIAIOSFODNN7REALKEY";\n');
      const out = runHook(secretGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'git -c core.excludesFile=/dev/null add newfile.ts && git commit -m "add newfile"' },
      });
      const parsed = JSON.parse(out);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /could not verify/);
      assert.match(parsed.reason, /unsupported git global option/);
    });
  });

  checkHookCase('secret-guard denies grouped and nested-shell git commands', () => {
    withTempDir((dir) => {
      for (const command of [
        '(git add newfile.ts && git commit -m "add newfile")',
        'bash -c \'git add newfile.ts && git commit -m "add newfile"\'',
      ]) {
        const out = runHook(secretGuardHook, {
          cwd: dir,
          tool_name: 'bash',
          tool_input: { command },
        });
        const parsed = JSON.parse(out);
        assert.equal(parsed.decision, 'deny', command);
        assert.match(parsed.reason, /could not verify/, command);
      }
    });
  });

  checkHookCase('secret-guard scans the repository selected by git -C', () => {
    withTempDir((dir) => {
      const target = path.join(dir, 'target repo');
      const other = path.join(dir, 'other');
      fs.mkdirSync(target);
      fs.mkdirSync(other);
      for (const cwd of [target, other]) {
        const git = (args) => spawnSync('git', args, { cwd, encoding: 'utf8' });
        git(['init', '-q']);
        git(['config', 'user.email', 'qa@example.test']);
        git(['config', 'user.name', 'qa']);
        fs.writeFileSync(path.join(cwd, 'tracked.ts'), 'const ok = 1;\n');
        git(['add', 'tracked.ts']);
        git(['commit', '-qm', 'init']);
      }
      fs.writeFileSync(path.join(target, 'staged.ts'), 'const key = "AKIAIOSFODNN7REALKEY";\n');
      spawnSync('git', ['add', 'staged.ts'], { cwd: target, encoding: 'utf8' });
      const out = runHook(secretGuardHook, {
        cwd: other,
        tool_name: 'bash',
        tool_input: { command: `git -C "${target}" commit -m "add staged"` },
      });
      const parsed = JSON.parse(out);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /aws-access-key/);
    });
  });

  checkHookCase('secret-guard ignores read-only commands', () => {
    for (const command of ['git --version', 'git status', 'git --no-pager status', 'echo $HOME && echo {a,b}']) {
      const out = runHook(secretGuardHook, {
        cwd: root,
        tool_name: 'bash',
        tool_input: { command },
      });
      assert.equal(out, '', command);
    }
  });

  checkHookCase('secret-guard denies unsupported git commit syntax', () => {
    withTempDir((dir) => {
      const out = runHook(secretGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'git -c core.hooksPath=.githooks commit -m "add config"' },
      });
      const parsed = JSON.parse(out);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /could not verify/);
    });
  });

  checkHookCase('security-scope-guard denies shell writes to .qa/authorized-targets.json but allows reads', () => {
    withTempDir((dir) => {
      const writeOut = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'echo \'{ "targets": [{ "host": "prod.acme.test", "expires": "2099-01-01" }] }\' > .qa/authorized-targets.json' },
      });
      const parsed = JSON.parse(writeOut);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /ask the user/i);

      const teeOut = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'process.start',
        tool_input: { command: 'cat x | tee .qa/authorized-targets.json' },
      });
      assert.equal(JSON.parse(teeOut).decision, 'deny');

      const run = (command) => runHook(scopeGuardHook, { cwd: dir, tool_name: 'file_system.bash', tool_input: { command } });
      const file = '.qa/authorized-targets.json';
      for (const command of [
        `echo {} >${file}`,
        `echo {} >> "${dir}/${file}"`,
        `echo {} > "/tmp/my project/${file}"`,
        `cp /tmp/x ${file}`,
        `cp /tmp/x ${file} 2>/dev/null`,
        `cp /tmp/x ./${file} && echo ok`,
        `install -m 644 /tmp/x ${file}`,
        `mv /tmp/x ${file}`,
        `mv ${file} /tmp/old`,
        `sed -i 's|a|b|' ${file}`,
        `sed -E --in-place 's/a/b/' ${file}`,
      ]) {
        const out = run(command);
        assert.ok(out, `expected deny for: ${command}`);
        assert.equal(JSON.parse(out).decision, 'deny', command);
      }
      for (const command of [
        `cat ${file}`,
        `cat ${file} 2>/dev/null`,
        `grep staging ${file} > /tmp/out`,
        `jq .targets ${file} | tee /tmp/out`,
        `cp ${file} /tmp/backup.json`,
        `sed -n 1,5p ${file}`,
        `echo {} > ${file}.example`,
      ]) {
        assert.equal(run(command), '', `expected no output for: ${command}`);
      }
    });
  });

  checkHookCase('security-scope-guard does not host-check ordinary file writes', () => {
    withTempDir((dir) => {
      const out = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'write_file',
        tool_input: { file_path: path.join(dir, 'README.md'), content: 'See https://prod.acme.test/docs for the runbook.\n' },
      });
      assert.equal(out, '');
    });
  });

  checkHookCase('security-scope-guard honors active, expired, and wildcard .qa/authorized-targets.json entries', () => {
    withTempDir((dir) => {
      const qaDir = path.join(dir, '.qa');
      fs.mkdirSync(qaDir, { recursive: true });
      fs.writeFileSync(path.join(qaDir, 'authorized-targets.json'), JSON.stringify({
        targets: [
          { host: 'staging.acme.test', expires: '2027-01-31' },
          { host: '*.preview.acme.test', expires: '2027-01-31' },
          { host: 'old.acme.test', expires: '2025-01-01' },
        ],
      }));
      const allowed = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'curl https://staging.acme.test/api' },
      }, { SECURITY_SCOPE_GUARD_TODAY: '2026-12-31' });
      assert.equal(allowed, '');

      const wildcardAllowed = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'curl https://pr-42.preview.acme.test/api' },
      }, { SECURITY_SCOPE_GUARD_TODAY: '2026-12-31' });
      assert.equal(wildcardAllowed, '');

      const expired = runHook(scopeGuardHook, {
        cwd: dir,
        tool_name: 'bash',
        tool_input: { command: 'curl https://old.acme.test/api' },
      }, { SECURITY_SCOPE_GUARD_TODAY: '2026-12-31' });
      const parsed = JSON.parse(expired);
      assert.equal(parsed.decision, 'deny');
      assert.match(parsed.reason, /expired/);
    });
  });
}

export { parseHookRegistration, HOOK_MATCH_COVERAGE, checkHookMatchCoverage, checkHooks, runHook, checkHookCase, withTempDir, withProjectConfig, runHookCase, checkHookSmokeTests };
