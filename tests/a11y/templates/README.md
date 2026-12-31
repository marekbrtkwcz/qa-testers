# Accessibility (a11y) test templates (Playwright + axe-core)

Ready-to-use TypeScript starting points for automated WCAG 2.2 AA accessibility checks using Playwright Test and `@axe-core/playwright`.

| Template | Scope | Use when |
| --- | --- | --- |
| `wcag-aa-page.spec.ts` | Single page / template scan | Baseline WCAG 2.1/2.2 AA regression check on key routes |
| `wcag-aa-flow.spec.ts` | Multi-step interactive flow | Verifying dynamic states (modals, validation errors, focus management) |

## TypeScript check

```bash
cd tests/a11y
npm install --no-save typescript @types/node @playwright/test @axe-core/playwright
npx tsc --noEmit -p tsconfig.json
```

## Running

Copy a template into your target project's Playwright suite (where `@playwright/test` and `@axe-core/playwright` are installed) and set `BASE_URL`:

```bash
BASE_URL=http://localhost:3000 npx playwright test wcag-aa-page.spec.ts
```

Automated axe-core passes catch roughly 30–50% of WCAG issues; pair them with the manual keyboard and screen-reader checklist in the `auditing-accessibility` skill.
