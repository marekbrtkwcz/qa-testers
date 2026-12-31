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

function checkSkills() {
  const files = walk(pluginRoot, (file) => file.endsWith('SKILL.md'));
  const skillsByName = new Map();
  for (const file of files) {
    const fields = frontmatter(file);
    for (const key of ['name', 'description', 'user-invocable']) {
      if (fields[key] === undefined) fail(`${file}: missing ${key}`);
      else if (!fields[key].trim()) fail(`${file}: empty ${key}`);
    }
    if (fields.name && fields.name !== path.basename(path.dirname(file))) {
      fail(`${file}: frontmatter name does not match folder`);
    }
    if (fields.name) {
      if (skillsByName.has(fields.name)) fail(`${file}: duplicate skill name ${fields.name}`);
      skillsByName.set(fields.name, { file, fields });
    }
    if (fields['disable-model-invocation'] && !['true', 'false'].includes(fields['disable-model-invocation'])) {
      fail(`${file}: invalid disable-model-invocation value`);
    }
    if (fields.description && fields.description.length > SKILL_DESCRIPTION_MAX) {
      fail(`${file}: description is ${fields.description.length} chars, the host rejects more than ${SKILL_DESCRIPTION_MAX} at load time`);
    }
    counts.skills += 1;
  }
  return skillsByName;
}

function checkAlwaysOnInvariantParity(skillsByName) {
  const configPath = path.join(pluginRoot, 'always-on-skills', 'hooks', 'always-on-skills.json');
  const config = parseJson(configPath);
  if (!config) return;
  if (!Array.isArray(config.skills)) {
    fail(`${configPath}: skills must be an array`);
    return;
  }

  const configuredNames = new Set();
  for (const skill of config.skills) {
    if (!skill.name || !skill.invariant) {
      fail(`${configPath}: every skill needs name and invariant`);
      continue;
    }
    if (configuredNames.has(skill.name)) fail(`${configPath}: duplicate skill ${skill.name}`);
    configuredNames.add(skill.name);

    const entry = skillsByName.get(skill.name);
    if (!entry) {
      fail(`${configPath}: skill not found: ${skill.name}`);
      continue;
    }
    const invariant = entry.fields['always-on-invariant'];
    if (!invariant) {
      fail(`${entry.file}: missing always-on-invariant required by ${configPath}`);
    } else if (invariant !== skill.invariant) {
      fail(`${entry.file}: always-on-invariant does not match ${configPath} for ${skill.name}`);
    }
  }

  for (const [name, entry] of skillsByName) {
    if (entry.fields['always-on-invariant'] && !configuredNames.has(name)) {
      fail(`${entry.file}: always-on-invariant is not referenced by ${configPath}`);
    }
  }
}

// Script extensions whose stem (basename without extension) identifies the same file —
// a .js -> .ts rename must not let a stale reference slip through.
function checkRules() {
  const files = walk(pluginRoot, (file) => file.includes(`${path.sep}rules${path.sep}`) && file.endsWith('.md'));
  for (const file of files) {
    const fields = frontmatter(file);
    if (fields.description === undefined || !fields.description.trim()) {
      fail(`${file}: rules file needs a non-empty frontmatter description`);
    }
    counts.rules += 1;
  }
  return files;
}

