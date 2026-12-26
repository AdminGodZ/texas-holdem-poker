import type { Quip, TableView } from '@poker/protocol';
import { PACE } from '@poker/protocol/pace';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Listener, Table, type TableSnapshot } from '../src/table.ts';
import { ann, ben, onState, settings, setup } from './table-setup.ts';

const DEALT = 6000;
const cara = { id: 'cara', username: 'Cara' };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** People at a table of their own, each with the latest picture they were sent. */
async function friends(people = [ann, ben], change: Partial<TableSnapshot['settings']> = {}) {
  const { hooks } = setup();
  const save = vi.fn<(snapshot: TableSnapshot) => void>();
  const table = Table.create('aaaaaa', people[0]!, { ...settings, ...change }, [], { ...hooks, save });
  const views: Record<string, TableView> = {};
  const history: TableView[] = [];
  for (const person of people) {
    table.enter(person, onState((view) => {
      views[person.id] = view;
      history.push(view);
    }));
  }
  table.start(people[0]!.id);
  await vi.advanceTimersByTimeAsync(DEALT);
  const acting = () => {
    const seat = views[people[0]!.id]!.hand!.toAct!;
    return people.find((person) => views[person.id]!.you.seat === seat)!.id;
  };
  const act = (action: Parameters<Table['playerActs']>[2]) => {
    const who = acting();
    table.playerActs(who, views[who]!.hand!.turn!.id, action);
    return who;
  };
  return { table, hooks, save, views, history, acting, act };
}

describe('showing cards after everyone folded', () => {
  it('shows only the cards the winner picks, to everyone, and gives time to look', async () => {
    const { table, views, act } = await friends();
    const loser = act({ type: 'fold' });
    const winner = loser === 'ann' ? 'ben' : 'ann';
    const seat = views[winner]!.you.seat!;
    const cards = views[winner]!.seats[seat]!.hand!.cards;
    expect(views[winner]!.you.show).toMatchObject({ remainingMs: 5200 });
    expect(views[loser]!.you.show).toBeNull();
    expect(views[loser]!.seats[seat]!.hand!.cards).toEqual([null, null]);

    await vi.advanceTimersByTimeAsync(4000);
    table.showCards(winner, 1, [1]);
    expect(views[loser]!.seats[seat]!.hand!.cards).toEqual([null, cards[1]]);
    expect(views[loser]!.hand).toMatchObject({ number: 1, bared: [1] });
    // The next hand would have been due after 1.2 seconds.
    await vi.advanceTimersByTimeAsync(3000);
    expect(views[loser]!.hand!.number).toBe(1);
    table.showCards(winner, 1, [0, 1]);
    expect(views[loser]!.seats[seat]!.hand!.cards).toEqual(cards);
    expect(views[winner]!.you.show).toBeNull();

    // There is nothing left to show, so the game cannot be held up any longer.
    await vi.advanceTimersByTimeAsync(3000);
    table.showCards(winner, 1, [0, 1]);
    await vi.advanceTimersByTimeAsync(500);
    expect(views[loser]!.hand).toMatchObject({ number: 2, bared: [] });
    expect(views[loser]!.seats[seat]!.hand!.cards).toEqual([null, null]);
  });

  it('refuses everyone else, late clicks and clicks during a hand', async () => {
    const { table, views, act } = await friends([ann, ben, cara]);
    expect(() => table.showCards('ann', 1, [0])).toThrow('Too late');
    const first = act({ type: 'fold' });
    expect(() => table.showCards(first, 1, [0, 1])).toThrow('Too late');
    const second = act({ type: 'fold' });
    const winner = ['ann', 'ben', 'cara'].find((id) => id !== first && id !== second)!;
    for (const loser of [first, second]) expect(() => table.showCards(loser, 1, [0, 1])).toThrow('Too late');
    // The click was meant for another hand.
    expect(() => table.showCards(winner, 2, [0, 1])).toThrow('Too late');
    const seat = views[winner]!.you.seat!;
    expect(views[first]!.seats[seat]!.hand!.cards).toEqual([null, null]);
    await vi.advanceTimersByTimeAsync(DEALT + 5200);
    expect(() => table.showCards(winner, 1, [0, 1])).toThrow('Too late');
    expect(views[winner]!.hand!.bared).toEqual([]);
  });

  it('waits while the game is paused', async () => {
    const { table, views, act } = await friends();
    const winner = act({ type: 'fold' }) === 'ann' ? 'ben' : 'ann';
    table.setPaused('ann', true);
    expect(() => table.showCards(winner, 1, [0])).toThrow('paused');
    await vi.advanceTimersByTimeAsync(60_000);
    table.setPaused('ann', false);
    table.showCards(winner, 1, [0]);
    expect(views[winner]!.hand!.bared).toEqual([0]);
  });
});

