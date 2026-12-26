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

test('keeps every button of the start page in sight, and the hand of faces off the form', async ({ page }) => {
  const sizes = [{ width: 1280, height: 620 }, { width: 1366, height: 650 }, { width: 1024, height: 768 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }];
  const inSight = async (view: string) => {
    for (const size of sizes) {
      await page.setViewportSize(size);
      const name = `${view} at ${size.width} x ${size.height}`;
      for (const button of await page.locator('.side button:visible, .below button, .tools button:visible, .foot button').all()) await expect(button, name).toBeInViewport({ ratio: 0.99 });
      await expect.poll(() => page.evaluate(() => {
        const home = document.querySelector('.home')!;
        const hand = [...document.querySelectorAll('.hand label')].map((card) => card.getBoundingClientRect());
        const covered = [...document.querySelectorAll('.side input, .side .button')].map((item) => item.getBoundingClientRect())
          .filter((box) => hand.some((card) => Math.min(box.right, card.right) - Math.max(box.left, card.left) > 2 && Math.min(box.bottom, card.bottom) - Math.max(box.top, card.top) > 2));
        return { covered: covered.length, sideways: home.scrollWidth > home.clientWidth };
      }), name).toEqual({ covered: 0, sideways: false });
    }
    await page.setViewportSize(sizes[0]!);
  };
  await page.setViewportSize(sizes[0]!);
  await page.goto('/');
  await inSight('guest');
  for (const name of ['Create an account', 'Sign in']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByLabel('Username')).toBeFocused();
    await inSight(name);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
  }
  await signUp(page);
  await expect(page.getByRole('button', { name: 'Play with bots' })).toBeVisible();
  await inSight('signed in');

  // The two words lead from one way to play to the other.
  await page.getByRole('button', { name: 'Play with bots' }).click();
  await expect(page.getByRole('heading', { name: 'Play with bots' })).toBeVisible();
  await inSight('bots');
  await page.getByRole('button', { name: 'Play with friends' }).click();
  await expect(page.getByRole('heading', { name: 'Play with friends' })).toBeVisible();
  await inSight('friends');
});

test('finds the way back to every table that is still open', async ({ page }) => {
  await signUp(page);
  for (let i = 0; i < 2; i++) {
    await startBotGame(page, 1);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Back to your table' })).toHaveCount(i + 1);
  }
  await page.getByRole('button', { name: 'Back to your table' }).last().click();
  await expect(page.locator('.tag[data-mine]')).toBeVisible();
});