function checkKnowledgeSync(ruleFiles) {
  for (const ruleFile of ruleFiles) {
    const name = path.basename(ruleFile, '.md');
    const pluginDir = path.dirname(path.dirname(ruleFile));
    const knowledgeFile = path.join(pluginDir, 'ai.mistral.vibe', 'knowledge', name, 'KNOWLEDGE.md');
    if (!fs.existsSync(knowledgeFile)) continue;
    const source = stripFrontmatter(read(ruleFile)).trim();
    const copy = stripFrontmatter(read(knowledgeFile)).replace(/\r?\n## Vibe scope note[\s\S]*$/, '').trim();
    if (source !== copy) {
      fail(`${knowledgeFile}: body drifted from ${path.relative(root, ruleFile)} — update the copy (frontmatter and the trailing "## Vibe scope note" section are excluded from the comparison)`);
    }
    counts.knowledgeSyncs += 1;
  }
}

// Mirrors the host's knowledge loading rules (see the constants above): every folder under
// <plugin>/ai.mistral.vibe/knowledge/ needs a KNOWLEDGE.md whose frontmatter satisfies
// _KnowledgeMetadata, and the frontmatter name must equal the folder name.
function checkKnowledgeHostConstraints() {
  for (const pluginName of fs.readdirSync(pluginRoot)) {
    const knowledgeRoot = path.join(pluginRoot, pluginName, 'ai.mistral.vibe', 'knowledge');
    if (!fs.existsSync(knowledgeRoot)) continue;
    const folders = fs.readdirSync(knowledgeRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      .map((entry) => entry.name);
    if (folders.length > KNOWLEDGE_FOLDERS_MAX) {
      fail(`${knowledgeRoot}: ${folders.length} knowledge folders exceeds the host limit of ${KNOWLEDGE_FOLDERS_MAX}`);
    }
    for (const folder of folders) {
      const file = path.join(knowledgeRoot, folder, 'KNOWLEDGE.md');
      if (!fs.existsSync(file)) {
        fail(`${file}: knowledge folder "${folder}" has no KNOWLEDGE.md (the host skips the folder with plugin.knowledge.invalid)`);
        continue;
      }
      const size = fs.statSync(file).size;
      if (size > KNOWLEDGE_ENTRYPOINT_BYTES_MAX) {
        fail(`${file}: KNOWLEDGE.md is ${size} bytes, over the host entrypoint limit of ${KNOWLEDGE_ENTRYPOINT_BYTES_MAX}`);
      }
      const fields = frontmatter(file);
      const name = (fields.name || '').trim();
      if (!name) {
        fail(`${file}: knowledge frontmatter needs a name`);
      } else {
        if (name.length > KNOWLEDGE_NAME_MAX || !KNOWLEDGE_NAME_PATTERN.test(name)) {
          fail(`${file}: knowledge name "${name}" violates the host pattern ^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$ (max ${KNOWLEDGE_NAME_MAX} chars)`);
        }
        if (name !== folder) {
          fail(`${file}: knowledge name "${name}" must match its directory "${folder}" (the host rejects mismatches)`);
        }
      }
      const description = (fields.description || '').trim();
      if (description.length < KNOWLEDGE_DESCRIPTION_MIN || description.length > KNOWLEDGE_DESCRIPTION_MAX) {
        fail(`${file}: knowledge description is ${description.length} chars; the host requires ${KNOWLEDGE_DESCRIPTION_MIN}-${KNOWLEDGE_DESCRIPTION_MAX}`);
      }
      const displayName = (fields.display_name || '').trim();
      if (displayName && displayName.length > KNOWLEDGE_DISPLAY_NAME_MAX) {
        fail(`${file}: knowledge display_name is ${displayName.length} chars; the host allows at most ${KNOWLEDGE_DISPLAY_NAME_MAX}`);
      }
      const icon = (fields.icon || '').trim();
      if (icon && icon.length > KNOWLEDGE_ICON_MAX) {
        fail(`${file}: knowledge icon is ${icon.length} chars; the host allows at most ${KNOWLEDGE_ICON_MAX}`);
      }
      counts.knowledgeFiles += 1;
    }
  }
}

// The index table shows only the first sentence of each frontmatter description.
function buildSkillsIndex(skillsByName) {
  const rows = [...skillsByName.values()].map(({ file, fields }) => ({
    plugin: path.relative(pluginRoot, file).split(path.sep)[0],
    name: fields.name,
    type: fields['disable-model-invocation'] === 'true' ? 'command' : 'skill',
    description: firstSentence(fields.description),
  }));
  rows.sort((a, b) => (a.plugin === b.plugin
    ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
    : (a.plugin < b.plugin ? -1 : 1)));
  const commands = rows.filter((row) => row.type === 'command').length;
  const pluginsWithSkills = new Set(rows.map((row) => row.plugin)).size;
  const lines = [
    '# Skills Index',
    '',
    `All ${rows.length} skills shipped in this project, one row per \`SKILL.md\` under \`.vibe/plugins/\`,`,
    'generated from the skill frontmatter and sorted by plugin, then skill name.',
    '',
    '## Command vs. skill convention',
    '',
    'Every skill here is `user-invocable: true`, so the user can start any of them with `/name`.',
    'The **Type** column comes from `disable-model-invocation` in the frontmatter:',
    '',
    '- **command** — `disable-model-invocation: true`. The model never starts it on its own;',
    '  the user invokes it explicitly. By convention it has an imperative name (e.g. `fix-tests`)',
    '  and delegates to its gerund counterpart.',
    '- **skill** — `disable-model-invocation: false`. Model-invocable know-how the agent picks up',
    '  on its own based on the description. By convention it has a gerund name (e.g.',
    '  `fixing-tests`) and holds the shared `resources/` and the actual instructions.',
    '',
    'The **Description** column is the first sentence of the frontmatter `description`.',
    '',
    `Counts: ${commands} commands, ${rows.length - commands} skills, ${pluginsWithSkills} plugins with skills.`,
    '',
    '| Plugin | Skill | Type | Description |',
    '| --- | --- | --- | --- |',
    ...rows.map((row) => `| ${row.plugin} | ${row.name} | ${row.type} | ${row.description} |`),
  ];
  return `${lines.join('\n')}\n`;
}

function checkSkillsIndex(skillsByName) {
  const indexPath = path.join(root, 'docs', 'skills-index.md');
  const expected = buildSkillsIndex(skillsByName);
  if (process.argv.includes('--write-index')) {
    fs.writeFileSync(indexPath, expected);
    console.log(`skills index regenerated: ${indexPath}`);
    return;
  }
  if (!fs.existsSync(indexPath)) {
    fail(`missing ${indexPath} (regenerate with: node scripts/validate.mjs --write-index)`);
    return;
  }
  if (read(indexPath) !== expected) {
    fail(`${indexPath} is stale; regenerate with: node scripts/validate.mjs --write-index`);
  }
}

// Advisory (non-blocking): pairs of model-invocable skills whose descriptions share rare
// trigger vocabulary without naming each other are activation-collision risks (two skills
// competing for the same request, selection effectively random). A token heuristic like
// this has false positives, so it REPORTS instead of failing — the list is printed on every
// run so new overlaps become visible in CI logs when a skill is added or reworded. Pairs
// whose descriptions already name each other are exempt: that sentence is the disambiguation.
const TRIGGER_STOPWORDS = new Set(('a an the and or of to in on for with without when use uses using used is are be been being this that these those it its as at by from into about over after before between not no can could should would may might must will shall do does did done make makes made making you your we our they their them he she his her my me i if then than so such per via etc each every any all some many much more most other another both few own same too very just also only skill skills agent agents prompt prompts instruction instructions project collection asset assets new existing current given based within across onto upon among while').split(' '));

// Readability overrides for common words whose crude stems look like rare trigger
// tokens ("covers" -> "cov", "names" -> "nam"). These are not stopwords: keeping
// the words preserves advisory pair membership while making the log understandable.
const TRIGGER_STEM_EXCEPTIONS = new Map([
  ['covers', 'cover'],
  ['names', 'name'],
  ['plus', 'plus'],
  ['always', 'always'],
]);

function triggerStem(word) {
  if (TRIGGER_STEM_EXCEPTIONS.has(word)) return TRIGGER_STEM_EXCEPTIONS.get(word);
  for (const suffix of ['ing', 'ers', 'ies', 'es', 's']) {
    if (word.length > suffix.length + 2 && word.endsWith(suffix)) {
      return suffix === 'ies' ? `${word.slice(0, -suffix.length)}y` : word.slice(0, -suffix.length);
    }
  }
  return word;
}

function triggerTokens(text) {
  const words = (text.toLowerCase().match(/[a-z][a-z0-9+.#-]*/g) || []).map((w) => w.replace(/[.+#-]+$/, ''));
  return new Set(words.filter((w) => w.length > 2 && !TRIGGER_STOPWORDS.has(w)).map(triggerStem));
}

function checkSkillTriggerCollisions(skillsByName) {
  const skills = [...skillsByName.values()].filter(({ fields }) => fields['disable-model-invocation'] !== 'true');
  const tokenSets = new Map(skills.map(({ fields }) => [fields.name, triggerTokens(fields.description || '')]));
  const df = new Map();
  for (const tokens of tokenSets.values()) {
    for (const token of tokens) df.set(token, (df.get(token) || 0) + 1);
  }
  const crossRefs = (from, to) => {
    const desc = (from.description || '').toLowerCase();
    return desc.includes(to.name) || desc.includes(to.name.replace(/-/g, ' '));
  };

  const pairs = [];
  for (let i = 0; i < skills.length; i += 1) {
    for (let j = i + 1; j < skills.length; j += 1) {
      const a = skills[i].fields;
      const b = skills[j].fields;
      const aTokens = tokenSets.get(a.name);
      const bTokens = tokenSets.get(b.name);
      const shared = [...aTokens].filter((t) => bTokens.has(t));
      const distinctive = shared.filter((t) => (df.get(t) || 0) <= 4); // shared AND rare across the collection
      if (distinctive.length < 3) continue;
      if (crossRefs(a, b) || crossRefs(b, a)) continue;
      const union = new Set([...aTokens, ...bTokens]);
      pairs.push({ a: a.name, b: b.name, distinctive: distinctive.sort(), jaccard: shared.length / union.size });
    }
  }
  pairs.sort((x, y) => y.distinctive.length - x.distinctive.length || y.jaccard - x.jaccard);
  counts.triggerAdvisories = pairs.length;
  if (pairs.length) {
    console.log(`advisory: ${pairs.length} model-invocable skill pair(s) share rare trigger vocabulary without cross-reference (activation-collision risk; heuristic, review when adding or rewording skills):`);
    for (const pair of pairs.slice(0, 10)) {
      const tokens = pair.distinctive.slice(0, 6).join(', ');
      console.log(`  ${pair.a} <-> ${pair.b} (shared: ${tokens}${pair.distinctive.length > 6 ? ', …' : ''})`);
    }
  }
}

export { checkSkills, checkAlwaysOnInvariantParity, checkRules, checkKnowledgeSync, checkKnowledgeHostConstraints, buildSkillsIndex, checkSkillsIndex, checkSkillTriggerCollisions };