describe('chances when everyone is all in', () => {
  it('appear only once all hands are open, agree for everyone and end with the last card', async () => {
    const { views, history, act } = await friends([ann, ben, cara]);
    const folded = act({ type: 'fold' });
    act({ type: 'raise', to: 1000 });
    act({ type: 'call' });
    await vi.advanceTimersByTimeAsync(40_000);

    const withOdds = history.filter((view) => view.seats.some((seat) => seat?.hand?.odds != null));
    expect(withOdds.length).toBeGreaterThan(3);
    for (const view of withOdds) {
      expect(view.hand).toMatchObject({ runout: true, toAct: null, result: null });
      expect(view.hand!.board.length).toBeLessThan(5);
      const open = view.seats.filter((seat) => seat?.hand && !seat.hand.folded);
      expect(open).toHaveLength(2);
      for (const seat of open) expect(seat!.hand!.cards).not.toContain(null);
      const sum = open.reduce((total, seat) => total + seat!.hand!.odds!, 0);
      expect(sum).toBeGreaterThanOrEqual(99);
      expect(sum).toBeLessThanOrEqual(101);
      // Whoever folded has no chance, and learns nothing about the cards they threw away.
      expect(view.seats[views[folded]!.you.seat!]!.hand?.odds ?? null).toBeNull();
    }
    for (const board of [0, 3, 4]) {
      const numbers = withOdds.filter((view) => view.hand!.board.length === board).map((view) => view.seats.map((seat) => seat?.hand?.odds ?? null).join());
      expect(new Set(numbers).size, `${board} cards on the table`).toBe(1);
    }
  });

  it('are never sent while anyone can still bet', async () => {
    const { table, views, history, act } = await friends([ann, ben, cara]);
    table.playerActs(...firstMove(views), { type: 'call' });
    act({ type: 'raise', to: 500 });
    act({ type: 'call' });
    await vi.advanceTimersByTimeAsync(100);
    for (const view of history) {
      if (view.hand?.runout) continue;
      expect(view.seats.every((seat) => (seat?.hand?.odds ?? null) === null)).toBe(true);
    }
  });
});

describe('the last cards when everyone is all in', () => {
  /** Seconds from now until the first picture that fits, as everyone at the table sees it. */
  async function until(views: Record<string, TableView>, fits: (hand: NonNullable<TableView['hand']>) => boolean): Promise<number> {
    for (let ms = 0; ms < 20_000; ms += 10) {
      if (fits(views.ann!.hand!)) return ms / 1000;
      await vi.advanceTimersByTimeAsync(10);
    }
    throw new Error('It never came to that');
  }

  it('follow each other as soon as the one before has landed', async () => {
    const { views, act } = await friends();
    act({ type: 'raise', to: 1000 });
    act({ type: 'call' });
    expect(views.ann!.hand).toMatchObject({ runout: true, board: [] });
    const cards = (count: number) => until(views, (hand) => hand.board.length === count);

    // There is time to read the hands that were turned over, but only once.
    const flop = await cards(3);
    expect(flop).toBeGreaterThan(2);
    expect(flop).toBeLessThan(3);

    const lands = { flop: PACE.flopTurn + 2 * PACE.flopGap + PACE.flip, turn: PACE.turn, river: PACE.riverAllIn };
    const turn = await cards(4);
    const river = await cards(5);
    for (const rest of [turn - lands.flop, river - lands.turn]) {
      expect(rest).toBeGreaterThan(0.3);
      expect(rest).toBeLessThan(1);
    }
    const end = (await until(views, (hand) => hand.result !== null)) - lands.river;
    expect(end).toBeGreaterThan(1);
    expect(end).toBeLessThan(2);
  });

  it('do not hold up the result when there are none left', async () => {
    const { views, act } = await friends();
    act({ type: 'call' });
    act({ type: 'check' });
    for (const count of [3, 4, 5]) {
      await until(views, (hand) => hand.board.length === count && hand.turn !== null);
      if (count === 5) break;
      act({ type: 'check' });
      act({ type: 'check' });
    }
    act({ type: 'raise', to: 980 });
    act({ type: 'call' });
    expect(views.ann!.hand).toMatchObject({ runout: true, street: 'river', result: null });
    expect(await until(views, (hand) => hand.result !== null)).toBeLessThan(2.5);
  });
});

/** Who acts first and in which turn, as everyone sees it. */
function firstMove(views: Record<string, TableView>): [string, number] {
  const [id, view] = Object.entries(views).find(([, v]) => v.you.seat === v.hand!.toAct)!;
  return [id, view.hand!.turn!.id];
}

