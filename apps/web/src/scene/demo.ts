import type { BotLevel } from '@poker/engine';
import type { SeatView, TableView } from '@poker/protocol';

const guest = (seat: number, name: string, stack: number, level: BotLevel | null = null): SeatView => ({
  seat, name, stack, kind: level ? 'bot' : 'human', level, isHost: false, connected: true, away: false,
  hand: { bet: 0, folded: false, allIn: false, lastAction: null, cards: [null, null] },
});

/** The game going on behind the home screen. Your chair is still free. */
export const DEMO_VIEW: TableView = {
  id: 'home',
  phase: 'playing',
  settings: { startingChips: 1000, smallBlind: 10, turnSeconds: 30 },
  seats: [
    null, guest(1, 'Loretta', 760), guest(2, 'Boone', 1640), guest(3, 'Marfa', 1210, 'medium'),
    guest(4, 'Waylon', 930), guest(5, 'Dusty', 1480, 'hard'), guest(6, 'Hank', 1100), guest(7, 'Sage', 820, 'easy'),
  ],
  hand: {
    number: 0, street: 'preflop', board: [], collected: 0, pot: 0, sidePots: [], button: 3, toAct: null, turn: null, runout: false, result: null,
  },
  watching: 0,
  you: { seat: null, queue: null, isHost: false, away: false, outOfChips: false, holding: null, legal: null },
};
