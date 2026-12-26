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
    expect(view.phase).toBe('waiting');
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

  it('stops the clock for everyone while the host pauses the game', async () => {
    const { table, save, turn, latest } = await firstMove();
    const slow = latest().hand!.toAct!;
    await vi.advanceTimersByTimeAsync(5000);
    table.setPaused('ann', true);
    const left = latest().hand!.turn!.remainingMs;
    expect(latest()).toMatchObject({ paused: true, phase: 'playing' });
    expect(left).toBeGreaterThan(8000);
    expect(left).toBeLessThanOrEqual(10_000);
    expect(save.mock.lastCall?.[0]).toMatchObject({ paused: true });

    // Ten minutes later nothing has moved, and nobody can use the time to act.
    await vi.advanceTimersByTimeAsync(600_000);
    table.react('ann', '👏');
    expect(vi.getTimerCount()).toBe(0);
    expect(() => table.playerActs(slow === 0 ? 'ann' : 'ben', turn.id, { type: 'call' })).toThrow('The game is paused.');
    table.setPaused('ann', true);
    expect(latest().hand).toMatchObject({ toAct: slow, result: null, turn: { id: turn.id, remainingMs: left } });

    table.setPaused('ann', false);
    expect(latest()).toMatchObject({ paused: false, hand: { turn: { id: turn.id, remainingMs: left, totalMs: 15_000 } } });
    await vi.advanceTimersByTimeAsync(left - 100);
    expect(latest().hand?.result).toBeNull();
    await vi.advanceTimersByTimeAsync(600);
    expect(latest().hand?.result?.payouts[0]?.seat).not.toBe(slow);
  });

  it('gives the full extra time when the limit is raised during a pause', async () => {
    const { table, turn, latest } = await firstMove();
    table.setPaused('ann', true);
    const left = latest().hand!.turn!.remainingMs;
    await vi.advanceTimersByTimeAsync(60_000);
    table.setTurnSeconds('ann', 60);
    expect(latest().hand?.turn).toEqual({ id: turn.id, totalMs: 60_000, remainingMs: left + 45_000 });
    table.setPaused('ann', false);
    await vi.advanceTimersByTimeAsync(left + 44_000);
    expect(latest().hand?.turn?.id).toBe(turn.id);
  });

  it('stops the dealer and the bots as well, and plays on exactly where it was', async () => {
    const play = async (breaks: boolean) => {
      const { hooks } = setup();
      const table = Table.create('aaaaaa', ann, { ...settings, startingChips: 10000 }, ['easy', 'medium', 'hard'], hooks);
      let view = {} as TableView;
      const seen: string[] = [];
      table.enter(ann, onState((v) => {
        view = v;
        const now = JSON.stringify([v.hand?.number, v.hand?.board, v.hand?.toAct, v.seats.map((s) => [s?.stack, s?.hand?.bet])]);
        if (seen.at(-1) !== now) seen.push(now);
      }));
      table.start('ann');
      for (let step = 0; step < 160; step++) {
        await vi.advanceTimersByTimeAsync(700);
        if (breaks) {
          const before = seen.length;
          table.setPaused('ann', true);
          await vi.advanceTimersByTimeAsync(20_000);
          expect(seen).toHaveLength(before);
          table.setPaused('ann', false);
        }
        if (view.you.legal) table.playerActs('ann', view.hand!.turn!.id, { type: view.you.legal.canCheck ? 'check' : 'call' });
      }
      table.close();
      return seen;
    };
    const smooth = await play(false);
    expect(smooth.length).toBeGreaterThan(40);
    expect(await play(true)).toEqual(smooth);
  });

  it('lets only the host pause, but nobody is stuck when the host is gone', async () => {
    const { hooks } = setup();
    const table = Table.create('aaaaaa', ann, settings, [], hooks);
    let view = {} as TableView;
    const disconnect = table.enter(ann, onState(() => {}));
    table.enter(ben, onState((v) => { view = v; }));
    table.start('ann');
    expect(() => table.setPaused('ben', true)).toThrow('Only the host');
    table.setPaused('ann', true);
    expect(view.you.mayResume).toBe(false);
    expect(() => table.setPaused('ben', false)).toThrow('Only the host');
    disconnect();
    expect(view).toMatchObject({ paused: true, you: { mayResume: true } });
    table.setPaused('ben', false);
    await vi.advanceTimersByTimeAsync(DEALT);
    expect(view.hand?.turn).not.toBeNull();

    // A host who leaves for good folds, passes the role on and does not set the clocks going again.
    table.setPaused('ann', true);
    table.leave('ann');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(view).toMatchObject({ paused: true, you: { isHost: true }, hand: { number: 1 } });
    table.setPaused('ben', false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(view).toMatchObject({ phase: 'waiting', hand: null });
  });

  it('is still paused after a server restart, and deals once the host continues', async () => {
    const { hooks } = setup();
    const before = Table.create('aaaaaa', ann, settings, ['easy'], hooks);
    before.enter(ann, onState(() => {}));
    before.start('ann');
    before.setPaused('ann', true);
    const snapshot = before.snapshot();
    before.close();

    const table = new Table(snapshot, hooks);
    let view = {} as TableView;
    table.enter(ann, onState((v) => { view = v; }));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(view).toMatchObject({ paused: true, hand: null });
    table.setPaused('ann', false);
    expect(view).toMatchObject({ paused: false, phase: 'playing' });
    await vi.advanceTimersByTimeAsync(DEALT);
    expect(view.hand?.turn?.remainingMs).toBeGreaterThan(14_000);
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

  it('moves on at once when someone takes a break during their own turn', async () => {
    const table = Table.create('aaaaaa', ann, settings, [], setup().hooks);
    const views: Record<string, TableView> = {};
    table.enter(ann, onState((view) => { views.ann = view; }));
    table.enter(ben, onState((view) => { views.ben = view; }));
    table.start('ann');
    await vi.advanceTimersByTimeAsync(8000);
    const [acting, other] = views.ann!.you.legal ? ['ann', 'ben'] as const : ['ben', 'ann'] as const;
    // The blinds are not matched yet, so whoever goes away gives up the hand.
    table.setAway(acting, true);
    expect(views[other]!.hand?.result?.payouts).toHaveLength(1);
    expect(views[acting]!.you).toMatchObject({ away: true, legal: null });
  });

  it('makes no move for someone who takes a break during a pause until the game goes on', async () => {
    const { table, latest } = await firstMove();
    const { toAct } = latest().hand!;
    table.setPaused('ann', true);
    table.setAway(toAct === 0 ? 'ann' : 'ben', true);
    expect(latest().hand).toMatchObject({ toAct, result: null });
    table.setPaused('ann', false);
    expect(latest().hand?.result?.payouts).toHaveLength(1);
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
    expect(records).toEqual([{ userId: 'ann', won: false, payout: 0, net: -blind!, gold: 0, feats: [] }]);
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
