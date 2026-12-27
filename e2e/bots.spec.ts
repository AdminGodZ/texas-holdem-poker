import { expect, test } from '@playwright/test';
import { myTurn, playUntil, signUp, startBotGame, watchErrors } from './helpers.ts';

test('plays several hands against bots and keeps the results', async ({ page, context }) => {
  const errors = watchErrors(context);
  await signUp(page);
  await startBotGame(page, 4);
  // The page counts the winners itself. A look every now and then could miss one.
  const winners = await page.evaluateHandle(() => {
    const seen = new Set<Element>();
    new MutationObserver(() => {
      document.querySelectorAll('.title-card[data-tone="win"]').forEach((title) => seen.add(title));
    }).observe(document.body, { childList: true, subtree: true });
    return seen;
  });
  await playUntil(page, async () => (await winners.evaluate((seen) => seen.size)) >= 3);

  await page.getByRole('button', { name: 'Leave the table' }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.getByRole('button', { name: /^Your account/ }).click();
  await expect(page.locator('.stats dd').first()).toHaveText(/^[2-9]$/);
  expect(errors).toEqual([]);
});

test('bets with the presets and the keyboard', async ({ page }) => {
  await signUp(page);
  await startBotGame(page, 2);
  await expect(myTurn(page)).toBeVisible({ timeout: 20_000 });
  const raise = page.getByRole('button', { name: /^(Raise to|Bet|All in \d)/ });
  // A bot may have raised first, so the smallest raise differs from game to game.
  const amount = async () => Number((await raise.locator('b').textContent())?.replace(',', ''));
  const smallest = await amount();
  await page.keyboard.press('ArrowUp');
  await expect.poll(amount).toBe(smallest + 10);
  await page.getByRole('button', { name: 'Min', exact: true }).click();
  await expect.poll(amount).toBe(smallest);
  await page.getByRole('button', { name: 'All in', exact: true }).click();
  await expect.poll(amount).toBe(1000);
  await page.keyboard.press('r');
  // Win or lose, nobody has their starting chips left after pushing them all in.
  await expect(page.locator('.tag[data-mine] .tag-stack')).not.toHaveText('1,000');
});

test('puts whoever loses all chips out of the game, and starts a new one only on request', async ({ page, context }) => {
  const errors = watchErrors(context);
  await signUp(page);
  await startBotGame(page, 1, 'Easy', '50 / 100');
  const finale = page.locator('.finale');
  const allIn = page.getByRole('button', { name: /^All in/ });
  const stay = page.getByRole('button', { name: /^(Check|Call)/ });
  await expect(async () => {
    if (await finale.isVisible()) return;
    if (await allIn.first().isVisible()) for (const button of await allIn.all()) await button.click({ timeout: 500 });
    else if (await stay.isVisible()) await stay.click({ timeout: 500 });
    await expect(finale).toBeVisible({ timeout: 100 });
  }).toPass({ timeout: 40_000, intervals: [100] });

  // One of the two has everything now, and it stays that way.
  const stacks = page.locator('.tag-stack');
  await expect(finale.getByRole('heading')).toHaveText(/ (win|wins) the game$/);
  await expect(finale.locator('.word')).toHaveText(/^\w+ (win|wins)$/);
  // Whoever won takes the stage, and the table is still there to be left.
  await expect(finale.locator('.figure img')).toBeVisible();
  await expect(finale.getByRole('button', { name: 'Leave the table' })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.tag-note')).toHaveText('Out');
  await page.waitForTimeout(1500);
  expect((await stacks.allTextContents()).toSorted()).toEqual(['0', '2,000']);
  await expect(page.locator('.table-card')).toHaveCount(0);

  await page.getByRole('button', { name: 'New game' }).click();
  await expect(finale).toBeHidden();
  await expect(page.locator('.hand-stage')).toContainText('Hand 1');
  await expect(stacks).not.toHaveText(['0', '0']);
  await expect(page.locator('.tag-note', { hasText: 'Out' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('never sends a move picked in advance on top of a click', async ({ page, context }) => {
  const turnsPlayed: string[] = [];
  // Slow answers leave time for both to be sent.
  await context.routeWebSocket(/socket\.io/, (line) => {
    const server = line.connectToServer();
    server.onMessage((message) => setTimeout(() => line.send(message), 700));
    line.onMessage((message) => {
      const turn = /"table:act",.*"turnId":(\d+)/.exec(String(message));
      if (turn) turnsPlayed.push(turn[1]!);
      server.send(message);
    });
  });
  await signUp(page);
  await startBotGame(page, 7);
  await page.evaluate(() => {
    let byHand = false;
    new MutationObserver(() => {
      if (document.body.dataset.pressed) return;
      const plan = document.querySelector<HTMLInputElement>('.plan input:not(:checked)');
      if (plan) {
        byHand = false;
        plan.click();
      }
      const turn = document.querySelector<HTMLElement>('.controls.turn');
      if (!turn || byHand) return;
      if (!turn.dataset.sent) {
        // Whoever acts first cannot pick a move in advance, so that turn is played by hand.
        byHand = true;
        turn.querySelector<HTMLButtonElement>('.button-stay')!.click();
        return;
      }
      document.body.dataset.pressed = 'yes';
      setTimeout(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true })), 50);
    }).observe(document.body, { subtree: true, childList: true });
  });
  await expect(page.locator('body')).toHaveAttribute('data-pressed', 'yes', { timeout: 35_000 });
  await page.waitForTimeout(700);
  expect(turnsPlayed.length).toBeGreaterThan(0);
  expect(new Set(turnsPlayed).size, 'one move per turn').toBe(turnsPlayed.length);
});

test('comes back to the same seat after a reload and from the home screen', async ({ page }) => {
  await signUp(page);
  await startBotGame(page, 3);
  await expect(page.locator('.tag[data-mine]')).toBeVisible();
  await page.reload();
  await expect(page.locator('.tag[data-mine]')).toBeVisible();
  await page.goto('/');
  await page.getByRole('button', { name: /^Back to your table/ }).click();
  await expect(page.locator('.tag[data-mine]')).toBeVisible();
});

test('remembers how the last table was set up', async ({ page }) => {
  await signUp(page);
  await page.getByRole('button', { name: /^Play with bots/ }).click();
  await page.getByRole('radio', { name: '2', exact: true }).check();
  await page.getByRole('radio', { name: 'Hard' }).check();
  await page.getByRole('button', { name: 'Change the table rules' }).click();
  await page.getByRole('dialog').getByRole('radio', { name: '25 / 50' }).check();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Deal me in' }).click();
  await expect(page.locator('.table-code')).toContainText('Blinds 25 / 50');
  await expect(page.locator('.tag')).toHaveCount(3);
  await page.goto('/');
  await page.getByRole('button', { name: /^Play with bots/ }).click();
  await expect(page.getByRole('radio', { name: '2', exact: true })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Hard' })).toBeChecked();
  await expect(page.getByText('1,000 chips, blinds 25 / 50, 30 seconds per move')).toBeVisible();
});

test('names your hand only once your cards are turned over', async ({ page }) => {
  interface Seen { named: boolean; cards: number[] }
  await signUp(page);
  // Follows every change, because the cards and the name appear within a fraction of a second.
  await page.evaluate(() => {
    const seen: Seen = { named: false, cards: [] };
    Object.assign(window, { seen });
    new MutationObserver(() => {
      const name = document.querySelector('.tag[data-mine] .tag-note');
      if (!name || seen.named) return;
      seen.named = true;
      // The browser runs the turn itself, so only the computed style knows how far a card is. The first value is -1 while it is face down.
      seen.cards = [...document.querySelectorAll('.table-card[data-mine] .card-turner')].map((card) => new DOMMatrix(getComputedStyle(card).transform).m11);
    }).observe(document.body, { subtree: true, childList: true });
  });
  await startBotGame(page, 2);
  const seen = () => page.evaluate(() => (window as unknown as { seen: Seen }).seen);
  await expect.poll(async () => (await seen()).named, { timeout: 15_000 }).toBe(true);
  const { cards } = await seen();
  expect(cards).toHaveLength(2);
  for (const card of cards) expect(card).toBeGreaterThan(-0.9);
});

test('ignores the shortcut keys for moves while a window is open', async ({ page }) => {
  await signUp(page);
  await startBotGame(page, 1);
  await expect(myTurn(page)).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Which hand wins' }).click();
  // A click on plain text takes the focus away from the window.
  await page.getByText('Best hand first.').click();
  await page.keyboard.press('c');
  await page.keyboard.press('f');
  await page.waitForTimeout(400);
  await expect(page.locator('.turn[data-sent]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.keyboard.press('c');
  await expect(page.locator('.turn:not([data-sent])')).toHaveCount(0);
});

test('pauses the whole game against bots, and keeps the picked amount', async ({ page }) => {
  await signUp(page);
  await startBotGame(page, 2);
  await expect(myTurn(page)).toBeVisible({ timeout: 20_000 });
  await myTurn(page).getByRole('button', { name: 'Pot', exact: true }).click();
  const amount = page.locator('.raise b');
  const picked = await amount.textContent();
  await page.getByRole('button', { name: 'Pause the game' }).click();
  await expect(page.getByText('The game is paused')).toBeVisible();
  await expect(myTurn(page)).toBeHidden();

  const left = page.locator('.tag[data-mine] .move b');
  const before = await left.textContent();
  await page.keyboard.press('f');
  await page.waitForTimeout(2500);
  await expect(left).toHaveText(before!);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(myTurn(page)).toBeVisible();
  await expect(amount).toHaveText(picked!);
  await expect(left).not.toHaveText(before!);
  await page.keyboard.press('r');
  await expect(myTurn(page)).toBeHidden();
});

test('only downloads sounds once they are turned on', async ({ page }) => {
  const sounds: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/sounds/')) sounds.push(request.url()); });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('poker-settings', JSON.stringify({ language: 'en', muted: true })));
  await page.reload();
  await page.getByRole('button', { name: 'Which hand wins' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(sounds).toEqual([]);
  await page.getByRole('button', { name: 'Turn sound on' }).click();
  await expect.poll(() => sounds.length).toBeGreaterThan(10);
});

test('remembers settings', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: /Four-colour deck/ }).check();
  await page.getByRole('switch', { name: /Calm picture/ }).check();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-deck', 'four');
  await expect(page.locator('.home')).toHaveAttribute('data-still', 'true');
});
