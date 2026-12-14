import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { FakeApi } from './fakeApi';

export const test = base.extend<{ api: FakeApi }>({
  api: [
    async ({ page }, use) => {
      const api = new FakeApi();
      await api.install(page);
      await use(api);
    },
    { auto: true },
  ],
});

export { expect };

export function tomorrow(now: number = Date.now()): string {
  return new Date(now + 86_400_000).toISOString().slice(0, 10);
}

export function slotStart(date: string, hour: number): string {
  return `${date}T${String(hour).padStart(2, '0')}:00:00Z`;
}

export function slotButton(page: Page, hour: number): Locator {
  const from = String(hour).padStart(2, '0');
  const to = String(hour + 1).padStart(2, '0');
  return page.getByRole('button', { name: new RegExp(`^${from}:00 to ${to}:00 UTC`) });
}

export async function fillDetails(page: Page, name = 'Sam Rivera', email = 'sam@example.com'): Promise<void> {
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Email', { exact: true }).fill(email);
}

export async function holdSlot(page: Page, hour: number): Promise<void> {
  await slotButton(page, hour).click();
  await fillDetails(page);
  await page.getByRole('button', { name: 'Hold this slot' }).click();
}

export function statusRegion(page: Page): Locator {
  return page.getByRole('status');
}

export function holdsRegion(page: Page): Locator {
  return page.getByRole('region', { name: 'Your holds' });
}

export async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let presses = 0; presses < 40; presses += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) {
      return;
    }
  }
  throw new Error('The target was not reached with the Tab key.');
}
