import type { HandResult } from '@poker/engine';
import type { HandView, SeatView, TableView } from '@poker/protocol';

export const chips = (amount: number): string => amount.toLocaleString('en-US');

/** A title across the table for the moments that matter. */
export interface Caption {
  key: string;
  text: string;
  detail?: string | undefined;
  tone: 'win' | 'allIn';
}

export type StoryEvent =
  | { kind: 'hand'; number: number }
  | { kind: 'street' }
  | { kind: 'action'; seat: SeatView; mine: boolean }
  | { kind: 'myTurn' }
  | { kind: 'riverSoon' }
  | { kind: 'result'; result: HandResult; iPlayed: boolean; myPayout: number };

/** Cards are being dealt right now and nobody has acted yet. */
export const isBeingDealt = (hand: HandView, seats: TableView['seats']): boolean =>
  hand.street === 'preflop' && !hand.turn && !hand.result && !hand.runout &&
  seats.every((seat) => !seat?.hand?.lastAction || seat.hand.lastAction.label.endsWith('blind') || seat.hand.lastAction.label === 'all in');

const actionKey = (seat: SeatView | null | undefined): string => {
  const action = seat?.hand?.lastAction;
  return action ? `${action.label}:${action.amount}` : '';
};

/** Compares two views of a table and lists what happened in between, in order. */
export function eventsBetween(before: TableView | null, now: TableView): StoryEvent[] {
  const { hand, you } = now;
  if (!hand) return [];
  const events: StoryEvent[] = [];
  const newHand = before?.hand?.number !== hand.number;
  if (newHand && (before || isBeingDealt(hand, now.seats))) events.push({ kind: 'hand', number: hand.number });

  if (before?.hand && !newHand) {
    if (before.hand.board.length !== hand.board.length) events.push({ kind: 'street' });
    for (const seat of now.seats) {
      const label = seat?.hand?.lastAction?.label;
      if (!seat || !label || label.endsWith('blind') || actionKey(seat) === actionKey(before.seats[seat.seat])) continue;
      events.push({ kind: 'action', seat, mine: seat.seat === you.seat });
    }
  }
  if (you.legal && (newHand || before.hand?.turn?.id !== hand.turn?.id)) events.push({ kind: 'myTurn' });

  const awaitsRiver = (h: HandView | null | undefined) => Boolean(h?.runout && h.street === 'turn' && !h.result);
  if (awaitsRiver(hand) && (newHand || !awaitsRiver(before.hand))) events.push({ kind: 'riverSoon' });

  if (hand.result && before && (newHand || !before.hand?.result)) {
    const me = you.seat === null ? null : now.seats[you.seat];
    events.push({
      kind: 'result',
      result: hand.result,
      iPlayed: Boolean(me?.hand && !me.hand.folded),
      myPayout: hand.result.payouts.find((p) => p.seat === you.seat)?.amount ?? 0,
    });
  }
  return events;
}

/** The event in words, for the title on the table and for screen readers. */
export function describe(event: StoryEvent, view: TableView): { text: string; detail?: string | undefined } | null {
  if (event.kind === 'action') {
    const { label, amount } = event.seat.hand?.lastAction ?? { label: 'check', amount: 0 };
    const who = event.mine ? 'You' : event.seat.name;
    const verb = (plain: string) => (event.mine ? plain : `${plain}s`);
    const said: Record<string, string> = {
      fold: verb('fold'),
      check: verb('check'),
      call: `${verb('call')} ${chips(amount)}`,
      bet: `${verb('bet')} ${chips(amount)}`,
      raise: `${verb('raise')} to ${chips(amount)}`,
      'all in': `${event.mine ? 'are' : 'is'} all in`,
    };
    return { text: `${who} ${said[label] ?? label}` };
  }
  if (event.kind === 'result') {
    const { payouts, shown } = event.result;
    const mine = (seat: number) => seat === view.you.seat;
    const nameOf = (seat: number) => (mine(seat) ? 'You' : (view.seats[seat]?.name ?? 'Someone'));
    const best = payouts.toSorted((a, b) => Number(mine(b.seat)) - Number(mine(a.seat)) || b.amount - a.amount);
    // With side pots the biggest winner leads, even if you picked up a smaller one.
    if (best.length > 1 && new Set(best.map((p) => p.amount)).size > 1) best.sort((a, b) => b.amount - a.amount);
    const [first, second] = best;
    if (!first) return null;
    const detail = shown.find((s) => s.seat === first.seat)?.description;
    const even = second && first.amount - second.amount <= payouts.length;
    if (even && best.length === 2) return { text: `${nameOf(first.seat)} and ${mine(second.seat) ? 'you' : nameOf(second.seat)} share the pot`, detail };
    if (even) return { text: `${best.length} players share the pot`, detail };
    return { text: `${nameOf(first.seat)} ${mine(first.seat) ? 'win' : 'wins'} ${chips(first.amount)}`, detail };
  }
  if (event.kind === 'myTurn') return { text: 'It is your turn' };
  return null;
}

/** The title to show after these events: a new one, none, or undefined to leave the old one alone. */
export function captionAfter(events: readonly StoryEvent[], view: TableView): Caption | null | undefined {
  let caption: Caption | null | undefined;
  for (const event of events) {
    const key = `${view.hand?.number}-${event.kind}`;
    if (event.kind === 'hand') caption = null;
    else if (event.kind === 'action' && event.seat.hand?.lastAction?.label === 'all in') {
      caption = { key: `${key}-${event.seat.seat}`, tone: 'allIn', text: describe(event, view)?.text ?? '' };
    } else if (event.kind === 'result') {
      const words = describe(event, view);
      if (words) caption = { key, tone: 'win', ...words };
    }
  }
  return caption;
}
