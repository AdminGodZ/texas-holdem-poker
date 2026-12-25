import type { TableView } from '@poker/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Table, type TableSnapshot } from '../src/table.ts';
import { ann, ben, onState, settings, setup } from './table-setup.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const person = ({ id, username }: typeof ann, stack: number) => ({ id, name: username, kind: 'human', level: null, stack, away: false }) as const;
const bot = (name: string, stack: number) => ({ id: `bot:${name}`, name, kind: 'bot', level: 'easy', stack, away: false }) as const;

/** A table in the middle of a game. Ann is the host. */
const running = (seats: TableSnapshot['seats']): Table =>
  new Table({ id: 'aaaaaa', settings, hostId: 'ann', started: true, button: 0, handNumber: 9, seats }, setup().hooks);

function watch(table: Table, user: typeof ann) {
  const seen: TableView[] = [];
  const stop = table.enter(user, onState((view) => { seen.push(view); }));
  return { seen, stop, latest: () => seen.at(-1)! };
}
const stackOf = (view: TableView, name: string) => view.seats.find((seat) => seat?.name === name)?.stack;

/** Ann calls everything, or goes all in at every chance, until something happens. */
async function play(table: Table, latest: () => TableView, done: () => boolean, allIn = false): Promise<void> {
  for (let second = 0; second < 4000 && !done(); second++) {
    const { hand, you: { legal } } = latest();
    if (legal && hand?.turn) {
      const raise = allIn && legal.raise;
      table.playerActs('ann', hand.turn.id, raise ? { type: 'raise', to: raise.max } : { type: legal.canCheck ? 'check' : 'call' });
    }
    await vi.advanceTimersByTimeAsync(1000);
  }
}

describe('running out of chips', () => {
  it('never deals a bot in again and never gives it new chips', async () => {
    const table = running([person(ann, 1000), bot('Dusty', 0), bot('Colt', 1000)]);
    const { seen, latest } = watch(table, ann);
    await play(table, latest, () => table.snapshot().handNumber === 12);
    expect(table.snapshot().handNumber).toBe(12);
    expect(seen.every((view) => stackOf(view, 'Dusty') === 0 && view.seats[1]?.hand === null)).toBe(true);
  });

  it('lets a person who is out watch the others, also after leaving and coming back', async () => {
    const table = running([person(ann, 1000), person(ben, 0), bot('Colt', 1000)]);
    const host = watch(table, ann);
    const guest = watch(table, ben);
    await vi.advanceTimersByTimeAsync(5000);
    expect(guest.latest().phase).toBe('playing');
    expect(guest.latest().you).toMatchObject({ seat: 1, out: true });
    expect(guest.latest().seats[1]?.hand).toBeNull();

    guest.stop();
    table.leave('ben');
    expect(stackOf(host.latest(), 'Ben')).toBeUndefined();
    // Neither coming back nor a restart of the server in between makes a difference.
    const restarted = new Table(table.snapshot(), setup().hooks);
    for (const again of [table, restarted]) {
      const back = watch(again, ben);
      expect(back.latest().you.out).toBe(true);
      expect(stackOf(back.latest(), 'Ben')).toBe(0);
    }
  });

  it('gives back exactly the chips someone left with', () => {
    const table = running([person(ann, 700), person(ben, 1300)]);
    table.leave('ben');
    expect(stackOf(watch(table, ben).latest(), 'Ben')).toBe(1300);
  });

  it('ends once one player has everything, and only the host can start a new game', async () => {
    const table = running([person(ann, 3000), person(ben, 0), bot('Colt', 0)]);
    const host = watch(table, ann);
    watch(table, ben);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(host.latest()).toMatchObject({ phase: 'over', hand: null });
    expect(host.latest().you.out).toBe(false);

    expect(() => { table.restart('ben'); }).toThrow('Only the host');
    table.restart('ann');
    expect(host.latest()).toMatchObject({ phase: 'playing', hand: { number: 1 } });
    expect(host.latest().seats.filter((seat) => seat?.hand)).toHaveLength(3);
    expect(() => { table.restart('ann'); }).toThrow('not over');
  });

  it('ends when only bots have chips left instead of letting them play alone', async () => {
    const table = running([person(ann, 0), bot('Dusty', 1500), bot('Colt', 1500)]);
    const { seen, latest } = watch(table, ann);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(latest()).toMatchObject({ phase: 'over', you: { out: true } });
    expect(seen.every((view) => view.hand === null)).toBe(true);
  });

  it('waits for someone who still has chips but is not here', () => {
    const table = running([person(ann, 0), person(ben, 1500), bot('Colt', 1500)]);
    expect(watch(table, ann).latest().phase).toBe('waiting');
  });

  it('gives a newcomer the seat of a bot that is out before that of one still playing', () => {
    const others = Array.from({ length: 6 }, (_, i) => bot(`Bot ${i}`, 1000));
    const table = running([person(ann, 1000), ...others, bot('Dusty', 0)]);
    const view = watch(table, ben).latest();
    expect(view.you.seat).toBe(7);
    expect(stackOf(view, 'Ben')).toBe(1000);
  });

  it('does not take the seat of a bot that is still playing for someone without chips', async () => {
    const bots = ['Colt', 'Sage', 'Tex', 'Hank', 'Boone', 'Willa'].map((name) => bot(name, 1000));
    const table = running([person(ann, 1000), person(ben, 0), ...bots]);
    const { latest } = watch(table, ann);
    table.leave('ben');
    const stranger = watch(table, { id: 'eve', username: 'Eve' });
    expect(stranger.latest().you.seat).toBe(1);

    const back = watch(table, ben);
    await play(table, latest, () => table.snapshot().handNumber === 11);
    expect(back.latest().you).toMatchObject({ seat: null, queue: 1, out: true });
    expect(latest().seats.filter((seat) => seat?.kind === 'bot')).toHaveLength(6);
  });

  it('plays a whole game to its end without a single chip coming or going', async () => {
    const { hooks } = setup();
    const table = Table.create('aaaaaa', ann, settings, ['easy', 'medium', 'hard'], hooks);
    const { seen, latest } = watch(table, ann);
    table.start('ann');
    await play(table, latest, () => latest().phase === 'over', true);
    expect(latest().phase).toBe('over');
    for (const view of seen) {
      const chips = view.seats.reduce((sum, seat) => sum + (seat?.stack ?? 0), 0);
      expect(chips + (view.hand && !view.hand.result ? view.hand.pot : 0)).toBe(4000);
    }
  });
});
