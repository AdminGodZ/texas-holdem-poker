export interface Contribution {
  seat: number;
  /** Chips put in over the whole hand. */
  total: number;
  folded: boolean;
}

export interface Pot {
  amount: number;
  /** Seats that can win this pot. */
  eligible: number[];
}

/**
 * Splits contributions into a main pot and side pots.
 * A player who is all in for less can only win what they matched from everyone else.
 */
export function buildPots(contributions: readonly Contribution[]): Pot[] {
  const levels = [...new Set(contributions.filter((c) => c.total > 0).map((c) => c.total))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let previous = 0;

  for (const level of levels) {
    const amount = contributions.reduce(
      (sum, c) => sum + Math.max(0, Math.min(c.total, level) - previous),
      0,
    );
    const eligible = contributions.filter((c) => !c.folded && c.total >= level).map((c) => c.seat);
    const last = pots.at(-1);
    // Folded chips on top of what anyone left can win still belong to the players left.
    const sameAsLast = last && (eligible.length === 0 || eligible.length === last.eligible.length);
    if (sameAsLast) last.amount += amount;
    else pots.push({ amount, eligible });
    previous = level;
  }
  return pots;
}

/**
 * Shares a pot between winners. Chips that do not divide evenly go one at a time
 * to the winners closest to the left of the dealer button.
 */
export function splitPot(amount: number, winnersFromButton: readonly number[]): Map<number, number> {
  const share = Math.floor(amount / winnersFromButton.length);
  const oddChips = amount % winnersFromButton.length;
  return new Map(winnersFromButton.map((seat, i) => [seat, share + (i < oddChips ? 1 : 0)]));
}
