import { type BrowserContext, expect, type Page } from '@playwright/test';

export const PASSWORD = 'dusty saloon 42';

let counter = 0;
export const newName = (): string => `p${Date.now().toString(36)}${(counter++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`.slice(0, 16);

/** Only people with an account have this button, and it carries their name. */
export const signedInAs = (page: Page, name: string) => page.getByRole('button', { name: `Your account, ${name}`, exact: true });

export async function fillSignUp(page: Page, name = newName()): Promise<string> {
  await page.getByRole('button', { name: /^Create an account/ }).click();
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  return name;
}

export async function signUp(page: Page): Promise<string> {
  await page.goto('/');
  const name = await fillSignUp(page);
  await expect(signedInAs(page, name)).toBeVisible();
  return name;
}

/** With high blinds bots cannot wait for good cards, so somebody loses everything soon. */
export async function startBotGame(page: Page, opponents: number, level = 'Easy', blinds?: '50 / 100'): Promise<void> {
  await page.getByRole('button', { name: /^Play with bots/ }).click();
  await page.getByRole('radio', { name: String(opponents), exact: true }).check({ force: true });
  await page.getByRole('radio', { name: level }).check({ force: true });
  if (blinds) {
    await page.getByRole('button', { name: 'Change the table rules' }).click();
    const rules = page.getByRole('dialog');
    await rules.getByRole('radio', { name: blinds }).check();
    await rules.getByRole('button', { name: 'Close' }).click();
  }
  await page.getByRole('button', { name: 'Deal me in' }).click();
  await expect(page).toHaveURL(/\/table\/[a-z0-9]{6}$/);
}

export const myTurn = (page: Page) => page.getByRole('group', { name: 'Your turn', exact: true });

/** Checks or calls whenever it is this player's turn, and plays again if a game ends, until the condition holds. */
export async function playUntil(page: Page, done: () => Promise<boolean>): Promise<void> {
  const move = page.getByRole('button', { name: /^(Check|Call)/ });
  const again = page.getByRole('button', { name: 'New game' });
  await expect(async () => {
    if (await again.isVisible()) await again.click({ timeout: 500 });
    else if (await move.isVisible() && await move.isEnabled()) await move.click({ timeout: 500 });
    expect(await done()).toBe(true);
  }).toPass({ timeout: 40_000, intervals: [120] });
}

/** Fails the test on errors in the page that nobody handled. */
export function watchErrors(context: BrowserContext): string[] {
  const errors: string[] = [];
  context.on('weberror', (event) => errors.push(event.error().message));
  return errors;
}
