import { expect, holdSlot, slotButton, statusRegion, test } from './fixtures';

test('no request leaves the app origin and data requests go to /api only', async ({ page }) => {
  const seen: { url: string; type: string }[] = [];
  page.on('request', (request) => seen.push({ url: request.url(), type: request.resourceType() }));

  await page.goto('/');
  await expect(slotButton(page, 9)).toBeEnabled();
  await holdSlot(page, 9);
  await expect(statusRegion(page)).toContainText('Slot held');

  const origin = new URL(page.url()).origin;
  const web = seen.filter((entry) => /^https?:/.test(entry.url));
  expect(web.filter((entry) => new URL(entry.url).origin !== origin)).toEqual([]);

  const data = web.filter((entry) => entry.type === 'fetch' || entry.type === 'xhr');
  expect(data.length).toBeGreaterThan(0);
  expect(data.filter((entry) => !new URL(entry.url).pathname.startsWith('/api/'))).toEqual([]);
});
