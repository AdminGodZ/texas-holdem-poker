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

test('leaves both ways to play on the start page and everyone in sight before the first hand', async ({ page }) => {
  const sizes = [{ width: 390, height: 780 }, { width: 320, height: 568 }, { width: 844, height: 390 }];
  await page.setViewportSize(sizes[0]!);
  await signUp(page);
  await expect(page.getByRole('button', { name: 'Play with bots' })).toBeVisible();
  for (const size of sizes) {
    await page.setViewportSize(size);
    const name = `${size.width} x ${size.height}`;
    await page.locator('.home').evaluate((home) => home.scrollTo(0, 0));
    await expect.poll(() => overlaps(page, '.mark', '.tools > *'), name).toEqual([]);
    await expect.poll(() => overlaps(page, '.profile', '.tools > :not(.profile), .word, .below button'), name).toEqual([]);
    for (const button of await page.locator('.tools button:visible').all()) await expect(button, name).toBeInViewport({ ratio: 1 });
    expect(await page.locator('.home').evaluate((home) => home.scrollWidth - home.clientWidth), name).toBe(0);
    // Whatever does not fit is one swipe away and fully there.
    for (const button of await page.locator('.side .button, .foot button').all()) {
      await button.scrollIntoViewIfNeeded();
      await expect(button, name).toBeInViewport({ ratio: 0.95 });
    }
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

test('takes every click on the start page while the faces are still being dealt', async ({ page }) => {
  // Notes in every frame what a click on the first two buttons would really hit.
  await page.addInitScript(() => {
    const seen = { frames: 0, inTheWay: [] as string[] };
    Object.assign(window, { seen });
    const look = () => {
      for (const button of document.querySelectorAll('.left .actions .button')) {
        const { left, top, width, height } = button.getBoundingClientRect();
        for (const across of [0.1, 0.3, 0.5, 0.7, 0.9]) {
          const hit = document.elementFromPoint(left + width * across, top + height / 2);
          seen.frames++;
          if (hit && !button.contains(hit)) seen.inTheWay.push(`${hit.tagName} ${hit.className}`);
        }
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  for (const size of [{ width: 390, height: 780 }, { width: 844, height: 390 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(size);
    await page.goto('/');
    await expect(page.getByRole('radio', { name: 'Emerald' })).toBeVisible();
    await expect.poll(() => page.locator('.hand label').evaluateAll((cards) => cards.every((card) => !card.getAnimations().length))).toBe(true);
    const { frames, inTheWay } = await page.evaluate(() => (window as unknown as { seen: { frames: number; inTheWay: string[] } }).seen);
    expect(frames).toBeGreaterThan(20);
    expect([...new Set(inTheWay)], `${size.width} x ${size.height}`).toEqual([]);
  }
});
