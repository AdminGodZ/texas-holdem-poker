import type { HandView } from '@poker/protocol';
import { dealt, PACE } from '@poker/protocol/pace';
import { useEffect, useState } from 'react';

/** Seconds from the last board card leaving the deck until it hits the table. With everyone all in, it is held up for longer. */
export const riverImpact = (runout: boolean): number => (runout ? PACE.riverAllIn : PACE.river);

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
    case 'turn': return PACE.turnTurn + PACE.flip * 0.7;
    case 'river': return riverImpact(runout);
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
