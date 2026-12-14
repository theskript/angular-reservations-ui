import { expect, holdSlot, holdsRegion, slotButton, slotStart, statusRegion, tabTo, test, tomorrow } from './fixtures';

test('holds a slot and lists it under Your holds', async ({ page, api }) => {
  await page.goto('/');
  await expect(slotButton(page, 9)).toBeEnabled();
  await holdSlot(page, 9);

  await expect(statusRegion(page)).toContainText('Slot held for Sam Rivera');
  await expect(holdsRegion(page)).toContainText('Held');
  await expect(holdsRegion(page)).toContainText('left');
  await expect(slotButton(page, 9)).toBeDisabled();
  expect(api.reservations).toHaveLength(1);
  expect(api.reservations[0]?.customer_ref).toBe('sam@example.com');
});

test('confirms a hold with the version in If-Match', async ({ page, api }) => {
  await page.goto('/');
  await holdSlot(page, 9);
  await expect(statusRegion(page)).toContainText('Slot held');

  await page.getByRole('button', { name: /^Confirm hold for/ }).click();

  await expect(statusRegion(page)).toContainText('Confirmed');
  await expect(holdsRegion(page)).toContainText('Confirmed');
  const confirms = api.requests.filter((request) => request.path.endsWith('/confirm'));
  expect(confirms).toHaveLength(1);
  expect(confirms[0]?.headers['if-match']).toBe('1');
  expect(api.reservations[0]?.status).toBe('confirmed');
});

test('a lost response then Retry creates one reservation with one key', async ({ page, api }) => {
  api.abortNextCreate = 'after';
  await page.goto('/');
  await holdSlot(page, 10);

  await expect(statusRegion(page)).toContainText('did not respond');
  await page.getByRole('button', { name: 'Retry' }).click();

  await expect(statusRegion(page)).toContainText('already been processed');
  expect(api.reservations).toHaveLength(1);
  expect(api.replays).toBe(1);
  const keys = api.createRequests().map((request) => request.headers['idempotency-key']);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
});

test('a network failure then Retry reuses the key, and a new hold gets a new key', async ({ page, api }) => {
  api.abortNextCreate = 'before';
  await page.goto('/');
  await holdSlot(page, 10);

  await expect(statusRegion(page)).toContainText('did not respond');
  expect(api.reservations).toHaveLength(0);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(statusRegion(page)).toContainText('Slot held for Sam Rivera');
  expect(api.reservations).toHaveLength(1);
  expect(api.replays).toBe(0);

  await slotButton(page, 11).click();
  await page.getByRole('button', { name: 'Hold this slot' }).click();
  await expect(holdsRegion(page).getByRole('listitem')).toHaveCount(2);

  const keys = api.createRequests().map((request) => request.headers['idempotency-key']);
  expect(keys).toHaveLength(3);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
});

test('slot_taken shows the message and refreshes the slot list', async ({ page, api }) => {
  await page.goto('/');
  await expect(slotButton(page, 12)).toBeEnabled();
  await slotButton(page, 12).click();
  await page.getByLabel('Name', { exact: true }).fill('Sam Rivera');
  await page.getByLabel('Email', { exact: true }).fill('sam@example.com');

  api.externalHold('court-1', slotStart(tomorrow(), 12));
  await page.getByRole('button', { name: 'Hold this slot' }).click();

  await expect(statusRegion(page)).toContainText('taken by someone else');
  await expect(slotButton(page, 12)).toBeDisabled();
  await expect(slotButton(page, 12)).toContainText('Held');
  expect(api.reservations).toHaveLength(1);
  expect(api.requests.filter((request) => request.path.endsWith('/availability')).length).toBeGreaterThanOrEqual(2);
});

test('a stale confirm shows the changed notice and does not overwrite', async ({ page, api }) => {
  await page.goto('/');
  await holdSlot(page, 13);
  await expect(statusRegion(page)).toContainText('Slot held');
  const id = api.reservations[0]?.id ?? '';
  api.cancelExternally(id);

  await page.getByRole('button', { name: /^Confirm hold for/ }).click();

  await expect(statusRegion(page)).toContainText('changed since you last saw it');
  await expect(holdsRegion(page)).toContainText('Cancelled');
  const confirms = api.requests.filter((request) => request.path === `/reservations/${id}/confirm`);
  expect(confirms).toHaveLength(1);
  expect(confirms[0]?.headers['if-match']).toBe('1');
  expect(api.reservations[0]?.status).toBe('cancelled');
});

test('an expired hold shows as expired and cannot be confirmed', async ({ page, api }) => {
  const start = Date.parse('2030-06-14T09:00:00Z');
  const installedAt = Date.now();
  let jumped = 0;
  api.now = () => start + (Date.now() - installedAt) + jumped;
  await page.clock.install({ time: start });

  await page.goto('/');
  await holdSlot(page, 9);
  await expect(statusRegion(page)).toContainText('Slot held');
  await expect(holdsRegion(page)).toContainText('left');

  jumped += 11 * 60 * 1000;
  await page.clock.fastForward(11 * 60 * 1000);

  await expect(holdsRegion(page)).toContainText('Expired');
  await expect(page.getByRole('button', { name: /^Confirm hold for/ })).toBeDisabled();
  expect(api.requests.filter((request) => request.path.endsWith('/confirm'))).toHaveLength(0);
});

test('a hold can be made with the keyboard alone', async ({ page, api }) => {
  await page.goto('/');
  await expect(slotButton(page, 14)).toBeEnabled();

  await tabTo(page, slotButton(page, 14));
  await page.keyboard.press('Enter');
  await expect(slotButton(page, 14)).toHaveAttribute('aria-pressed', 'true');

  await tabTo(page, page.getByLabel('Name', { exact: true }));
  await page.keyboard.type('Sam Rivera');
  await page.keyboard.press('Tab');
  await page.keyboard.type('sam@example.com');
  await tabTo(page, page.getByRole('button', { name: 'Hold this slot' }));
  await page.keyboard.press('Enter');

  await expect(statusRegion(page)).toContainText('Slot held for Sam Rivera');
  expect(api.reservations).toHaveLength(1);
});
