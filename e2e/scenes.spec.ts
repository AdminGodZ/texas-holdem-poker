import { expect, type Page, test } from '@playwright/test';
import { fillSignUp, signUp, startBotGame, watchErrors } from './helpers.ts';

const place = (page: Page) => page.locator('html').getAttribute('data-venue');
const pick = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Scene', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
};

test('a guest picks another scene and everyone at the table goes there', async ({ page, browser, context }) => {
  const errors = watchErrors(context);
  await signUp(page);
  await page.getByRole('button', { name: /^Play with friends/ }).click();
  await page.getByRole('button', { name: 'Open the table' }).click();
  await expect.poll(() => place(page)).toBe('saloon');
  const guestContext = await browser.newContext();
  const guestErrors = watchErrors(guestContext);
  const guest = await guestContext.newPage();
  await guest.goto(page.url());
  const guestName = await fillSignUp(guest);
  await page.getByRole('button', { name: 'Deal the cards' }).click();

  await pick(guest, 'Northern lodge');
  await expect(page.getByText(`${guestName} took everyone to the northern lodge.`)).toBeVisible();
  for (const person of [page, guest]) {
    await expect.poll(() => place(person)).toBe('lodge');
    // The old place is taken down once the new one covers it.
    await expect(person.locator('.backdrop')).toHaveCount(1);
    await expect(person.locator('.backdrop')).toHaveAttribute('data-venue', 'lodge');
    await expect(person.locator('.table-dress')).toHaveCount(1);
  }
  await page.getByRole('button', { name: 'Scene', exact: true }).click();
  await expect(page.locator('.places [aria-pressed="true"]')).toHaveAccessibleName('Northern lodge');

  // It stays that way for whoever opens the table again.
  await page.reload();
  await expect.poll(() => place(page)).toBe('lodge');
  expect([...errors, ...guestErrors]).toEqual([]);
  await guestContext.close();
});

test('the next table opens in the scene you picked last, also on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await signUp(page);
  await startBotGame(page, 1);
  await page.getByRole('button', { name: 'Scene', exact: true }).click();
  const tiles = page.locator('.places button');
  await expect(tiles).toHaveCount(4);
  for (const tile of await tiles.all()) await expect(tile).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Riverboat', exact: true }).click();
  await expect.poll(() => place(page)).toBe('riverboat');
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page).toHaveURL('/');
  // The home screen keeps its own look.
  await expect.poll(() => place(page)).toBeNull();
  await startBotGame(page, 1);
  await expect.poll(() => place(page)).toBe('riverboat');
});
