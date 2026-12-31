import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const ROUTES = ['/', '/login', '/pricing'] as const;

function formatViolations(
  violations: Awaited<ReturnType<AxeBuilder['analyze']>>['violations'],
): string {
  return violations
    .map((v) => {
      const targets = v.nodes
        .map((n) => n.target.join(' '))
        .slice(0, 5)
        .join(', ');
      return `[${v.impact ?? 'unknown'}] ${v.id}: ${v.help} (${v.nodes.length} node(s): ${targets})`;
    })
    .join('\n');
}

test.describe('WCAG 2.2 AA page-level accessibility', () => {
  for (const route of ROUTES) {
    test(`route ${route} has zero WCAG AA violations`, async ({ page }) => {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('main, [role="main"]').first()).toBeVisible();

      const results = await new AxeBuilder({ page })
        .withTags(WCAG_TAGS)
        .analyze();

      expect(
        results.violations,
        `WCAG AA violations on ${route}:\n${formatViolations(results.violations)}`,
      ).toEqual([]);
    });
  }
});
