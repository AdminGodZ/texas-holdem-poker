import { type AddressInfo, connect, createServer, type Socket } from 'node:net';
import { expect, test } from '@playwright/test';
import { fillSignUp, myTurn, playUntil, signUp, startBotGame, watchErrors } from './helpers.ts';

test('two friends and a bot play at one table', async ({ page, browser, context }) => {
  const errors = watchErrors(context);
  const hostName = await signUp(page);
  await page.getByRole('button', { name: /^Play with friends/ }).click();
  await page.getByRole('button', { name: 'Open the table' }).click();
  await expect(page.getByRole('button', { name: 'Deal the cards' })).toBeDisabled();
  const link = await page.getByLabel('Invite link').inputValue();

  // The invite goes through sign-up and straight to the table.
  const guestContext = await browser.newContext();
  const guestErrors = watchErrors(guestContext);
  const guest = await guestContext.newPage();
  await guest.goto(link);
  await expect(guest.getByText('You are invited to a table.')).toBeVisible();
  const guestName = await fillSignUp(guest);
  await expect(guest.getByText(`Waiting for ${hostName} to deal the cards.`)).toBeVisible();
  await expect(page.locator('.tag', { hasText: guestName })).toBeVisible();

  await page.getByRole('button', { name: 'Hard' }).click();
  await expect(guest.locator('.tag')).toHaveCount(3);
  await page.getByRole('button', { name: 'Deal the cards' }).click();

  // Each sees their own two cards and the backs of everyone else's.
  for (const person of [page, guest]) {
    await expect(person.locator('.table-card .card-face')).toHaveCount(2);
    expect(await person.locator('.table-card').count()).toBeGreaterThanOrEqual(4);
  }

  await guest.getByRole('button', { name: 'React' }).click();
  await guest.getByRole('button', { name: 'Nice hand' }).click();
  await expect(page.locator('.reaction')).toHaveText('Nice hand');

  const finished = async (person: typeof page) => (await person.locator('.title-card[data-tone="win"]').count()) > 0;
  let done = false;
  await Promise.all([page, guest].map((person) => playUntil(person, async () => (done ||= await finished(person)))));

  await guest.getByRole('button', { name: 'Leave the table' }).click();
  await guest.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(guest).toHaveURL('/');
  // The seat is free as soon as the hand in progress is over, so the host plays on.
  await playUntil(page, async () => (await page.locator('.tag', { hasText: guestName }).count()) === 0);
  expect([...errors, ...guestErrors]).toEqual([]);
  await guestContext.close();
});

test('the host gives everyone more time in the middle of a hand', async ({ page, browser, context }) => {
  const errors = watchErrors(context);
  await signUp(page);
  await page.getByRole('button', { name: /^Play with friends/ }).click();
  await page.getByRole('button', { name: 'Change the table rules' }).click();
  await page.getByRole('radio', { name: '15 s' }).check();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Open the table' }).click();
  await expect(page.getByRole('button', { name: 'Deal the cards' })).toBeVisible();
  const guestContext = await browser.newContext();
  const guestErrors = watchErrors(guestContext);
  const guest = await guestContext.newPage();
  await guest.goto(page.url());
  await fillSignUp(guest);
  await page.getByRole('button', { name: 'Deal the cards' }).click();

  // Whoever is first has already picked an amount. More time must not take that away.
  await expect(page.locator('.tag[data-acting]')).toBeVisible();
  const first = (await myTurn(page).isVisible()) ? page : guest;
  const amount = myTurn(first).locator('.raise b');
  await myTurn(first).getByRole('button', { name: 'Pot', exact: true }).click();
  const picked = await amount.textContent();
  const left = first.locator('.tag[data-mine] .move b');
  expect(parseInt((await left.textContent()) ?? '')).toBeLessThanOrEqual(15);

  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio', { name: '15 s' })).toBeChecked();
  await dialog.getByRole('radio', { name: '90 s' }).check();
  await expect(guest.getByText('Everyone now has 90 seconds per move.')).toBeVisible();
  await expect(dialog.getByRole('radio', { name: '90 s' })).toBeChecked();
  await expect.poll(async () => parseInt((await left.textContent()) ?? '')).toBeGreaterThan(60);
  await expect(amount).toHaveText(picked!);
  await dialog.getByRole('button', { name: 'Close' }).click();

  // Guests see the new limit but cannot change it.
  await guest.getByRole('button', { name: 'Settings' }).click();
  await expect(guest.getByRole('dialog').getByRole('slider', { name: 'Music' })).toBeVisible();
  await expect(guest.getByRole('group', { name: 'Turn timer' })).toHaveCount(0);
  await guest.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await guest.getByRole('button', { name: 'Players and invites' }).click();
  await expect(guest.getByRole('dialog').getByText(/90 seconds per move/)).toBeVisible();
  await guest.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

  await myTurn(first).getByRole('button', { name: /^Call/ }).click();
  await expect(myTurn(first === page ? guest : page)).toBeVisible();
  expect([...errors, ...guestErrors]).toEqual([]);
  await guestContext.close();
});

