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

function checkPlugins() {
  const directories = fs.readdirSync(pluginRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const directory of directories) {
    const manifestPath = path.join(pluginRoot, directory, 'plugin.json');
    if (!fs.existsSync(manifestPath)) {
      fail(`missing plugin manifest: ${manifestPath}`);
      continue;
    }
    const manifest = parseJson(manifestPath);
    if (manifest) {
      if (manifest.name !== directory) fail(`${manifestPath}: name does not match folder`);
      if (typeof manifest.version !== 'string' || !SEMVER.test(manifest.version)) {
        fail(`${manifestPath}: version missing or not semver (got ${JSON.stringify(manifest.version)})`);
      }
      if (typeof manifest.description !== 'string' || !manifest.description.trim()) {
        fail(`${manifestPath}: description missing or empty`);
      }
      if (!Array.isArray(manifest.keywords) || manifest.keywords.length === 0) {
        fail(`${manifestPath}: keywords missing or empty array`);
      } else {
        const seen = new Set();
        const duplicates = new Set();
        for (const keyword of manifest.keywords) {
          if (seen.has(keyword)) duplicates.add(keyword);
          seen.add(keyword);
        }
        for (const keyword of duplicates) fail(`${manifestPath}: duplicate keyword ${JSON.stringify(keyword)}`);
      }
    }
    counts.plugins += 1;
  }
}

function checkGuideReferences() {
  const directories = fs.readdirSync(pluginRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const directory of directories) {
    const pluginDirectory = path.join(pluginRoot, directory);
    const readmePath = path.join(pluginDirectory, 'README.md');
    const guidePath = path.join(pluginDirectory, 'GUIDE.md');
    if (!fs.existsSync(readmePath)) continue;
    const lines = read(readmePath).split(/\r?\n/);

    if (fs.existsSync(guidePath)) {
      counts.guides += 1;
      const text = lines.join('\n');
      if (/\bno guides?\b/i.test(text) || /without (?:any )?guides?\b/i.test(text)) {
        fail(`${readmePath}: claims no guides but ${guidePath} exists`);
      }
    }

    const guidesSection = lines.findIndex((line) => /^##\s+Guides?\s*$/i.test(line));
    if (guidesSection < 0) {
      if (fs.existsSync(guidePath)) fail(`${readmePath}: has GUIDE.md but no ## Guides section listing it`);
      continue;
    }
    const section = [];
    for (let index = guidesSection + 1; index < lines.length && !/^##\s/.test(lines[index]); index += 1) {
      section.push(lines[index]);
    }
    const referenced = [];
    for (const line of section) {
      for (const match of line.matchAll(/([\w./-]*GUIDE\.md)\b/gi)) referenced.push(match[1]);
    }
    for (const ref of referenced) {
      counts.guideRefs += 1;
      if (!fs.existsSync(path.resolve(pluginDirectory, ref))) {
        fail(`${readmePath}: Guides section references missing file ${ref}`);
      }
    }
    if (fs.existsSync(guidePath) && !referenced.some((ref) => path.resolve(pluginDirectory, ref) === guidePath)) {
      fail(`${readmePath}: has a Guides section but does not list ${guidePath}`);
    }
  }
}

function checkRepoPathReferences() {
  const files = walk(root, (file) => (file.endsWith('.md') || (file.endsWith('.toml') && file.includes(`${path.sep}agents${path.sep}`)))
    && !file.includes('node_modules') && !file.includes(`${path.sep}.git${path.sep}`));
  for (const file of files) {
    const text = read(file);
    for (const match of text.matchAll(/(?<![\w-])(?:\.\/)?((?:tests|docs|scripts|\.vibe|\.k6|\.github)\/[A-Za-z0-9_./-]+)/g)) {
      const ref = match[1];
      if (!/\.[a-z0-9]+$/i.test(ref)) continue; // only file-like references, not directories
      if (fs.existsSync(path.join(root, ref))) continue;
      const topDir = path.join(root, ref.split('/')[0]);
      if (!fs.existsSync(topDir)) continue;
      const refStem = scriptStem(ref);
      const moved = walk(topDir, (candidate) => {
        if (path.basename(candidate) === path.basename(ref)) return true;
        const candidateStem = scriptStem(candidate);
        return refStem !== null && candidateStem !== null && candidateStem === refStem;
      });
      if (moved.length) {
        fail(`${file}: references ${ref}, but that file lives at ${path.relative(root, moved[0])} — stale path, update the reference`);
      }
    }
  }
}

function checkGeneratedArtifacts() {
  const markers = walk(pluginRoot, (file) => file.endsWith('.vibe-generated'));
  if (markers.length) fail(`found ${markers.length} stale .vibe-generated markers`);
  for (const file of walk(pluginRoot, (file) => file.endsWith('README.md'))) {
    if (read(file).includes('Generated by scripts/build.js')) fail(`${file}: stale generated header`);
  }
}

function checkResources() {
  for (const file of walk(pluginRoot, (file) => file.endsWith('SKILL.md'))) {
    const lines = read(file).split(/\r?\n/);
    const start = lines.findIndex((line) => line.trim() === '## Resource Map');
    if (start < 0) continue;
    const section = [];
    for (let index = start + 1; index < lines.length && !lines[index].startsWith('## '); index += 1) {
      section.push(lines[index]);
    }
    for (const line of section) {
      for (const match of line.matchAll(/`([^`]+)`/g)) {
        const ref = match[1].split('#')[0].trim();
        if (!ref || /^https?:/.test(ref)) continue;
        if (!ref.includes('/') && !/\.(md|json|toml|yaml|yml|js|cjs|ts)$/.test(ref)) continue;
        counts.resourceRefs += 1;
        const candidates = [path.resolve(path.dirname(file), ref), path.resolve(root, ref)];
        if (!candidates.some((candidate) => fs.existsSync(candidate))) fail(`${file}: unresolved resource ${ref}`);
      }
    }
  }
}

export { checkPlugins, checkGuideReferences, checkRepoPathReferences, checkGeneratedArtifacts, checkResources };
