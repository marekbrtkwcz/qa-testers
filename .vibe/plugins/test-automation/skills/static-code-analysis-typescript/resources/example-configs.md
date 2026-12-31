# Example Configs — Static Code Analysis with Biome

Baseline snippets for Node.js + TypeScript repositories using Biome as the single linter/formatter/import-sorter.

> Install latest stable versions (`npm install -D <package>`) and pin via `package-lock.json`.

## `biome.json`

One config file replaces ESLint config + Prettier config + import-sort plugin.

```jsonc
{
  "$schema": "https://biomejs.dev/schemas/2.6.12/schema.json",
  "files": {
    "includes": ["**", "!package-lock.json", "!playwright-report/**", "!test-results/**", "!dist/**", "!coverage/**"]
  },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineWidth": 100
  },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true,
      "suspicious": { "noExplicitAny": "warn" },
      "style": { "useConst": "error" },
      "correctness": { "noUnusedVariables": "error" }
    }
  },
  "javascript": {
    "formatter": {
      "semicolons": "always",
      "quoteStyle": "single",
      "trailingCommas": "all"
    }
  },
  "json": { "formatter": { "enabled": true } },
  "assist": { "enabled": true, "actions": { "source": { "organizeImports": "on" } } }
}
```

## `package.json` quality section

```json
{
  "scripts": {
    "check": "biome check --write . && npm run tsc:check",
    "check:ci": "biome check --error-on-warnings . && npm run tsc:check",
    "lint": "biome lint --error-on-warnings .",
    "format": "biome format --write .",
    "format:check": "biome format .",
    "tsc:check": "tsc --noEmit",
    "lint-staged": "lint-staged",
    "deps:check": "ncu",
    "deps:upgrade": "ncu -u && npm install",
    "deps:upgrade:minor": "ncu -u --target minor && npm install",
    "deps:upgrade:patch": "ncu -u --target patch && npm install",
    "deps:upgrade:interactive": "ncu -u -i"
  },
  "engines": { "node": ">=26" },
  "lint-staged": {
    "*.{ts,tsx,js,jsx,mjs,cjs,json}": ["biome check --write --no-errors-on-unmatched"]
  },
  "devDependencies": {
    "@biomejs/biome": "^2.6.12",
    "typescript": "^5.9.0",
    "husky": "^9.0.0",
    "lint-staged": "^17.0.0",
    "npm-check-updates": "^23.0.0"
  }
}
```

Version notes (npm registry, checked 2026-12-31): Node 26 is Active LTS — use `"node": ">=24"` only when Maintenance LTS must be supported; Biome 2.6.12 is current; TypeScript 7.1.2 is newest (TS 7 = new Go codebase, 6.0 was the bridge) but 5.9.x remains fine for most projects; lint-staged is on 17.x.

## Dependency updates (npm-check-updates)

```json
// .ncurc.json — persistent ncu config
{
  "target": "minor",
  "reject": ["nodemon"]
}
```

```bash
npm run deps:check              # list outdated
npm run deps:upgrade:minor      # safe bumps only
npm run deps:upgrade            # full upgrade + install
npm run deps:upgrade:interactive  # pick each one
ncu -u -f "typescript @types/*"  # only TS-related
```

| Script | Purpose | Mutates? | CI? |
| --- | --- | --- | --- |
| `check` | Local: biome fix + tsc | Yes | No |
| `check:ci` | CI: biome check --error-on-warnings + tsc | No | Yes |
| `lint` | biome lint --error-on-warnings | No | Yes |
| `format` | biome format --write | Yes | No |
| `format:check` | biome format check | No | Yes |
| `tsc:check` | tsc --noEmit | No | Yes |

## `.husky/pre-commit`

```sh
npx lint-staged
```

For larger repos, add `npm run tsc:check` to `.husky/pre-push` instead.

## `tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "baseUrl": "."
  }
}
```

- `module: "ESNext"` + `moduleResolution: "bundler"` — correct for ESM projects processed by a bundler/test runner (Playwright uses esbuild internally).
- `noEmit: true` — tsc is type-check only; Biome handles any transpilation needs.

## `.vscode/settings.json`

```json
{
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "biomejs.biome",
  "editor.codeActionsOnSave": {
    "source.organizeImports.biome": "explicit",
    "source.fixAll.biome": "explicit"
  },
  "typescript.preferences.importModuleSpecifier": "non-relative"
}
```

Do NOT add `source.organizeImports` (the built-in TS one) — it conflicts with Biome's organizeImports.

## `.vscode/extensions.json`

```json
{
  "recommendations": [
    "biomejs.biome",
    "ms-playwright.playwright",
    "streetsidesoftware.code-spell-checker"
  ]
}
```

## CI workflow — integrated (preferred)

```yaml
jobs:
  quality:
    name: Biome + Type Check
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version-file: package.json
          cache: npm
      - run: npm ci
      - run: npm run check:ci

  test:
    needs: quality
    # ... existing test job ...
```

## CI workflow — standalone (fallback only)

```yaml
name: Quality Gate
on:
  push: { branches: [main] }
  pull_request: { branches: [main] }
permissions:
  contents: read
jobs:
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version-file: package.json
          cache: npm
      - run: npm ci
      - run: npm run check:ci
```

## Migrating from ESLint + Prettier

```bash
npx @biomejs/biome migrate eslint    # reads eslint.config.* → biome.json
npx @biomejs/biome migrate prettier  # reads .prettierrc* → biome.json formatter
npm uninstall eslint prettier eslint-config-prettier eslint-plugin-prettier \
  eslint-plugin-simple-import-sort @trivago/prettier-plugin-sort-imports \
  @ianvs/prettier-plugin-sort-imports @eslint/js typescript-eslint globals 2>/dev/null
npx biome check --write .   # normalize whole repo once
```
