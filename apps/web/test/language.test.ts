import { parseCard, parseCards, TEMPERS } from '@poker/engine';
import { type Feat, FEATS, itemsOf, KINDS } from '@poker/protocol/collection';
import { MOMENTS } from '@poker/protocol/options';
import { describe, expect, it } from 'vitest';
import { cardText, germanHand, shortText } from '../src/i18n/cards.ts';
import { featText, itemName } from '../src/i18n/collection.ts';
import { de } from '../src/i18n/de.ts';
import { en } from '../src/i18n/en.ts';
import { quipText } from '../src/i18n/quips.ts';

describe('German cards and hands', () => {
  it.each([
    ['As Ks Qs Js Ts', 'Royal Flush'],
    ['Ah 2h 3h 4h 5h', 'Straight Flush, Fünf hoch'],
    ['5d 5c 5s 5h Ac', 'Vier Fünfen'],
    ['Kh Ks Kd 4s 4c', 'Full House, Könige und Vieren'],
    ['Kh 9h 4h 3h 2h', 'Flush, König hoch'],
    ['2d 3s 4h 5h 6d', 'Straße, Sechs hoch'],
    ['Qc Qh Qd 9d 7c', 'Drei Damen'],
    ['Kh Ks 4d 4s 3d', 'Zwei Paare, Könige und Vieren'],
    ['Ad As 7h 8c 9h 3c 4d', 'Ein Paar Asse'],
    ['Jc 8s 6d 5h 2h', 'Bube hoch'],
  ])('describes %s', (cards, expected) => {
    expect(germanHand(parseCards(cards))).toBe(expected);
  });

  it.each([
    ['As Ks Qs Js Ts', 'Royal flush', 'Royal flush', 'Royal Flush'],
    ['9s Ts Js Qs Ks', 'King-high straight flush', 'Straight flush', 'Straight Flush'],
    ['Kh Ks Kd 4s 4c', 'Full house, kings over fours', 'Full house', 'Full House'],
    ['Kh 9h 4h 3h 2h', 'King-high flush', 'Flush', 'Flush'],
    ['Kh Ks 4d 4s 3d', 'Two pair, kings and fours', 'Two pair', 'Zwei Paare'],
    ['Ad As 7h 8c 9h', 'Pair of aces', 'Pair of aces', 'Paar Asse'],
    ['Jc 8s 6d 5h 2h', 'Jack high', 'Jack high', 'Bube hoch'],
  ])('shortens %s', (cards, description, english, german) => {
    const shown = { seat: 1, description, best: parseCards(cards) };
    expect(shortText(shown, 'en')).toBe(english);
    expect(shortText(shown, 'de')).toBe(german);
  });

  it('uses the same underlying cards for the German and English deck', () => {
    expect(cardText(parseCard('Js'), 'de')).toEqual({ label: 'B', name: 'Pik-Bube' });
    expect(cardText(parseCard('Js'), 'en')).toEqual({ label: 'J', name: 'jack of spades' });
  });

  it('formats chips and addresses players in their own language', () => {
    expect(de.win('Du', true, de.chips(1250))).toBe('Du gewinnst 1.250');
    expect(en.win('You', true, en.chips(1250))).toBe('You win 1,250');
    expect(de.splitTwo(null, 'Mira')).toBe('Du und Mira teilt euch den Pot');
    expect(de.splitTwo('Ava', 'Mira')).toBe('Ava und Mira teilen sich den Pot');
  });
});

describe('what bots say', () => {
  const lines = (language: 'en' | 'de', temper: (typeof TEMPERS)[number], moment: (typeof MOMENTS)[number]) =>
    new Set(Array.from({ length: 60 }, (_, pick) => quipText({ temper, moment, pick }, language)));

  it.each(TEMPERS.flatMap((temper) => MOMENTS.map((moment) => [temper, moment] as const)))('knows the same number of lines in both languages for %s, %s', (temper, moment) => {
    const [english, german] = [lines('en', temper, moment), lines('de', temper, moment)];
    expect(english.size).toBeGreaterThan(1);
    expect(german.size).toBe(english.size);
    // They have to fit into a bubble on a phone.
    for (const line of [...english, ...german]) expect(line.length).toBeLessThan(42);
  });
});

describe('the collection', () => {
  it.each(['en', 'de'] as const)('has a name of its own for everything in %s', (language) => {
    for (const kind of KINDS) {
      const names = itemsOf(kind).map((item) => itemName(kind, item, language));
      expect(new Set(names).size).toBe(names.length);
      // It stands in one line next to the picture.
      for (const name of names) expect(name.length).toBeLessThan(22);
    }
    const feats = (Object.keys(FEATS) as Feat[]).map((feat) => featText(feat, language));
    expect(new Set(feats.map(({ name }) => name)).size).toBe(feats.length);
    for (const { how } of feats) expect(how).toMatch(/\.$/);
  });
});
