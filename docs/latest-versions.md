# Latest Library Versions — grudzień 2026

Referencja najnowszych stabilnych wersji kluczowych bibliotek i narzędzi JS/TS.
Aktualizacja: 2026-12-31. Źródło: npm registry, GitHub releases.

> Zasada projektu: w `.vibe/config.toml` pinujemy dokładne wersje (bez `^`, bez `@latest`). Ta tabela pokazuje co jest aktualne — zanim zrobisz bump, uruchom `node scripts/validate.mjs`.

> Automatyczna aktualizacja bibliotek w projektach TS/JS: użyj `npm-check-updates` (`ncu` 23.x) — skrypty `deps:check` / `deps:upgrade` / `deps:upgrade:minor` w `package.json`, opisane w skillu `static-code-analysis-typescript`.

## Runtime & język

| Narzędzie | Najnowsza | Uwagi |
|---|---|---|
| Node.js LTS | **26.15.1** | Node 26 to Active LTS (od maja 2026). Node 24 = Maintenance LTS. |
| TypeScript | **7.1.2** | TS 6.0 (marzec 2026) to bridge do TS 7.0 (nowy codebase w Go). Dla większości projektów 5.9.x też OK. |
| k6 | **2.4.0** | `k6 x mcp` wymaga v0.50.0+. Mamy zainstalowane lokalnie. |

## Lint / format / build

| Narzędzie | Najnowsza | Uwagi |
|---|---|---|
| **Biome** (`@biomejs/biome`) | **2.6.12** | Domyślny linter+formatter w tym projekcie. Jeden binary, jeden `biome.json`. |
| ESLint | 10.17.0 | Tylko gdy potrzebujesz niszowych pluginów których nie ma w Biome. |
| Prettier | 3.10.3 | Niepotrzebny gdy używasz Biome. |
| esbuild | 0.28.2 | Szybki bundler, używany przez Vite/Playwright/k6. |
| tsx | 4.23.18 | Uruchamia `.ts` bezpośrednio (`tsx script.ts`). |
| Vite | 8.4.6 | |

## Testowanie

| Narzędzie | Najnowsza | Uwagi |
|---|---|---|
| **Playwright** (`@playwright/test`) | **1.66.1** | E2E + API testing. Docker image: `mcr.microsoft.com/playwright:v1.66.1-noble`. |
| **@playwright/mcp** | **0.0.88** | Zpinowane w `.vibe/config.toml` — już najnowsze. |
| Vitest | 5.1.2 | Unit/integration test runner. |
| Jest | 30.5.2 | |
| Mocha | 12.0.3 | |
| Cypress | 16.6.0 | Alternatywa dla Playwright E2E. |
| @testing-library/react | 16.3.3 | |
| MSW | 3.0.13 | Mockowanie HTTP w testach. |
| Puppeteer | 26.3.0 | |
| happy-dom | 21.0.4 | Szybszy zamiennik jsdom. |
| jsdom | 31.3.0 | |

## MCP & DevTools

| Narzędzie | Najnowsza | Uwagi |
|---|---|---|
| **chrome-devtools-mcp** | **1.17.0** | Zpinowane w `.vibe/config.toml` — już najnowsze. |

## HTTP & API

| Narzędzie | Najnowsza | Uwagi |
|---|---|---|
| axios | 1.23.0 | |
| undici | 8.14.1 | HTTP client wbudowany w Node.js. |
| express | 5.3.0 | Express 5 to oficjalny stable. |
| fastify | 5.12.10 | Szybszy od express. |
| hono | 5.0.6 | Edge-ready, lekki. |
| zod | 4.6.7 | Walidacja schematów (v4 = nowy API). |

## Typy & config

| Narzędzie | Najnowsza | Uwagi |
|---|---|---|
| @types/node | 26.6.12 | Dopasowane do Node 26. |
| @types/react | 19.3.4 | |
| @types/express | 5.0.6 | Dla express 5. |
| @types/k6 | 2.4.1 | Do TypeScriptowych skryptów k6. |
| @tsconfig/node26 | 26.0.2 | Baseline tsconfig dla Node 26. |
| @dotenvx/dotenvx | 2.38.2 | Szyfrowane env vars. |

## Bazy danych & ORM

| Narzędzie | Najnowsza | Uwagi |
|---|---|---|
| drizzle-orm | 0.45.4 | Type-safe SQL ORM. |
| @prisma/client | 7.10.1 | Prisma 7. |

## Frameworki frontend

| Narzędzie | Najnowsza | Uwagi |
|---|---|---|
| React | 19.3.1 | |
| Next.js | 16.5.3 | App Router domyślny. |
| Vue | 3.5.48 | |
| Svelte | 5.63.0 | Svelte 5 = runes mode. |

## Opcjonalny toolchain CLI QA (API, Security, A11y)

Lekkie narzędzia CLI działające zarówno lokalnie, jak i w subagentach Vibe (w przeciwieństwie do MCP, których nazwani subagenci nie dziedziczą — zob. `docs/vibe-compat.md`). Aktualne wersje z rejestrów sprawdzisz komendą `node scripts/check-versions.mjs`.

| Narzędzie | Źródło | Zastosowanie w projekcie |
|---|---|---|
| **oasdiff** | GitHub `oasdiff/oasdiff` | Deterministyczne wykrywanie breaking changes w OpenAPI (`testing-api-contracts`, `scope-change-gate`). |
| **osv-scanner** | GitHub `google/osv-scanner` | Skanowanie podatności w lockfile'ach — domyka OWASP A03:2025 (`testing-application-security`). |
| **schemathesis** | PyPI `schemathesis` | Property-based / fuzz testing API z OpenAPI i GraphQL (`testing-api-contracts`, `testing-non-rest-apis`). |
| **gitleaks** | GitHub `gitleaks/gitleaks` | Skanowanie sekretów w diffach i historii git (`handling-sensitive-test-data`). |
| **@axe-core/playwright** | npm `@axe-core/playwright` | Zautomatyzowane audyty WCAG 2.2 AA w Playwright (`auditing-accessibility`, `tests/a11y/templates/`). |

## Projekt qa-testers — co mamy zpinowane

| Narzędzie | W projekcie | Najnowsza | Status |
|---|---|---|---|
| @playwright/mcp | 0.0.88 | 0.0.88 | ✅ aktualne |
| chrome-devtools-mcp | 1.17.0 | 1.17.0 | ✅ aktualne |
| Node.js (CI) | 26.15.1 | 26.15.1 | ✅ aktualne |
| k6 (CI + lokalnie) | 2.4.0 | 2.4.0 | ✅ aktualne |
