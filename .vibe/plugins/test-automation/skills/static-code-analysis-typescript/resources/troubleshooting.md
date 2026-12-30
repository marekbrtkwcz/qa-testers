# Troubleshooting — Biome + TypeScript Static Analysis

## `source.organizeImports` conflicts with Biome

**Symptom:** Imports re-order on every save, causing unstaged changes.
**Cause:** VS Code's built-in `source.organizeImports` conflicts with Biome's `organizeImports`.
**Fix:** Remove `"source.organizeImports"` from `.vscode/settings.json`. Use only `"source.organizeImports.biome": "explicit"` in `codeActionsOnSave`.

## Biome check fails after migration from ESLint

**Symptom:** Many lint/format errors after running `biome migrate eslint`.
**Cause:** Rule names and severities differ between ESLint and Biome.
**Fix:** Run `npx biome check --write .` once to auto-fix what Biome can, review the remaining diff, adjust `biome.json` rules to match your previous policy, and commit the normalization separately.

## `check:ci` passes locally but fails in CI

**Symptom:** `biome check .` green locally, red in CI.
**Cause:** Different Biome versions (local global vs pinned in package.json), or uncommitted `biome.json` changes.
**Fix:** Always run via `npm run check:ci` (uses the local `node_modules` binary). Commit `biome.json`. Ensure `package-lock.json` is committed.

## `tsc:check` fails but Biome passes

**Symptom:** Type errors in `tsc --noEmit` that Biome's linter doesn't catch.
**Cause:** Biome's linter is not a full type checker — it catches syntax and common issues, but not all type errors.
**Fix:** Both checks are required. `biome check` for lint/format/imports, `tsc --noEmit` for types. Never drop `tsc:check`.

## Pre-commit hook is slow

**Symptom:** Commits take too long because `tsc:check` runs on every commit.
**Fix:** Move `tsc:check` from `pre-commit` to `pre-push`, or rely on CI for type checking. Keep `lint-staged` (Biome on staged files only) in `pre-commit` — it's fast.

## Biome reports errors in generated files

**Symptom:** `playwright-report/`, `test-results/`, or `dist/` show lint errors.
**Fix:** Add them to `files.includes` in `biome.json` with `!` prefix: `"!playwright-report/**"`, `"!test-results/**"`, `"!dist/**"`.

## `biome check --write` doesn't fix an error

**Symptom:** Some diagnostics persist after `--write`.
**Cause:** Not all rules are auto-fixable (e.g. `noExplicitAny` requires a code change).
**Fix:** Read the diagnostic message — it names the rule and the file:line. Fix manually, or disable the rule in `biome.json` if it doesn't fit the project.
