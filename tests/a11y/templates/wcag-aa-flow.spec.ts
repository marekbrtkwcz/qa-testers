import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function assertWcagClean(
  page: Page,
  stepName: string,
  options?: { exclude?: string[] },
): Promise<void> {
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
  for (const selector of options?.exclude ?? []) {
    builder = builder.exclude(selector);
  }
  const results = await builder.analyze();
  const details = results.violations
    .map((v) => `[${v.impact ?? 'unknown'}] ${v.id}: ${v.help} (${v.nodes.length} node(s))`)
    .join('\n');
  expect(results.violations, `WCAG AA violations at "${stepName}":\n${details}`).toEqual([]);
}

test('interactive form and dialog flow stays WCAG 2.2 AA compliant', async ({ page }) => {
  await page.goto(`${BASE_URL}/contact`, { waitUntil: 'domcontentloaded' });
  const submitButton = page.getByRole('button', { name: /submit|send/i });
  await expect(submitButton).toBeVisible();
  await assertWcagClean(page, 'initial form load');

  // Trigger validation errors and verify accessible error announcements
  await submitButton.click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await assertWcagClean(page, 'form validation error state');

  // Open a modal dialog and verify keyboard focus + accessibility inside dialog
  const openModalButton = page.getByRole('button', { name: /help|privacy/i });
  await openModalButton.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const activeDialog = document.querySelector('[role="dialog"]');
    return activeDialog?.contains(document.activeElement) ?? false;
  })).toBe(true);
  await assertWcagClean(page, 'open dialog state');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(openModalButton).toBeFocused();
});
