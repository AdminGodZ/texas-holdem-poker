import type { HandView } from '@poker/protocol';
import { dealt, PACE } from '@poker/protocol/pace';
import { useEffect, useState } from 'react';

/** The last two board cards do not just get turned over. Each of them has its own way onto the table, see drama.ts. */
export type Drama = 'turn' | 'river';

/** Seconds from one of them leaving the deck until it hits the table. With everyone all in, the last one is held up for longer. */
export const impactOf = (drama: Drama, runout: boolean): number =>
  drama === 'turn' ? PACE.turn : runout ? PACE.riverAllIn : PACE.river;

/** You turn over your own two cards one after the other, once everyone has theirs. */
export const ownCardOpens = (hand: HandView, players: number, card: number): number =>
  dealt(players, hand.number === 1) + 0.1 + card * 0.22;

/** Seconds from the start of a hand until you have seen both of your cards. */
export const ownCardsSeen = (hand: HandView, players: number): number => ownCardOpens(hand, players, 1) + PACE.flip * 0.6;

/** Seconds from the board cards of a street being dealt until all of them can be seen. Nothing may give them away before that. */
export function boardSeen({ street, runout }: HandView): number {
  switch (street) {
    case 'preflop': return 0;
    case 'flop': return PACE.flopTurn + 2 * PACE.flopGap + PACE.flip * 0.6;
    default: return impactOf(street, runout);
  }
}

/** Holds back a change until the picture has caught up with it. */
export function useLater<T>(value: T, seconds: number, first: T = value): T {
  const [shown, setShown] = useState(first);
  useEffect(() => {
    if (shown === value) return;
    const timer = setTimeout(() => setShown(value), seconds * 1000);
    return () => clearTimeout(timer);
  }, [shown, value, seconds]);
  return seconds > 0 ? shown : value;
}
