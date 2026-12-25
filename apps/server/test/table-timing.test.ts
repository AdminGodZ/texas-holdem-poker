import type { TableView } from '@poker/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HandRecord } from '../src/accounts.ts';
import { type Listener, Table, type TableHooks } from '../src/table.ts';

const ann = { id: 'ann', username: 'Ann' };
const ben = { id: 'ben', username: 'Ben' };
const settings = { startingChips: 1000, smallBlind: 10, turnSeconds: 15 } as const;
/** Milliseconds until the cards of the first hand are dealt to two or three players and the first one can act. */
const DEALT = 6000;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const onState = (state: Listener['state']): Listener => ({ state, reaction: () => {}, removed: () => {} });

function setup() {
  let seed = 1;
  const records: HandRecord[] = [];
  const empty = vi.fn();
  const hooks: TableHooks = {
    randomInt: (max) => {
      seed = (seed * 48271) % 2147483647;
      return seed % max;
    },
    pace: 1,
    save: () => {},
    handFinished: (hand) => records.push(...hand),
    empty,
  };
  return { hooks, records, empty };
}

describe('turn timer', () => {
  it('folds for a player who runs out of time and marks them away after two missed turns', async () => {
    const { hooks } = setup();
    const table = Table.create('aaaaaa', ann, settings, [], hooks);
    let view = {} as TableView;
    table.enter(ann, onState((v) => { view = v; }));
    table.enter(ben, onState(() => {}));
    table.start('ann');
    await vi.advanceTimersByTimeAsync(DEALT);
    expect(view.hand?.turn?.totalMs).toBe(15000);
    const slow = view.hand?.toAct;

    await vi.advanceTimersByTimeAsync(13_000);
    expect(view.hand?.result).toBeNull();
    await vi.advanceTimersByTimeAsync(3000);
    expect(view.hand?.result?.payouts[0]?.seat).not.toBe(slow);

    await vi.advanceTimersByTimeAsync(200_000);
    expect(view.phase).toBe('paused');
    expect(view.seats.some((s) => s?.away)).toBe(true);
  });

  it('pauses when nobody is connected and carries on when someone returns', async () => {
    const { hooks } = setup();
    const table = Table.create('aaaaaa', ann, settings, ['easy', 'easy'], hooks);
    const leave = table.enter(ann, onState(() => {}));
    table.start('ann');
    await vi.advanceTimersByTimeAsync(DEALT);
    leave();
    await vi.advanceTimersByTimeAsync(300_000);
    const hands = table.snapshot().handNumber;
    await vi.advanceTimersByTimeAsync(300_000);
    expect(table.snapshot().handNumber).toBe(hands);
    expect(table.idleFor()).toBeGreaterThan(500_000);

    let view = {} as TableView;
    table.enter(ann, onState((v) => { view = v; }));
    await vi.advanceTimersByTimeAsync(100);
    expect(view.phase).toBe('playing');
    expect(view.hand?.number).toBe(hands + 1);
  });

  it('does not hold up the table for someone on a break', async () => {
    const { hooks } = setup();
    const table = Table.create('aaaaaa', ann, settings, [], hooks);
    let view = {} as TableView;
    table.enter(ann, onState((v) => { view = v; }));
    table.enter(ben, onState(() => {}));
    table.start('ann');
    await vi.advanceTimersByTimeAsync(DEALT / 2);
    table.setAway('ann', true);
    table.setAway('ben', true);
    // The whole hand takes less time than a single turn would if the table waited for the clock.
    await vi.advanceTimersByTimeAsync(DEALT / 2 + 13_000);
    expect(view.hand?.result).not.toBeNull();
  });

  it('counts a hand as lost for the last person to leave during it', () => {
    const { hooks, records } = setup();
    const table = Table.create('aaaaaa', ann, settings, ['easy'], hooks);
    let view = {} as TableView;
    table.enter(ann, onState((v) => { view = v; }));
    table.start('ann');
    const blind = view.seats[0]?.hand?.bet;
    expect(blind).toBeGreaterThan(0);
    table.leave('ann');
    expect(records).toEqual([{ userId: 'ann', won: false, payout: 0, net: -blind! }]);
  });

  it('plays on when someone leaves in the middle of a hand, and closes once everyone has left', async () => {
    const { hooks, records, empty } = setup();
    const table = Table.create('aaaaaa', ann, settings, ['easy'], hooks);
    let view = {} as TableView;
    table.enter(ann, onState(() => {}));
    table.enter(ben, onState((v) => { view = v; }));
    table.start('ann');
    await vi.advanceTimersByTimeAsync(DEALT);
    table.leave('ann');
    await vi.advanceTimersByTimeAsync(120_000);
    expect(view.you.isHost).toBe(true);
    expect(view.seats.some((s) => s?.name === 'Ann')).toBe(false);
    expect(records.some((r) => r.userId === 'ann')).toBe(true);
    table.leave('ben');
    expect(empty).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
