import { parseCard, parseCards } from '@poker/engine';
import { describe, expect, it } from 'vitest';
import { cardText, germanHand, shortText } from '../src/i18n/cards.ts';
import { de } from '../src/i18n/de.ts';
import { en } from '../src/i18n/en.ts';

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
    ['Ad As 7h 8c 9h', 'Pair of aces', 'Pair of aces', 'Ein Paar Asse'],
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
