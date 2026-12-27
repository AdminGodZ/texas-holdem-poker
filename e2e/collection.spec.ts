import { type Browser, expect, type Page, test } from '@playwright/test';
import { fillSignUp, signUp, startBotGame, watchErrors } from './helpers.ts';

const collection = (page: Page) => page.getByRole('button', { name: /^Collection/ });
/** What the only other person at the table looks like. */
const other = (page: Page, mask: string) => page.locator(`.tag:not([data-mine]) > .portrait > [style*="/${mask}-"]`);

async function friendAt(page: Page, browser: Browser): Promise<Page> {
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(await page.getByLabel('Invite link').inputValue());
  await fillSignUp(guest);
  await expect(page.locator('.tag')).toHaveCount(2);
  return guest;
}

test('buys a character with gold, and a friend sees it at the table', async ({ page, browser, context }) => {
  const errors = watchErrors(context);
  await signUp(page);
  await expect(collection(page)).toHaveAccessibleName('Collection, 100 gold');
  await collection(page).click();
  const dialog = page.getByRole('dialog', { name: 'Collection' });

  // Too expensive, and one that no gold can buy.
  await dialog.getByRole('button', { name: 'Raven, 200 gold' }).click();
  await expect(dialog.getByRole('button', { name: 'Buy for 200 gold' })).toBeDisabled();
  await expect(dialog.getByText('You still need 100 gold.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Lion, Not yours yet' }).click();
  await expect(dialog.getByText('Comes with “Four of a kind”')).toBeVisible();
  await expect(dialog.getByRole('button', { name: /^Buy/ })).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Bone, 100 gold' }).click();
  await dialog.getByRole('button', { name: 'Buy for 100 gold' }).click();
  await expect(dialog.getByRole('button', { name: 'Bone, In use' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(collection(page)).toHaveAccessibleName('Collection, 0 gold');
  await page.reload();
  await expect(page.locator('.figure img[src*="/bone-"]')).toBeVisible();

  await page.getByRole('button', { name: /^Play with friends/ }).click();
  await page.getByRole('button', { name: 'Open the table' }).click();
  const guest = await friendAt(page, browser);
  await expect(other(guest, 'bone')).toHaveCount(1);

  // Something free goes on with one click, also in the middle of a game.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Collection' }).click();
  await dialog.getByRole('button', { name: 'Wolf', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Wolf, In use' })).toBeVisible();
  await expect(other(guest, 'wolf')).toHaveCount(1);
  await expect(other(guest, 'bone')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('puts a card back on your own two cards only', async ({ page, context }) => {
  const errors = watchErrors(context);
  await signUp(page);
  await collection(page).click();
  const dialog = page.getByRole('dialog', { name: 'Collection' });
  await dialog.getByRole('tab', { name: 'Card backs' }).click();
  await dialog.getByRole('button', { name: 'Ice star, 100 gold' }).click();
  await dialog.getByRole('button', { name: 'Buy for 100 gold' }).click();
  await expect(dialog.getByRole('button', { name: 'Ice star, In use' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await startBotGame(page, 2);
  await expect(page.locator('.table-card[data-mine] .card-painted')).toHaveCount(2, { timeout: 15_000 });
  await expect(page.locator('.table-card:not([data-mine]) .card-painted')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('earns gold at the table and says what for', async ({ page, context }) => {
  test.setTimeout(110_000); // Winning a pot can take a few games.
  const errors = watchErrors(context);
  await signUp(page);
  await startBotGame(page, 1);
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const sign = document.querySelector('.rewards');
      if (sign && seen.at(-1) !== sign.textContent) seen.push(sign.textContent);
    }).observe(document.body, { subtree: true, childList: true });
  });
  const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  const move = page.getByRole('button', { name: /^(Check|Call)/ });
  const again = page.getByRole('button', { name: 'New game' });
  await expect(async () => {
    if (await again.isVisible()) await again.click({ timeout: 500 });
    else if (await move.isVisible() && await move.isEnabled()) await move.click({ timeout: 500 });
    // Not always the first sign: at this speed, a second pot won without a showdown is announced sooner.
    expect((await seen()).join()).toContain('First pot');
  }).toPass({ timeout: 90_000, intervals: [120] });

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Collection' }).click();
  const dialog = page.getByRole('dialog', { name: 'Collection' });
  await dialog.getByRole('tab', { name: 'Feats' }).click();
  await expect(dialog.getByRole('listitem').filter({ hasText: 'First pot' }).getByRole('img', { name: 'Done' })).toBeVisible();
  // 100 to begin with, 50 for the feat, and something for the pot itself.
  const gold = await dialog.locator('header .gold').textContent();
  expect(Number(gold!.replace(/\D/g, ''))).toBeGreaterThan(150);
  expect(errors).toEqual([]);
});

test('fits the collection on every phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await signUp(page);
  await collection(page).click();
  const dialog = page.getByRole('dialog', { name: 'Collection' });
  for (const size of [{ width: 390, height: 780 }, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(size);
    for (const tab of ['Faces', 'Card backs', 'Tables', 'Feats']) {
      await dialog.getByRole('tab', { name: tab }).click();
      const wide = await dialog.evaluate((box) => [...box.querySelectorAll('*')].filter((one) => one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflowX !== 'visible').map((one) => one.className));
      expect(wide, `${tab} at ${size.width} x ${size.height}`).toEqual([]);
      const last = dialog.getByRole('listitem').last();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport({ ratio: 0.99 });
    }
  }
});
