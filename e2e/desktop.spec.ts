import { expect, test } from '@playwright/test';
import { signUp, startBotGame } from './helpers.ts';

test('keeps setup and every seat on screen in a short laptop window and at full HD', async ({ page }) => {
  const short = { width: 1280, height: 620 };
  await page.setViewportSize(short);
  await signUp(page);
  await page.getByRole('button', { name: 'Play with friends' }).click();
  await page.getByRole('radio', { name: '7', exact: true }).check();
  await expect(page.getByRole('button', { name: 'Open the table' })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  await startBotGame(page, 7);
  await expect(page.locator('.tag')).toHaveCount(8);
  await expect(page.locator('.tag .portrait')).toHaveCount(7);
  for (const size of [short, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    await expect.poll(() => page.locator('.tag, .tag .portrait').evaluateAll((items) =>
      items.every((item) => {
        const rect = item.getBoundingClientRect();
        return rect.top >= 0 && rect.left >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth;
      }),
    )).toBe(true);
  }
});

test('recovers when the initial account request fails', async ({ page }) => {
  await page.route('**/api/me', (route) => route.abort(), { times: 1 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
});
