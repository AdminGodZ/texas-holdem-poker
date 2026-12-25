import { describe, expect, it } from 'vitest';
import { FIRST, type Hole, parseCards, placesOf, type Plan, playOut, possibleHoldings, PREFLOP_ORDER, rankHoldings, type Rival, SECOND } from '../src/index.ts';
import { seeded } from './helpers.ts';

const hole = (text: string) => parseCards(text) as unknown as Hole;

/** An opponent with 100 chips in the pot who could hold anything, or only the given cards. */
function rival(cards: string, board: string, { holds, ...chips }: Partial<Rival> & { holds?: string } = {}): Rival {
  const weights = possibleHoldings(parseCards(`${cards} ${board}`));
  if (holds) {
    const own = parseCards(holds);
    weights.forEach((_, i) => { weights[i] = Number(own.includes(FIRST[i]!) && own.includes(SECOND[i]!)); });
  }
  const order = board ? rankHoldings(parseCards(board)) : PREFLOP_ORDER;
  return { stack: 1000, bet: 0, total: 100, weights, places: placesOf(weights, order), ...chips };
}

const run = (cards: string, board: string, rivals: Rival[], plans: Plan[], deals = 4000) =>
  playOut(hole(cards), parseCards(board), { mine: 100, dead: 0 }, rivals, plans, deals, seeded(3));

describe('playOut', () => {
  it.each([
    ['As Ah', 1, 0.852],
    ['7c 2d', 1, 0.346],
    ['Ks Qs', 1, 0.634],
    ['As Ah', 5, 0.492],
  ])('gets close to the known odds for %s against %i', (cards, opponents, expected) => {
    const { equity } = run(cards, '', Array.from({ length: opponents }, () => rival(cards, '')), [], 40_000);
    expect(equity).toBeCloseTo(expected, 1.7);
  });

  it('is certain on the river with the best possible hand, and splits when the board plays', () => {
    const board = 'Qs Js Ts 2d 3c';
    expect(run('As Ks', board, [rival('As Ks', board)], []).equity).toBe(1);
    const shared = 'Ac Kd Qh Js Td';
    expect(run('2c 3d', shared, [rival('2c 3d', shared, { holds: '4c 5d' })], []).equity).toBe(0.5);
  });

  it('counts the pot, the bets and the folds', () => {
    const board = 'Ks 8s 5d 3c 2h';
    const winning = rival('Ac Ad', board, { holds: 'Qc Jd' });
    const losing = rival('Qc Jd', board, { holds: 'Ac Ad' });
    const bet = (folds: number): Plan => ({ cost: 50, to: 50, folds: [folds] });
    // Both put in 100. A called bet of 50 comes back with another 50 on top, or not at all.
    expect(run('Ac Ad', board, [winning], [{ cost: 0, to: 0, folds: [0] }, bet(0)]).returns).toEqual([200, 300]);
    expect(run('Qc Jd', board, [losing], [bet(0)]).returns).toEqual([0]);
    expect(run('Qc Jd', board, [losing], [bet(0.5)]).returns[0]).toBeCloseTo(125, -1);
  });

  it('only loses the main pot to someone who was all in for less', () => {
    const board = 'Ks 8s 5d 3c 2h';
    const short = rival('Ac Ad', board, { holds: 'Kc Kd', stack: 0, total: 40 });
    const deep = rival('Ac Ad', board, { holds: 'Qc Jd' });
    const { returns } = run('Ac Ad', board, [short, deep], [{ cost: 0, to: 0, folds: [0, 0] }]);
    expect(returns).toEqual([120]);
  });
});