describe('rising blinds', () => {
  const playHands = async (act: (action: { type: 'fold' }) => string, count: number) => {
    for (let i = 0; i < count; i++) {
      act({ type: 'fold' });
      await vi.advanceTimersByTimeAsync(5200 + DEALT);
    }
  };

  it('go up every five hands and start over with a new game', async () => {
    const { save, views, act } = await friends([ann, ben], { rising: true, startingChips: 10000 });
    expect(views.ann!.blinds).toEqual({ small: 10, upIn: 5 });
    await playHands(act, 4);
    expect(views.ann).toMatchObject({ hand: { number: 5 }, blinds: { small: 10, upIn: 1 } });
    await playHands(act, 1);
    expect(views.ann).toMatchObject({ hand: { number: 6 }, blinds: { small: 15, upIn: 5 } });
    expect(views.ann!.seats.map((seat) => seat?.hand?.bet).filter((bet) => bet !== undefined).sort((a, b) => a - b)).toEqual([15, 30]);
    expect(views.ann!.settings.smallBlind).toBe(10);

    // The server restarts during hand 8, which is then dealt again with the same blinds.
    await playHands(act, 2);
    expect(views.ann).toMatchObject({ hand: { number: 8 }, blinds: { small: 15, upIn: 3 } });
    const loaded = new Table(save.mock.lastCall![0], setup().hooks);
    loaded.enter(ann, onState((view) => { views.ann = view; }));
    loaded.enter(ben, onState(() => {}));
    await vi.advanceTimersByTimeAsync(DEALT);
    expect(views.ann).toMatchObject({ hand: { number: 8 }, blinds: { small: 15, upIn: 3 } });
  });

  it('can be turned on by the host in the middle of a game, and count from there', async () => {
    const { table, views, act } = await friends([ann, ben], { startingChips: 10000 });
    await playHands(act, 7);
    expect(views.ben!.blinds).toEqual({ small: 10, upIn: null });
    expect(() => table.setRising('ben', true)).toThrow('Only the host can do that.');
    table.setRising('ann', true);
    expect(views.ben!.blinds).toEqual({ small: 10, upIn: 5 });
    await playHands(act, 5);
    expect(views.ben!.blinds).toEqual({ small: 15, upIn: 5 });
    table.setRising('ann', false);
    await playHands(act, 6);
    expect(views.ben!.blinds).toEqual({ small: 15, upIn: null });
  });

  it('are off at tables from before they existed', () => {
    const { hooks } = setup();
    const { startingChips, smallBlind, turnSeconds } = settings;
    const table = new Table({
      id: 'aaaaaa', settings: { startingChips, smallBlind, turnSeconds }, hostId: 'ann', started: false, button: null, handNumber: 0,
      seats: [{ id: 'ann', name: 'Ann', kind: 'human', level: null, stack: 1000, away: false }, null, null, null, null, null, null, null],
    }, hooks);
    let view = {} as TableView;
    table.enter(ann, onState((v) => { view = v; }));
    expect(view.settings.rising).toBe(false);
    expect(view.blinds).toEqual({ small: 10, upIn: null });
  });
});

describe('bots with a character', () => {
  it('seats different kinds of bots and tells everyone what they are like', () => {
    const { hooks } = setup();
    const table = Table.create('aaaaaa', ann, settings, ['easy', 'easy', 'easy', 'easy', 'easy', 'easy'], hooks);
    let view = {} as TableView;
    table.enter(ann, onState((v) => { view = v; }));
    const tempers = view.seats.flatMap((seat) => seat?.temper ?? []).sort();
    expect(tempers).toEqual(['bluffer', 'bluffer', 'patient', 'patient', 'reckless', 'reckless']);
    expect(view.seats[0]!.temper).toBeNull();
  });

  it('has them talk now and then, and never shows more than a finished hand allows', async () => {
    const { hooks } = setup();
    const table = Table.create('aaaaaa', ann, { ...settings, startingChips: 10000 }, ['easy', 'medium', 'hard', 'easy', 'medium'], hooks);
    const said: { seat: number; quip: Quip }[] = [];
    let view = {} as TableView;
    let bared = 0;
    const listener: Listener = {
      ...onState((v) => {
        view = v;
        for (const seat of v.seats) {
          if (!seat?.hand || seat.seat === v.you.seat || !seat.hand.cards.some((card) => card !== null)) continue;
          // Somebody else's cards are open. That is only right in a runout, at a showdown or after winning without one.
          const showdown = v.hand!.runout || Boolean(v.hand!.result?.shown.length);
          const winner = v.hand!.result?.payouts[0]?.seat === seat.seat && v.hand!.bared.length > 0;
          expect(showdown || winner).toBe(true);
          if (winner && !showdown) bared++;
        }
        const turn = v.you.legal && v.hand!.turn;
        if (turn) setTimeout(() => { if (view.hand?.turn?.id === turn.id) table.playerActs('ann', turn.id, { type: 'fold' }); }, 10);
      }),
      quip: (event) => said.push(event),
    };
    table.enter(ann, listener);
    table.start('ann');
    for (let i = 0; i < 60 && !(said.length > 3 && bared > 0); i++) await vi.advanceTimersByTimeAsync(60_000);
    expect(said.length).toBeGreaterThan(3);
    expect(bared).toBeGreaterThan(0);
    for (const { seat, quip } of said) if (view.seats[seat]?.kind === 'bot') expect(view.seats[seat].temper).toBe(quip.temper);
  }, 60_000);
});
