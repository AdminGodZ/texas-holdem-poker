import { expect, type Page, test } from '@playwright/test';
import { playUntil, signUp, startBotGame } from './helpers.ts';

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
  expect(files()).toEqual(expect.arrayContaining(['card-deal-1.mp3', 'card-slam-1.mp3', 'river-tension.mp3', 'all-in.mp3']));
  const background = ['music-felt.mp3', 'music-steel.mp3', 'thunder-1.mp3'];
  expect(files().filter((file) => background.includes(file))).toEqual([]);

  await page.getByRole('slider', { name: 'Music' }).fill('15');
  await expect.poll(files).toEqual(expect.arrayContaining(background));
  const revision = sounds[0]!.search;
  expect(revision).toBeTruthy();
  expect(sounds.every((url) => url.search === revision)).toBe(true);
});

interface Played {
  file: string;
  seconds: number;
  at: number;
}

/** Plays until the last board card has been dealt and returns what was heard for the last two, with times in seconds. */
async function lastCards(page: Page, motion: 'full' | 'calm') {
  await page.addInitScript((picture) => {
    localStorage.setItem('poker-settings', JSON.stringify({ language: 'en', music: 0, motion: picture }));
    // Follows every recording from its address to the moment it is played.
    const files = new WeakMap<object, string>();
    const original = (owner: object, name: string): unknown => Object.getOwnPropertyDescriptor(owner, name)!.value;
    const read = original(Response.prototype, 'arrayBuffer') as (this: Response) => Promise<ArrayBuffer>;
    Response.prototype.arrayBuffer = async function () {
      const data = await read.call(this);
      files.set(data, new URL(this.url).pathname.split('/').at(-1)!);
      return data;
    };
    const decode = original(BaseAudioContext.prototype, 'decodeAudioData') as (this: BaseAudioContext, data: ArrayBuffer) => Promise<AudioBuffer>;
    BaseAudioContext.prototype.decodeAudioData = async function (data: ArrayBuffer) {
      const file = files.get(data) ?? '';
      const sound = await decode.call(this, data);
      files.set(sound, file);
      return sound;
    };
    const played: Played[] = [];
    const start = original(AudioBufferSourceNode.prototype, 'start') as (this: AudioBufferSourceNode, at: number) => void;
    AudioBufferSourceNode.prototype.start = function (at = 0) {
      played.push({ file: files.get(this.buffer!) ?? '', seconds: this.buffer!.duration, at });
      start.call(this, at);
    };
    let shaken = false;
    new MutationObserver(() => {
      if (!document.querySelector('.table-card[data-drama="river"]')) return;
      const moves = document.querySelector('.table-zoom')!.getAnimations();
      shaken ||= moves.some((move) => !(move instanceof CSSAnimation || move instanceof CSSTransition));
    }).observe(document, { subtree: true, childList: true });
    Object.assign(window, { heard: () => ({ played, shaken }) });
  }, motion);
  await signUp(page);
  await startBotGame(page, 3);
  const heard = () => page.evaluate(() => (window as unknown as { heard: () => { played: Played[]; shaken: boolean } }).heard());
  const find = (played: Played[], family: string) => played.find(({ file }) => file.startsWith(family));
  await playUntil(page, async () => find((await heard()).played, 'card-slam') !== undefined);
  const { played, shaken } = await heard();
  return {
    turn: { lift: find(played, 'turn-lift'), hit: find(played, 'turn-land') },
    river: { lift: find(played, 'river-lift'), hit: find(played, 'card-slam'), after: find(played, 'river-boom') ?? find(played, 'river-quake') },
    shaken,
  };
}

test('lands the last two cards exactly when their lifts end', async ({ page }) => {
  const { turn, river, shaken } = await lastCards(page, 'full');
  for (const { lift, hit } of [turn, river]) expect(Math.abs(hit!.at - lift!.at - lift!.seconds)).toBeLessThan(0.02);
  expect(river.after!.at).toBeCloseTo(river.hit!.at, 2);
  expect(shaken).toBe(true);
});

test('keeps the picture steady in calm mode, but not the sound', async ({ page }) => {
  const { turn, river, shaken } = await lastCards(page, 'calm');
  for (const { lift, hit } of [turn, river]) {
    expect(hit).toBeDefined();
    expect(lift).toBeUndefined();
  }
  expect(shaken).toBe(false);
});
