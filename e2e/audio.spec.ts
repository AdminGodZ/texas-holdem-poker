import { expect, test } from '@playwright/test';

test('keeps the table sounds but skips music and weather when music is at zero', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('poker-settings', JSON.stringify({ language: 'en', music: 0 })));
  const sounds: URL[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/sounds/')) sounds.push(url);
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  const files = () => sounds.map((url) => url.pathname.slice('/sounds/'.length));
  await expect.poll(files).toContain('your-turn.mp3');
  expect(files()).toContain('card-deal-1.mp3');
  const background = ['music-felt.mp3', 'music-steel.mp3', 'thunder-1.mp3', 'river-tension.mp3', 'all-in.mp3'];
  expect(files().filter((file) => background.includes(file))).toEqual([]);

  await page.getByRole('slider', { name: 'Music' }).fill('15');
  await expect.poll(files).toEqual(expect.arrayContaining(background));
  const revision = sounds[0]!.search;
  expect(revision).toBeTruthy();
  expect(sounds.every((url) => url.search === revision)).toBe(true);
});
