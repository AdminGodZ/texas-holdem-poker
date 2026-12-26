import { type Card, categoryOf, Category, describeScore, evaluate, handPercentile, type HandState, type Hole, playerAt } from '@poker/engine';
import { type Feat, KNOCKOUT_GOLD, LONG_SHOT_PERCENT, potGold } from '@poker/protocol';

const RARE: Readonly<Record<number, Feat>> = {
  [Category.flush]: 'flush',
  [Category.fullHouse]: 'fullHouse',
  [Category.fourOfAKind]: 'quads',
  [Category.straightFlush]: 'straightFlush',
};

/** Whether someone has to hope that nobody calls: a weak start, or no more than what lies on the table anyway. */
export const isBluff = (hole: Hole, board: readonly Card[]): boolean =>
  board.length === 0 ? handPercentile(hole) > 0.5 : categoryOf(evaluate([...hole, ...board])) === categoryOf(evaluate(board));

/**
 * What a finished hand was worth to one player, apart from the chips. Whoever wins nothing gets nothing, so there is
 * no point in just sitting there.
 * @param odds The lowest chance to win that everyone could see next to this hand while the last cards came.
 */
export function rewardFor(hand: HandState, seat: number, odds: number | null): { gold: number; feats: Feat[] } {
  const { result, bigBlind, board, players } = hand;
  const payout = result?.payouts.find((p) => p.seat === seat)?.amount ?? 0;
  if (!result || payout === 0) return { gold: 0, feats: [] };
  const feats: Feat[] = ['firstWin', 'hundred'];
  // With side pots there can be several winners. The one with the most chips beat the others.
  const first = result.payouts.every((p) => p.amount <= payout);
  const beaten = first ? players.filter((p) => p.seat !== seat && p.stack === 0).length : 0;
  if (beaten > 0) feats.push('knockout');
  if (first && odds !== null && odds <= LONG_SHOT_PERCENT) feats.push('longShot');
  if (result.shown.some((s) => s.seat === seat)) {
    const score = evaluate([...playerAt(hand, seat).hole, ...board]);
    const rare = RARE[categoryOf(score)];
    // What the board alone has belongs to everyone.
    if (rare && categoryOf(evaluate(board)) < categoryOf(score)) {
      feats.push(rare);
      if (describeScore(score) === 'Royal flush') feats.push('royalFlush');
    }
  }
  return { gold: potGold(payout, bigBlind) + beaten * KNOCKOUT_GOLD, feats };
}
