---
name: static-code-analysis-typescript
description: 'Creates, reviews, and modernizes static code analysis setups for Node.js and TypeScript repositories using Biome (linter + formatter + import sorter in one tool), tsconfig, Husky, lint-staged, package.json quality scripts, and CI quality gates. Use when setting up or auditing linting, formatting, type-checking, commit hooks, or GitHub Actions quality checks in a TypeScript project.'
argument-hint: 'Repository type, current tooling, and target quality gate'
user-invocable: true
disable-model-invocation: false
---

# Static Code Analysis for TypeScript Projects

Use this skill when you need to create, review, fix, or modernize static code analysis in a Node.js + TypeScript repository.

The default toolchain is **[Biome](https://biomejs.dev/)** — a single Rust binary that handles linting, formatting, and import sorting. One dependency, one config file (`biome.json`), 10–100x faster than the ESLint+Prettier stack.

It is designed for repositories that use:

- `@biomejs/biome` (linter + formatter + import sorter)
- `typescript` + `tsconfig.json` (type checking only, `noEmit`)
- `husky` (git hooks)
- `lint-staged` (staged-file checks)
- `package.json` scripts
- CI quality gates (GitHub Actions)

## When to Use

- "set up static analysis for TypeScript"
- "add Biome to this project"
- "review our biome, tsc, husky, or lint-staged setup"
- "fix package.json scripts for code quality"
- "prepare CI checks for linting and type checking"
- "audit whether this repo follows current best practices"
- "add a CI quality gate workflow"
- "migrate from ESLint/Prettier to Biome"

## Goals

A setup that is:

- explicit and reproducible
- CI-friendly
- fast enough for local development (Biome is ~0.2s on large repos)
- strict enough to catch issues early
- understandable from `package.json`, `README.md`, and `biome.json`
- portable across Playwright, Vitest, and general TypeScript projects

## Recommended Outcome

- `biome.json` with recommended rules, formatter, and import sorting (Biome 2.x `assist`)
- strict `tsconfig.json` with `noEmit: true`
- `husky` + `lint-staged` running `biome check --write` on staged files
- CI commands that do not mutate files (`biome check --error-on-warnings .`)
- explicit Node version in `package.json#engines`
- a CI quality gate (integrated into an existing workflow when one exists)

Baseline files live in `./resources/example-configs.md`.

## Dependency updates with npm-check-updates

Use [`npm-check-updates`](https://www.npmjs.com/package/npm-check-updates) (`ncu`, latest 23.x) to find and apply dependency upgrades in TS/JS projects.

### package.json scripts (add these)

```json
{
  "scripts": {
    "deps:check": "ncu",
    "deps:upgrade": "ncu -u && npm install",
    "deps:upgrade:patch": "ncu -u --target patch && npm install",
    "deps:upgrade:minor": "ncu -u --target minor && npm install",
    "deps:upgrade:interactive": "ncu -u -i",
    "deps:upgrade:filter": "ncu -u -f"
  }
}
```

| Script | What it does |
| --- | --- |
| `deps:check` | Lists outdated packages (non-mutating, safe for CI) |
| `deps:upgrade` | Upgrades everything to latest (including majors beyond the current range), then installs; use `--target minor` / `--target patch` to stay within range |
| `deps:upgrade:patch` / `:minor` | Only patch/minor bumps (safer) |
| `deps:upgrade:interactive` | Interactive picker — choose each upgrade one by one |
| `deps:upgrade:filter` | Upgrade only specific packages: `npm run deps:upgrade:filter -- typescript @types/node` |

### Workflow

1. `npm run deps:check` — see what's outdated and by how much (patch/minor/major color-coded).
2. Prefer incremental upgrades: `npm run deps:upgrade:minor` first, run tests, then `deps:upgrade` for majors.
3. For major bumps, go one at a time: `ncu -u -f react && npm install && npm run check:ci && npm test` — catches breaking changes early.
4. Commit `package.json` + `package-lock.json` together in a dedicated "chore(deps): bump X" commit.

### Advanced options

```bash
ncu -u --reject "nodemon"              # exclude a package
ncu -u -f "/^@types\/.*/"              # only @types/* packages
ncu -u --target newest                  # include pre-releases
ncu --format group                      # group by dependency type (deps vs devDeps)
ncu --packageFile packages/app/package.json  # monorepo: target specific package
```

### Persistent config (`.ncurc.json`)

```json
{
  "target": "minor",
  "reject": ["nodemon", "webpack"],
  "filterResults": true
}
```

### CI gate (fail when deps are outdated)

```yaml
- name: Check for outdated dependencies
  run: npx npm-check-updates --target patch --errorLevel 2
  # --errorLevel 2 makes ncu exit 1 when updates are available;
  # without it ncu exits 0 even with outdated deps, so the gate never fails
```

Or as a weekly scheduled workflow that opens a PR with upgrades (Dependabot alternative).

## Procedure

### 1. Inspect the existing setup

Check at least these files when they exist:

- `package.json`
- `biome.json` (or legacy `eslint.config.*` / `.prettierrc*` to migrate)
- `tsconfig.json`
- `.husky/*`
- `.github/workflows/*`
- `.vscode/settings.json`
- `README.md`

Identify what tools are installed, whether `tsc` is a real gate, and whether CI matches local hooks.

### 2. Install Biome and remove legacy tools

```bash
npm install -D @biomejs/biome typescript
# If migrating from ESLint/Prettier:
npx @biomejs/biome migrate eslint   # imports eslint rules into biome.json
npx @biomejs/biome migrate prettier # merges prettier formatting settings
npm uninstall eslint prettier eslint-config-prettier eslint-plugin-* @trivago/prettier-plugin-sort-imports @ianvs/prettier-plugin-sort-imports 2>/dev/null
```

### 3. Configure `biome.json`

Use the baseline in `./resources/example-configs.md`. Key points:

- `formatter`: enabled, 2-space indent, single quotes, semicolons, trailing commas
- `linter.rules.recommended`: true (plus `suspicious.noExplicitAny: warn`, `style.useConst: error`)
- `assist.actions.source.organizeImports`: "on" (Biome 2.x; replaces all import-sorting plugins — the Biome 1.x key `organizeImports.enabled` is rejected by Biome 2.x as an unknown key)
- `files.includes`: ignore generated artifacts (`playwright-report/**`, `test-results/**`, `dist/**`, `package-lock.json`)
- Playwright artifacts should always be ignored

### 4. Normalize `package.json` scripts

- `check` → `biome check --write .` (local, mutating)
- `check:ci` → `biome check --error-on-warnings .` (CI, non-mutating)
- `lint` → `biome lint --error-on-warnings .`
- `format` → `biome format --write .`
- `format:check` → `biome format .`
- `tsc:check` → `tsc --noEmit`

CI must only use non-mutating commands (`check:ci`, `lint`, `format:check`, `tsc:check`).

### 5. Validate `tsconfig.json`

- `strict: true`
- `module: "ESNext"` + `moduleResolution: "bundler"` for ESM projects with no emit
- `noEmit: true` (tsc is type-check only; Biome lints and formats but does not transpile, so nothing emits)
- Add `typescript` directly to `devDependencies` when `tsc` is invoked from scripts

### 6. Set up Husky + lint-staged

```bash
npm install -D husky lint-staged
npx husky init
```

```json
// package.json
{
  "lint-staged": {
    "*.{ts,tsx,js,jsx,mjs,cjs,json}": ["biome check --write --no-errors-on-unmatched"]
  }
}
```

```bash
# .husky/pre-commit
npx lint-staged
```

If full `tsc:check` is too slow for pre-commit, move it to `pre-push` or CI.

### 7. Define CI quality gates

Minimal CI quality job:

1. `npm ci`
2. `npm run check:ci`
3. `npm run tsc:check`

**Add to an existing workflow first.** Search `.github/workflows/` for any existing pipeline; add a `quality` job there with `needs: quality` on test jobs. Only create a standalone workflow if none exists. Example in `./resources/example-configs.md`.

CI principles: non-mutating only, `permissions: contents: read`, cache npm, match Node to `engines.node`.

### 8. VS Code settings

```json
// .vscode/settings.json
{
  "editor.defaultFormatter": "biomejs.biome",
  "editor.formatOnSave": true,
  "editor.codeActionsOnSave": {
    "source.organizeImports.biome": "explicit",
    "source.fixAll.biome": "explicit"
  }
}
```

Install the Biome VS Code extension (`biomejs.biome`). Do NOT use `source.organizeImports` (the built-in TS one) — it conflicts with Biome's organizeImports.

### 9. Update documentation

Document in `README.md`: required Node version, what each script does, that Biome handles lint+format+imports, what Husky runs, what CI runs, and what `biome.json` ignores.

### 10. Verify and report

```bash
npm run check:ci    # biome check --error-on-warnings . — must pass
npm run tsc:check   # tsc --noEmit — must pass
```

Report separately: config problems, dependency problems, code-quality violations.

## Decision Rules

- **Always use Biome** for lint + format + imports — one tool, one config, no plugin juggling.
- **Add `typescript` directly** when `tsc` is invoked from `package.json`.
- **Add `engines.node`** when tools require a newer Node version.
- **`lint-staged` + Husky** for fast local feedback on staged files only.
- **CI is the authoritative gate** — never rely solely on local hooks (`--no-verify` bypasses them).
- **Ignore generated artifacts** in `biome.json` (`playwright-report/`, `test-results/`, `dist/`).

## Quick Setup from Scratch

```bash
npm init -y
npm install -D @playwright/test typescript @biomejs/biome husky lint-staged
npx biome init
# edit biome.json and package.json using ./resources/example-configs.md
npx husky init
# add lint-staged config and .husky/pre-commit
npm run check:ci && npm run tsc:check   # verify
```

## Completion Checklist

- [ ] `biome.json` exists with recommended rules, formatter, import sorting (assist)
- [ ] No ESLint/Prettier dependencies remain (or migration is documented)
- [ ] `check` (mutating) and `check:ci` (non-mutating) scripts exist
- [ ] `tsc:check` passes, `typescript` is a direct devDependency
- [ ] `lint-staged` runs `biome check --write` on staged files via Husky
- [ ] CI quality job exists (integrated into existing workflow or standalone)
- [ ] `.vscode/settings.json` uses Biome as formatter, no conflicting organizeImports
- [ ] `engines.node` declared in `package.json`
- [ ] README documents the setup
- [ ] `npm run check:ci` and `npm run tsc:check` both pass

## Resource Map

- `./resources/example-configs.md` - baseline biome.json, package.json scripts, tsconfig, Husky, lint-staged, VS Code, CI workflow
- `./resources/troubleshooting.md` - symptoms, causes, and fixes for common setup problems

## Related Skills

- `code-review-advanced` - when the static-analysis audit should be paired with a code-level review
- `tech-debt-analysis` - when lint/type findings should feed a broader debt assessment
- `creating-instructions` - when the resulting conventions should become instruction files

## Definition of Done

- Biome is the only linter/formatter (no ESLint/Prettier)
- `check:ci` and `tsc:check` pass
- Husky + lint-staged wired to Biome
- CI quality gate exists
- Docs match the actual setup

## Example prompts

- `/static-code-analysis-typescript set up Biome for this TypeScript repo`
- `/static-code-analysis-typescript migrate from ESLint+Prettier to Biome`
- `/static-code-analysis-typescript review our biome, tsc, husky, lint-staged setup`
- `/static-code-analysis-typescript add a CI quality gate with biome check and tsc --noEmit`