test('the host pauses the game for everyone, while a guest can only take a break', async ({ page, browser }) => {
  const hostName = await signUp(page);
  await page.getByRole('button', { name: /^Play with friends/ }).click();
  await page.getByRole('radio', { name: '1', exact: true }).check({ force: true });
  await page.getByRole('button', { name: 'Open the table' }).click();
  await expect(page.getByRole('button', { name: 'Deal the cards' })).toBeVisible();
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(page.url());
  await fillSignUp(guest);
  await page.getByRole('button', { name: 'Deal the cards' }).click();

  await expect(guest.getByRole('button', { name: 'Pause the game' })).toHaveCount(0);
  await guest.getByRole('button', { name: 'Take a break' }).click();
  await expect(guest.getByText('You are taking a break')).toBeVisible();
  await guest.getByRole('button', { name: 'I am back' }).click();
  await expect(guest.getByText('You are taking a break')).toBeHidden();

  await page.getByRole('button', { name: 'Pause the game' }).dblclick();
  await expect(guest.getByText('The game is paused')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Take a break' })).toHaveCount(0);
  await expect(guest.locator('.tag-note', { hasText: 'Away' })).toHaveCount(0);
  await expect(guest.getByText(`${hostName} can continue the game.`)).toBeVisible();
  await expect(guest.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  const table = () => guest.locator('.tag-stack, .move, .hand-stage').allTextContents();
  await guest.waitForTimeout(1200);
  const frozen = await table();
  await guest.waitForTimeout(2500);
  expect(await table()).toEqual(frozen);

  // Nobody is stuck if the host loses the connection.
  await page.goto('about:blank');
  await expect(guest.getByText('The host is not connected')).toBeVisible();
  await guest.getByRole('button', { name: 'Continue' }).click();
  await expect(guest.getByText('The game is paused')).toBeHidden();
  await guest.context().close();
});

test('the host can remove someone', async ({ page, browser }) => {
  await signUp(page);
  await page.getByRole('button', { name: /^Play with friends/ }).click();
  await page.getByRole('button', { name: 'Open the table' }).click();
  await expect(page.getByRole('button', { name: 'Deal the cards' })).toBeVisible();
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(page.url());
  const guestName = await fillSignUp(guest);
  await page.getByRole('button', { name: 'Players and invites' }).click();
  await page.getByRole('button', { name: `Remove ${guestName}` }).click();
  await expect(guest.getByText('The host removed you from the table.')).toBeVisible();
  await expect(guest).toHaveURL('/');
  await guest.context().close();
});

test('leaving a table closes it in every window, and a link pasted with its message leads back', async ({ page, context }) => {
  await signUp(page);
  await page.getByRole('button', { name: /^Play with friends/ }).click();
  await page.getByRole('radio', { name: '1', exact: true }).check({ force: true });
  await page.getByRole('button', { name: 'Open the table' }).click();
  const link = await page.getByLabel('Invite link').inputValue();
  const other = await context.newPage();
  await other.goto(link);
  await expect(other.getByRole('button', { name: 'Deal the cards' })).toBeVisible();

  // Somebody else has to stay, or the table would be gone.
  const friend = await (await context.browser()!.newContext()).newPage();
  await friend.goto(link);
  await fillSignUp(friend);
  await expect(page.locator('.tag')).toHaveCount(3);
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(other.getByText('You left this table in another window.')).toBeVisible();
  await expect(other).toHaveURL('/');

  await other.getByLabel('Table code or link').fill(`Come and play! ${link}?from=chat See you`);
  await other.getByRole('button', { name: 'Take a seat' }).click();
  await expect(other).toHaveURL(link);
  await expect(other.getByText('to deal the cards.')).toBeVisible();
  await friend.context().close();
});

test('tries again when the server is there but cannot let anyone in yet', async ({ page, context }) => {
  let refusals = 0;
  await context.routeWebSocket(/socket\.io/, (line) => {
    const server = line.connectToServer();
    if (refusals++ > 1) return;
    line.onMessage((message) => {
      if (message === '40') line.send('44{"message":"The database did not answer"}');
      else server.send(message);
    });
  });
  await signUp(page);
  await startBotGame(page, 1);
  await expect(page.locator('.tag')).toHaveCount(2);
  expect(refusals).toBeGreaterThan(2);
});

test('gets back to the table after losing the connection', async ({ browser, baseURL }) => {
  // A real line to the server that can be cut. A simulated one ends without the error every browser reports.
  let down = false;
  let refused = 0;
  const ends = new Set<Socket>();
  const line = createServer((near) => {
    if (down) {
      refused++;
      return void near.destroy();
    }
    const far = connect(Number(new URL(baseURL!).port), 'localhost');
    for (const [end, other] of [[near, far], [far, near]] as const) {
      ends.add(end);
      end.on('error', () => other.destroy()).on('close', () => {
        ends.delete(end);
        other.destroy();
      });
      end.pipe(other);
    }
  });
  await new Promise<void>((ready) => line.listen(0, 'localhost', ready));
  const context = await browser.newContext({ baseURL: `http://localhost:${(line.address() as AddressInfo).port}` });
  const page = await context.newPage();

  await signUp(page);
  await page.getByRole('button', { name: /^Play with friends/ }).click();
  await page.getByRole('radio', { name: '2', exact: true }).check({ force: true });
  await page.getByRole('button', { name: 'Open the table' }).click();
  await expect(page.locator('.tag')).toHaveCount(3);

  down = true;
  for (const end of ends) end.destroy();
  await expect(page.getByText('Connection lost.')).toBeVisible();
  await expect.poll(() => refused, { timeout: 15_000 }).toBeGreaterThan(0);
  down = false;
  await expect(page.getByText('Connection lost.')).toBeHidden({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Deal the cards' }).click();
  await expect(page.locator('.table-card .card-face')).toHaveCount(2);
  await context.close();
  line.close();
});
