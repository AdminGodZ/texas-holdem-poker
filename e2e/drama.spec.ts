import { type Browser, expect, type Page, test } from '@playwright/test';
import { fillSignUp, signUp, startBotGame, watchErrors } from './helpers.ts';

/** Two friends at a table of their own. The first one is the host. */
async function twoFriends(page: Page, browser: Browser, setUp?: () => Promise<void>): Promise<Page> {
  await signUp(page);
  await page.getByRole('button', { name: /^Play with friends/ }).click();
  await setUp?.();
  await page.getByRole('button', { name: 'Open the table' }).click();
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(await page.getByLabel('Invite link').inputValue());
  await fillSignUp(guest);
  await expect(page.locator('.tag')).toHaveCount(2);
  return guest;
}

test('the winner may turn over cards that nobody had to see', async ({ page, browser, context }) => {
  const errors = watchErrors(context);
  const guest = await twoFriends(page, browser);
  // The test server leaves only half a second for this, so the pages do it themselves.
  for (const person of [page, guest]) {
    await person.evaluate(() => {
      const seen = { mine: '', theirs: '', open: 0 };
      Object.assign(window, { seen });
      new MutationObserver(() => {
        const [card] = document.querySelectorAll<HTMLButtonElement>('.show-card');
        if (card && !seen.mine) {
          seen.mine = card.querySelector('[role="img"]')!.getAttribute('aria-label')!;
          card.click();
        }
        const theirs = document.querySelectorAll('.table-card:not([data-mine]) .card-face');
        if (theirs.length > 0 && !seen.theirs) {
          seen.theirs = theirs[0]!.getAttribute('aria-label')!;
          seen.open = theirs.length;
        }
      }).observe(document.body, { subtree: true, childList: true });
    });
  }
  await page.getByRole('button', { name: 'Deal the cards' }).click();
  const fold = (person: Page) => person.locator('.turn .fold');
  await expect.poll(async () => (await fold(page).count()) + (await fold(guest).count()), { timeout: 15_000 }).toBeGreaterThan(0);
  const [loser, winner] = (await fold(page).count()) > 0 ? [page, guest] : [guest, page];
  await fold(loser).click();

  const seen = (person: Page) => person.evaluate(() => (window as unknown as { seen: { mine: string; theirs: string; open: number } }).seen);
  await expect.poll(async () => (await seen(loser)).theirs).toMatch(/ of /);
  expect((await seen(loser)).theirs).toBe((await seen(winner)).mine);
  // The other card stays a secret, and whoever folded is not asked at all.
  expect((await seen(loser)).open).toBe(1);
  expect((await seen(loser)).mine).toBe('');
  expect(errors).toEqual([]);
});

test('shows the chances when everyone is all in, and takes them away for the result', async ({ page, context }) => {
  const errors = watchErrors(context);
  await signUp(page);
  await startBotGame(page, 1, 'Easy', '50 / 100');
  await page.evaluate(() => {
    const seen: string[][] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const odds = [...document.querySelectorAll('.odds')].map((one) => one.textContent);
      if (odds.length > 0) seen.push(odds);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const seen = () => page.evaluate(() => (window as unknown as { seen: string[][] }).seen);
  const allIn = page.getByRole('button', { name: 'All in', exact: true });
  const stay = page.getByRole('button', { name: /^(Check|Call)/ });
  await expect(async () => {
    const again = page.getByRole('button', { name: 'New game' });
    if (await again.isVisible()) await again.click({ timeout: 500 });
    else if (await allIn.isVisible()) {
      await allIn.click({ timeout: 500 });
      await page.locator('.raise').click({ timeout: 500 });
    // The bot went all in first.
    } else if (await stay.isVisible()) await stay.click({ timeout: 500 });
    expect((await seen()).length).toBeGreaterThan(0);
  }).toPass({ timeout: 40_000, intervals: [120] });

  // Both numbers are there and make up a whole, give or take the rounding.
  const [first] = await seen();
  expect(first).toHaveLength(2);
  const sum = first!.reduce((total, one) => total + Number(one.replace('%', '')), 0);
  expect(Math.abs(sum - 100)).toBeLessThanOrEqual(1);
  await expect(page.locator('.odds')).toHaveCount(0, { timeout: 15_000 });
  expect(errors).toEqual([]);
});

test('raises the blinds every five hands, and lets the host decide that during the game', async ({ page, browser }) => {
  const rising = (person: Page) => person.getByRole('switch', { name: /^Rising blinds/ });
  const guest = await twoFriends(page, browser, async () => {
    await page.getByRole('button', { name: 'Change the table rules' }).click();
    await rising(page).check();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByText('1,000 chips, rising blinds from 5 / 10, 30 seconds per move')).toBeVisible();
  });
  await page.getByRole('button', { name: 'Deal the cards' }).click();
  await expect(guest.locator('.table-code')).toContainText('Blinds 5 / 10up in 5 hands');

  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(rising(page)).toBeChecked();
  await rising(page).uncheck();
  await expect(guest.getByRole('alert')).toHaveText('The blinds stay at 5 / 10.');
  await rising(page).check();
  await expect(guest.getByRole('alert')).toHaveText('The blinds now go up every 5 hands.');
  await page.getByRole('button', { name: 'Close' }).click();
  await guest.getByRole('button', { name: 'Settings' }).click();
  await expect(rising(guest)).toHaveCount(0);
  await guest.getByRole('button', { name: 'Close' }).click();

  // Whoever acts first folds, so five hands are over soon.
  await expect(async () => {
    for (const person of [page, guest]) {
      const fold = person.locator('.turn .fold:enabled');
      if (await fold.isVisible()) await fold.click({ timeout: 500 });
    }
    await expect(guest.locator('.table-code')).toContainText('Blinds 10 / 20', { timeout: 60 });
  }).toPass({ timeout: 30_000, intervals: [60] });
});

test('says what kind of player each bot is', async ({ page }) => {
  await signUp(page);
  await startBotGame(page, 3);
  await page.getByRole('button', { name: 'Players and invites' }).click();
  const bots = page.locator('.people small', { hasText: 'Easy bot' });
  await expect(bots).toHaveText([/, (reckless|patient|bluffs a lot)$/, /, (reckless|patient|bluffs a lot)$/, /, (reckless|patient|bluffs a lot)$/]);
  expect(new Set(await bots.allTextContents()).size).toBe(3);
});
