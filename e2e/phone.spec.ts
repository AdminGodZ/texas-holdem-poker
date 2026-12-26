import { expect, type Page, test } from '@playwright/test';
import { myTurn, playUntil, signUp, startBotGame } from './helpers.ts';

/** Which of these overlap, by more than a hair. */
const overlaps = (page: Page, first: string, second: string) => page.evaluate(([a, b]) => {
  const boxes = (selector: string) => [...document.querySelectorAll(selector)].map((item) => ({ name: item.className || item.tagName, box: item.getBoundingClientRect() }));
  return boxes(a!).flatMap((one) => boxes(b!)
    .filter((two) => Math.min(one.box.right, two.box.right) - Math.max(one.box.left, two.box.left) > 2 && Math.min(one.box.bottom, two.box.bottom) - Math.max(one.box.top, two.box.top) > 2)
    .map((two) => `${one.name} and ${two.name}`));
}, [first, second]);

const mine = '.tag[data-mine] > :is(.tag-name, .tag-stack, .tag-note, .move)';

test('keeps your chips, your hand and the pot in sight on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await signUp(page);
  await page.getByRole('button', { name: /^Play with friends/ }).click();
  await page.getByRole('radio', { name: '7', exact: true }).check({ force: true });
  await page.getByRole('button', { name: 'Open the table' }).click();
  // A host with company has every button there is.
  await page.getByRole('button', { name: 'Players and invites' }).click();
  await page.getByRole('button', { name: /^Remove/ }).first().click();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Deal the cards' }).click();
  await expect(myTurn(page)).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.tag[data-mine] .tag-note')).toBeVisible();

  for (const size of [{ width: 390, height: 780 }, { width: 320, height: 568 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(size);
    const name = `${size.width} x ${size.height}`;
    await expect.poll(() => overlaps(page, mine, '.icon-button, .controls .clock, .controls button'), name).toEqual([]);
    await expect.poll(() => overlaps(page, '.table-card[data-mine]', '.pot strong, .controls button'), name).toEqual([]);
    await expect.poll(() => overlaps(page, '.icon-button', '.tag > .portrait, .controls button'), name).toEqual([]);
    await expect(page.getByRole('button', { name: 'Pause the game' })).toBeInViewport({ ratio: 1 });
  }
});

test('announces the winner on a phone without covering any cards', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await signUp(page);
  await startBotGame(page, 7);
  const winner = page.locator('.title-card[data-tone="win"]');
  await playUntil(page, async () => (await winner.count()) > 0);
  await expect(winner).toBeVisible();
  expect(await overlaps(page, '.title-card', '.table-card, .tag, .controls')).toEqual([]);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(() => overlaps(page, '.title-card', '.table-card, .tag > .portrait')).toEqual([]);
});

test('leaves every button and name in sight on the home screen and before the first hand', async ({ page }) => {
  const sizes = [{ width: 390, height: 780 }, { width: 320, height: 568 }, { width: 844, height: 390 }];
  await page.setViewportSize(sizes[0]!);
  await signUp(page);
  for (const size of sizes) {
    await page.setViewportSize(size);
    const name = `${size.width} x ${size.height}`;
    await expect.poll(() => overlaps(page, '.profile', '.home-corner > *, .wordmark, .menu button'), name).toEqual([]);
    for (const button of await page.locator('.menu button, .profile, .home-corner button:visible').all()) await expect(button, name).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole('button', { name: /^Play with friends/ }).click();
  await page.getByRole('radio', { name: '7', exact: true }).check({ force: true });
  await page.getByRole('button', { name: 'Open the table' }).click();
  await page.getByRole('button', { name: 'Players and invites' }).click();
  await page.getByRole('button', { name: /^Remove/ }).first().click();
  await page.getByRole('button', { name: 'Close' }).click();
  for (const size of sizes) {
    await page.setViewportSize(size);
    const name = `${size.width} x ${size.height}`;
    await expect.poll(() => overlaps(page, '.lobby', '.tag:not([data-mine]), .open-seat'), name).toEqual([]);
    await expect(page.getByRole('button', { name: 'Deal the cards' }), name).toBeInViewport({ ratio: 1 });
  }
});
