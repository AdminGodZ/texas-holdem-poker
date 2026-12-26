import { expect, it } from 'vitest';
import { advance, applyAction, type BotLevel, botView, createDeck, decide, seededRandom, shuffle, startHand, type Temper, TEMPERS } from '../src/index.ts';

/** Everyone at the table has the same temper. Counts how they play, as shares of the times they could. */
function habitsOf(level: BotLevel, temper: Temper, hands: number) {
  const random = seededRandom(9);
  let played = 0;
  let bet = 0;
  let chances = 0;
  for (let n = 0; n < hands; n++) {
    let hand = startHand({
      seats: [0, 1, 2, 3, 4].map((seat) => ({ seat, stack: 1000 })), button: n % 5, smallBlind: 5, bigBlind: 10,
      deck: shuffle(createDeck(), (max) => Math.floor(random() * max)),
    });
    while (hand.phase !== 'complete') {
      hand = hand.phase === 'dealing' ? advance(hand) : applyAction(hand, decide(botView(hand), level, random, temper));
    }
    played += new Set(hand.moves.filter((move) => move.street === 'preflop' && move.paid > 0).map((move) => move.seat)).size;
    const later = hand.moves.filter((move) => move.street !== 'preflop' && move.toCall === 0);
    bet += later.filter((move) => move.type === 'raise').length;
    chances += later.length;
  }
  return { plays: played / hands / 5, bets: bet / chances };
}

it.each(['easy', 'hard'] as const)('tells %s bots with different tempers apart', (level) => {
  const [reckless, patient, bluffer] = TEMPERS.map((temper) => habitsOf(level, temper, 90));
  expect(reckless!.plays).toBeGreaterThan(bluffer!.plays);
  expect(bluffer!.plays).toBeGreaterThan(patient!.plays + 0.05);
  expect(bluffer!.bets).toBeGreaterThan(patient!.bets + 0.05);
}, 60_000);
