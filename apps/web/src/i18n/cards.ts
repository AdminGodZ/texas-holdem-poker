import { type Card, cardName, Category, categoryOf, describeHand, evaluate, rankLabel, rankOf, scoreRanks, type ShownHand, suitOf } from '@poker/engine';
import type { TableView } from '@poker/protocol';
import type { Language } from '../lib/settings.ts';

const ranks = ['Zwei', 'Drei', 'Vier', 'Fünf', 'Sechs', 'Sieben', 'Acht', 'Neun', 'Zehn', 'Bube', 'Dame', 'König', 'Ass'];
const plurals = ['Zweien', 'Dreien', 'Vieren', 'Fünfen', 'Sechsen', 'Siebenen', 'Achten', 'Neunen', 'Zehnen', 'Buben', 'Damen', 'Könige', 'Asse'];
const suits = { clubs: 'Kreuz', diamonds: 'Karo', hearts: 'Herz', spades: 'Pik' };

export function cardText(card: Card, language: Language) {
  const label = rankLabel(card);
  if (language === 'en') return { label, name: cardName(card) };
  return {
    label: label === 'J' ? 'B' : label === 'Q' ? 'D' : label,
    name: `${suits[suitOf(card)]}-${ranks[rankOf(card)]!}`,
  };
}

export function germanHand(cards: readonly Card[]): string {
  const value = evaluate(cards);
  const { first, second } = scoreRanks(value);
  const rank = ranks[first]!;
  const many = plurals[first]!;
  switch (categoryOf(value)) {
    case Category.straightFlush: return first === 12 ? 'Royal Flush' : `Straight Flush, ${rank} hoch`;
    case Category.fourOfAKind: return `Vier ${many}`;
    case Category.fullHouse: return `Full House, ${many} und ${plurals[second]!}`;
    case Category.flush: return `Flush, ${rank} hoch`;
    case Category.straight: return `Straße, ${rank} hoch`;
    case Category.threeOfAKind: return `Drei ${many}`;
    case Category.twoPair: return `Zwei Paare, ${many} und ${plurals[second]!}`;
    case Category.pair: return `Ein Paar ${many}`;
    default: return `${rank} hoch`;
  }
}

/** Translate only the cards already revealed to this player. */
export function shownText(shown: ShownHand, language: Language): string {
  return language === 'de' ? germanHand(shown.best) : shown.description;
}

/** Only the kind of hand, for places where "Full house, kings over fours" does not fit. The cards show the rest. */
export function shortText(shown: ShownHand, language: Language): string {
  const text = shownText(shown, language).split(',')[0]!.replace(/^\w+-high |^Ein (?=Paar)/, '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function holdingText({ hand, seats, you }: TableView, language: Language): string | null {
  if (language === 'en' || !hand || you.seat === null || !you.holding) return you.holding;
  const [a, b] = seats[you.seat]?.hand?.cards ?? [];
  return a == null || b == null ? null : heldText([a, b], hand.board, language);
}

/** What two cards are worth together with the board. */
export function heldText([a, b]: readonly [Card, Card], board: readonly Card[], language: Language): string {
  if (language === 'en') return describeHand([a, b], board);
  if (board.length >= 3) return germanHand([a, b, ...board]);
  const high = Math.max(rankOf(a), rankOf(b));
  const low = Math.min(rankOf(a), rankOf(b));
  if (high === low) return `Ein Paar ${plurals[high]!}`;
  return `${ranks[high]!} und ${ranks[low]!}${suitOf(a) === suitOf(b) ? ', gleichfarbig' : ''}`;
}
