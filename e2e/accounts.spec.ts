import { expect, test } from '@playwright/test';
import { fillSignUp, PASSWORD, signedInAs, signUp, watchErrors } from './helpers.ts';

test('creates an account, signs out and signs back in', async ({ page }) => {
  const name = await signUp(page);
  await page.getByRole('button', { name: /^Your account/ }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();

  await page.getByRole('button', { name: /^Sign in/ }).click();
  await page.getByLabel('Username').fill(name.toUpperCase());
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();

  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(signedInAs(page, name)).toBeVisible();

  await page.reload();
  await expect(signedInAs(page, name)).toBeVisible();
});

test('refuses a username that is taken', async ({ page, browser }) => {
  const name = await signUp(page);
  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await fillSignUp(other, name);
  await expect(other.getByRole('alert')).toContainText('taken');
  await other.context().close();
});

test('an account starts with the face you picked, and another one is one click away', async ({ page, context }) => {
  const errors = watchErrors(context);
  const faces = page.getByRole('radiogroup', { name: 'Change your face' }).getByRole('radio');
  const figure = (mask: string) => page.locator(`.figure img[src*="/${mask}-"]`);
  await page.goto('/');
  await expect(faces).toHaveCount(9);
  await expect(figure('wolf')).toBeVisible();
  await page.getByRole('radio', { name: 'Oni' }).check();
  await expect(figure('oni')).toBeVisible();
  await expect(figure('wolf')).toHaveCount(0);
  await expect(page.locator('.face-name')).toHaveText('Oni');
  const name = await fillSignUp(page);
  await expect(signedInAs(page, name)).toBeVisible();
  await expect(figure('oni')).toBeVisible();

  await page.getByRole('button', { name: 'Change your face' }).click();
  await expect(faces).toHaveCount(9);
  await expect(page.getByRole('radio', { name: 'Oni' })).toBeChecked();
  const worn = page.waitForResponse('**/api/collection/wear');
  await page.getByRole('radio', { name: 'Skull' }).check();
  await expect(figure('skull')).toBeVisible();
  await worn;
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Play with bots' })).toBeVisible();
  await page.reload();
  await expect(signedInAs(page, name)).toBeVisible();
  await expect(figure('skull')).toBeVisible();
  expect(errors).toEqual([]);
});

test('changes the password', async ({ page }) => {
  const name = await signUp(page);
  await page.getByRole('button', { name: /^Your account/ }).click();
  await page.getByRole('button', { name: 'Change password' }).click();
  await page.getByLabel('Current password').fill(PASSWORD);
  await page.getByLabel('New password').fill('a brand new one');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('Your password is changed.')).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: /^Sign in/ }).click();
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Password').fill('a brand new one');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(signedInAs(page, name)).toBeVisible();
});

test('signs out other devices at once when the password changes', async ({ page, browser }) => {
  const name = await signUp(page);
  await page.getByRole('button', { name: /^Play with bots/ }).click();
  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await other.getByRole('button', { name: /^Sign in/ }).click();
  await other.getByLabel('Username').fill(name);
  await other.getByLabel('Password').fill(PASSWORD);
  await other.getByRole('button', { name: 'Sign in', exact: true }).click();
  await other.getByRole('button', { name: `Your account, ${name}` }).click();
  await other.getByRole('button', { name: 'Change password' }).click();
  await other.getByLabel('Current password').fill(PASSWORD);
  await other.getByLabel('New password').fill('a new saloon 43');
  await other.getByRole('button', { name: 'Save password' }).click();
  await expect(other.getByText('Your password is changed.')).toBeVisible();
  // It used to look signed in, while every button answered that the server is not there.
  await expect(page.getByRole('button', { name: /^Sign in/ })).toBeVisible();
  await other.context().close();
});

test('says so when a table does not exist', async ({ page }) => {
  await signUp(page);
  await page.getByLabel('Table code or link').fill('nope');
  await page.getByRole('button', { name: 'Take a seat' }).click();
  await expect(page.getByRole('alert')).toContainText('not a table code');
  await page.getByLabel('Table code or link').fill('zzzzzz');
  await page.getByRole('button', { name: 'Take a seat' }).click();
  await expect(page.getByText('This table does not exist any more.')).toBeVisible();
  await expect(page).toHaveURL('/');
});
