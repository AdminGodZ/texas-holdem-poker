import { expect, test } from '@playwright/test';
import { myTurn, playUntil, signUp, startBotGame, watchErrors } from './helpers.ts';

test('plays several hands against bots and keeps the results', async ({ page, context }) => {
  const errors = watchErrors(context);
  await signUp(page);
  await startBotGame(page, 7);
  let results = 0;
  let last = '';
  await playUntil(page, async () => {
    const title = page.locator('.title-card[data-tone="win"] strong');
    const text = (await title.count()) ? ((await title.first().textContent({ timeout: 500 }).catch(() => '')) ?? '') : '';
    if (text && text !== last) results++;
    last = text;
    return results >= 3;
  });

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

test('takes a break and comes back', async ({ page }) => {
  await signUp(page);
  await startBotGame(page, 3);
  await page.getByRole('button', { name: 'Take a break' }).click();
  await expect(page.getByText('You are taking a break')).toBeVisible();
  await page.getByRole('button', { name: 'I am back' }).click();
  await expect(page.getByText('You are taking a break')).toBeHidden();
});

test('remembers settings', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: /Four-colour deck/ }).check();
  await page.getByRole('switch', { name: /Calm picture/ }).check();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-deck', 'four');
  await expect(page.locator('.scene')).toHaveAttribute('data-still', 'true');
});
