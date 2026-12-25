import type { TableView } from '@poker/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Table } from '../src/table.ts';
import { ann, ben, onState, settings, setup } from './table-setup.ts';

/** Milliseconds until the cards of the first hand are dealt to two or three players and the first one can act. */
const DEALT = 6000;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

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

  /** Ann opens the table, Ben joins, and one of the two is thinking about the first move. */
  async function firstMove() {
    const { hooks } = setup();
    const save = vi.fn();
    const table = Table.create('aaaaaa', ann, settings, [], { ...hooks, save });
    let view = {} as TableView;
    table.enter(ann, onState((v) => { view = v; }));
    table.enter(ben, onState(() => {}));
    table.start('ann');
    await vi.advanceTimersByTimeAsync(DEALT);
    return { table, save, turn: view.hand!.turn!, latest: () => view };
  }

  it('gives more time to whoever is thinking when the host raises the limit', async () => {
    const { table, save, turn, latest } = await firstMove();
    const slow = latest().hand?.toAct;
    await vi.advanceTimersByTimeAsync(10_000);
    table.setTurnSeconds('ann', 60);
    expect(latest().settings.turnSeconds).toBe(60);
    const more = latest().hand!.turn!;
    expect(more).toMatchObject({ id: turn.id, totalMs: 60_000 });
    // The ten seconds are still gone, and so is the moment before them.
    expect(more.remainingMs).toBeGreaterThan(48_000);
    expect(more.remainingMs).toBeLessThanOrEqual(50_000);
    expect(save.mock.lastCall?.[0]).toMatchObject({ settings: { startingChips: 1000, smallBlind: 10, turnSeconds: 60 } });

    // Long past the old limit, the same person may still act.
    await vi.advanceTimersByTimeAsync(45_000);
    expect(latest().hand).toMatchObject({ toAct: slow, result: null });
    await vi.advanceTimersByTimeAsync(6000);
    expect(latest().hand?.result?.payouts[0]?.seat).not.toBe(slow);
  });

  it('lets a turn finish on the old clock when the host lowers the limit', async () => {
    const { table, turn, latest } = await firstMove();
    table.setTurnSeconds('ann', 90);
    await vi.advanceTimersByTimeAsync(20_000);
    table.setTurnSeconds('ann', 15);
    expect(latest().hand?.turn).toMatchObject({ id: turn.id, totalMs: 90_000 });
    // Going back and forth never adds up to more than the longest limit.
    table.setTurnSeconds('ann', 90);
    expect(latest().hand!.turn!.remainingMs).toBeLessThanOrEqual(70_000);
    table.setTurnSeconds('ann', 15);

    const seat = latest().hand!.toAct!;
    table.playerActs(seat === 0 ? 'ann' : 'ben', turn.id, { type: 'call' });
    expect(latest().hand?.turn).toMatchObject({ totalMs: 15_000, remainingMs: 15_000 });
  });

  it('does not disturb a bot that is thinking', async () => {
    const { hooks } = setup();
    const table = Table.create('aaaaaa', ann, settings, ['easy'], hooks);
    let view = {} as TableView;
    table.enter(ann, onState((v) => { view = v; }));
    table.start('ann');
    for (let i = 0; i < 400 && view.seats[view.hand?.toAct ?? 0]?.kind !== 'bot'; i++) {
      if (view.you.legal) table.playerActs('ann', view.hand!.turn!.id, { type: view.you.legal.canCheck ? 'check' : 'call' });
      await vi.advanceTimersByTimeAsync(100);
    }
    const { id } = view.hand!.turn!;
    table.setTurnSeconds('ann', 90);
    expect(view.hand?.turn).toMatchObject({ id, totalMs: 15_000 });
    await vi.advanceTimersByTimeAsync(5000);
    expect(view.hand?.turn?.id).not.toBe(id);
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
