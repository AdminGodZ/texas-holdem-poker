import { expect, type Page, test } from '@playwright/test';
import { newName, PASSWORD, signUp } from './helpers.ts';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('uses the browser language and remembers the language and music chosen in settings', async ({ browser }) => {
  const page = await browser.newPage({ locale: 'de-CH' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await button(page, 'Einstellungen').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('slider', { name: 'Musik' })).toHaveValue('15');
  await expect(dialog.getByRole('slider', { name: 'Effekte' })).toHaveValue('80');
  await expect(dialog.getByRole('img', { name: 'Kreuz-Dame' })).toHaveText('D');
  await dialog.getByRole('slider', { name: 'Musik' }).fill('55');
  await dialog.getByRole('button', { name: 'English' }).click();
  await expect(dialog.getByRole('img', { name: 'queen of clubs' })).toHaveText('Q');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await button(page, 'Settings').click();
  await expect(dialog.getByRole('slider', { name: 'Music' })).toHaveValue('55');
  await page.close();
});

test('keeps browsers from translating the page, which would freeze chips and clocks', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('translate', 'no');
  await expect(page.locator('meta[name="google"]')).toHaveAttribute('content', 'notranslate');
});

test('lowers the old music default while keeping custom volume and deck settings', async ({ page }) => {
  await page.goto('/');
  for (const [old, expected] of [[0.55, 15], [0.3, 30], [0, 0]] as const) {
    await page.evaluate((music) => localStorage.setItem('poker-settings', JSON.stringify({ music, deck: 'four', effects: 0.4 })), old);
    await page.reload();
    await button(page, 'Settings').click();
    await expect(page.getByRole('slider', { name: 'Music' })).toHaveValue(String(expected));
    await expect(page.getByRole('slider', { name: 'Effects' })).toHaveValue('40');
    await expect(page.getByRole('switch', { name: /Four-colour/ })).toBeChecked();
  }
});

test('translates live errors and form fields without clearing the username', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Deutsch').click();
  await button(page, 'Konto erstellen').click();
  await page.getByLabel('Benutzername').fill('ab');
  await page.getByLabel('Passwort').fill(PASSWORD);
  await button(page, 'Konto erstellen').click();
  await expect(page.getByRole('alert')).toContainText('mindestens 3 Zeichen');
  await button(page, 'English').click();
  await expect(page.getByLabel('Username')).toHaveValue('ab');
  await expect(page.getByRole('alert')).toContainText('at least 3 characters');
});

test('English and German players share a hand and can switch languages without rejoining', async ({ page, browser }) => {
  const host = await signUp(page);
  await button(page, 'Play with friends').click();
  await button(page, 'Open the table').click();
  const guest = await browser.newPage({ locale: 'de-DE' });
  const link = await page.getByLabel('Invite link').inputValue();
  await guest.goto(link);
  await expect(guest.getByText(/Du wurdest an einen Tisch eingeladen/)).toBeVisible();
  await button(guest, 'Konto erstellen').click();
  await guest.getByLabel('Benutzername').fill(newName());
  await guest.getByLabel('Passwort').fill(PASSWORD);
  await button(guest, 'Konto erstellen').click();
  await expect(guest.getByText(`Warte, bis ${host} die Karten gibt.`)).toBeVisible();
  await expect(guest.locator('.tag[data-mine] .tag-stack')).toHaveText('1.000');
  await button(page, 'Deal the cards').click();
  const cards = guest.locator('.table-card[data-mine] .card-face');
  await expect(cards).toHaveCount(2);
  const hand = await cards.evaluateAll((items) => items.map((card) => card.outerHTML));
  await button(guest, 'Reagieren').click();
  await button(guest, 'Gute Hand').click();
  await expect(page.locator('.reaction')).toHaveText('Nice hand');
  await expect(guest.locator('.reaction')).toHaveText('Gute Hand');
  await expect(guest.locator('.tag[data-acting]')).toBeVisible();
  const active = await guest.locator('.tag[data-acting]').getAttribute('data-mine');
  const sockets: string[] = [];
  guest.on('websocket', (socket) => sockets.push(socket.url()));
  await button(guest, 'Einstellungen').click();
  const dialog = guest.getByRole('dialog');
  await dialog.getByRole('button', { name: 'English' }).click();
  await expect(guest.locator('.tag[data-mine] .tag-name')).toHaveText('You');
  await dialog.getByRole('button', { name: 'Deutsch' }).click();
  await button(guest, 'Schließen').click();
  await expect(guest).toHaveURL(link);
  await expect(guest.locator('.tag[data-mine] .tag-name')).toHaveText('Du');
  expect(await guest.locator('.tag[data-acting]').getAttribute('data-mine')).toBe(active);
  expect(await cards.evaluateAll((items) => items.map((card) => card.outerHTML))).toEqual(hand);
  expect(sockets).toEqual([]);

  // Nobody bets after the blinds. Both languages must describe the same showdown.
  const hostTurn = page.getByRole('group', { name: 'Your turn', exact: true });
  const guestTurn = guest.getByRole('group', { name: 'Dein Zug', exact: true });
  const win = guest.locator('.title-card[data-tone="win"]');
  // Heads-up, the button calls first pre-flop and acts last on every later street.
  const hostMove = hostTurn.getByRole('button', { name: /^(Call|Check)/ });
  const guestMove = guestTurn.getByRole('button', { name: /^(Mitgehen|Schieben)/ });
  const [dealer, bigBlind] = active ? [guestMove, hostMove] : [hostMove, guestMove];
  await dealer.click();
  await bigBlind.click();
  for (const street of ['flop', 'turn', 'river']) {
    await expect(guest.locator('.hand-stage strong')).toHaveText(street);
    await bigBlind.click();
    await dealer.click();
  }
  await expect(win.locator('strong')).toHaveText(/gewinn|teil/);
  await expect(win.locator('span')).toHaveText(/hoch|Paar|Zwei|Drei|Vier|Full House|Royal Flush/);
  await guest.close();
});
