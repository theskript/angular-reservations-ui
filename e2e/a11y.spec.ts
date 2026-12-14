import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, holdSlot, slotButton, statusRegion, test } from './fixtures';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return results.violations;
}

test('the main page has no axe violations', async ({ page }) => {
  await page.goto('/');
  await expect(slotButton(page, 9)).toBeEnabled();

  expect(await violations(page)).toEqual([]);
});

test('the form error state has no axe violations', async ({ page }) => {
  await page.goto('/');
  await expect(slotButton(page, 9)).toBeEnabled();
  await page.getByRole('button', { name: 'Hold this slot' }).click();
  await expect(page.getByRole('alert')).toBeVisible();

  expect(await violations(page)).toEqual([]);
});

test('the service error state has no axe violations', async ({ page, api }) => {
  api.abortNextCreate = 'before';
  await page.goto('/');
  await holdSlot(page, 9);
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();

  expect(await violations(page)).toEqual([]);
});

test('the page with a hold present has no axe violations', async ({ page }) => {
  await page.goto('/');
  await holdSlot(page, 9);
  await expect(statusRegion(page)).toContainText('Slot held');
  await expect(page.getByRole('button', { name: /^Confirm hold for/ })).toBeEnabled();

  expect(await violations(page)).toEqual([]);
});
