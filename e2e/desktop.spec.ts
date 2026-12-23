import { expect, test } from '@playwright/test';
import { myTurn, signUp, startBotGame } from './helpers.ts';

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

test('keeps the buttons right below your cards, clear of every player', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signUp(page);
  await startBotGame(page, 7);
  await expect(myTurn(page)).toBeVisible({ timeout: 20_000 });
  for (const size of [{ width: 1280, height: 620 }, { width: 1024, height: 768 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    await expect.poll(() => page.evaluate(() => {
      const boxes = (selector: string) => [...document.querySelectorAll(selector)].map((item) => item.getBoundingClientRect());
      const controls = boxes('.controls')[0]!;
      const apart = (box: DOMRect) => box.bottom <= controls.top || box.right <= controls.left || box.left >= controls.right;
      return {
        centered: Math.abs(controls.left + controls.right - innerWidth) < 2,
        onScreen: controls.bottom <= innerHeight && controls.left >= 0,
        belowCards: boxes('.table-card[data-mine]').every((card) => card.bottom <= controls.top),
        clear: boxes('.tag, .corner .icon-button').every(apart),
      };
    }), `${size.width} x ${size.height}`).toEqual({ centered: true, onScreen: true, belowCards: true, clear: true });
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

test('the home logo stays still until the menu fades out and the account form stays centered', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/');
  await expect(page.locator('.menu')).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));

  for (const name of ['Create an account', 'Sign in']) {
    // A final screenshot misses the transient resize while the outgoing buttons are visible.
    const [frames] = await Promise.all([
      page.locator('.menu').evaluate(async (menu) => {
        const logo = document.querySelector('.wordmark')!;
        const bounds = [];
        while (menu.isConnected) {
          const { x, y, width, height } = logo.getBoundingClientRect();
          bounds.push({ x, y, width, height });
          await new Promise(requestAnimationFrame);
        }
        return bounds;
      }),
      page.getByRole('button', { name, exact: true }).click(),
    ]);
    const first = frames[0]!;
    for (const frame of frames) expect(frame).toEqual(first);
    await expect(page.getByLabel('Username')).toBeFocused();
    const center = await page.locator('form.panel').evaluate((form) => {
      const box = form.getBoundingClientRect();
      return box.x + box.width / 2;
    });
    expect(Math.abs(center - (first.x + first.width / 2))).toBeLessThan(1);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.locator('.menu')).toBeVisible();
    const restored = await page.locator('.wordmark').evaluate((logo) => {
      const { x, y, width, height } = logo.getBoundingClientRect();
      return { x, y, width, height };
    });
    expect(restored).toEqual(first);
  }
});
