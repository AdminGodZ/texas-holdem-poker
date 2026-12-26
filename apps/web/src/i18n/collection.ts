import { type Back, type Cloth, type Feat, HUNDRED, type Kind, LAST_STANDING, LONG_SHOT_PERCENT, type Mask } from '@poker/protocol/collection';
import type { Language } from '../lib/settings.ts';

interface Names {
  mask: Record<Mask, string>;
  back: Record<Back, string>;
  cloth: Record<Cloth, string>;
}

const names: Record<Language, Names> = {
  en: {
    mask: {
      skull: 'Skull', desert: 'Dune', wolf: 'Wolf', ember: 'Ember', oni: 'Oni', white: 'Ghost', violet: 'Amethyst', aviator: 'Aviator', emerald: 'Emerald',
      bone: 'Bone', scorpion: 'Scorpion', frost: 'Frost', snake: 'Viper', gears: 'Clockwork', raven: 'Raven', bear: 'Bear', storm: 'Storm',
      porcelain: 'Porcelain', thorns: 'Thorns', leopard: 'Leopard', chrome: 'Chrome', fire: 'Blaze',
      spade: 'Ace', eye: 'Oracle', lion: 'Lion', dragon: 'Dragon', sun: 'Sun',
    },
    back: {
      scene: 'Matches the scene', frost: 'Ice star', clockwork: 'Clockwork', serpent: 'Twin snakes', raven: 'Two ravens', rose: 'Roses', phoenix: 'Phoenix',
      skulls: 'Crowned skulls', royal: 'Black sun',
    },
    cloth: { scene: 'Matches the scene', roses: 'Rose garden', storm: 'High seas', royal: 'Crown', dragon: 'Dragon' },
  },
  de: {
    mask: {
      skull: 'Totenkopf', desert: 'Düne', wolf: 'Wolf', ember: 'Glut', oni: 'Oni', white: 'Geist', violet: 'Amethyst', aviator: 'Flugass', emerald: 'Smaragd',
      bone: 'Gebein', scorpion: 'Skorpion', frost: 'Frost', snake: 'Viper', gears: 'Uhrwerk', raven: 'Rabe', bear: 'Bär', storm: 'Sturm',
      porcelain: 'Porzellan', thorns: 'Dornen', leopard: 'Leopard', chrome: 'Chrom', fire: 'Feuer',
      spade: 'Ass', eye: 'Orakel', lion: 'Löwe', dragon: 'Drache', sun: 'Sonne',
    },
    back: {
      scene: 'Passend zur Szene', frost: 'Eisstern', clockwork: 'Uhrwerk', serpent: 'Zwei Schlangen', raven: 'Zwei Raben', rose: 'Rosen', phoenix: 'Phönix',
      skulls: 'Gekrönte Schädel', royal: 'Schwarze Sonne',
    },
    cloth: { scene: 'Passend zur Szene', roses: 'Rosengarten', storm: 'Hohe See', royal: 'Krone', dragon: 'Drache' },
  },
};

/** What someone has to do for it, as an instruction. */
const feats: Record<Language, Record<Feat, { name: string; how: string }>> = {
  en: {
    firstWin: { name: 'First pot', how: 'Win a hand.' },
    knockout: { name: 'Out you go', how: 'Take someone’s last chips.' },
    bluff: { name: 'Cold blood', how: 'Make everyone fold while you hold nothing, then show both cards.' },
    flush: { name: 'Flush', how: 'Win a showdown with a flush.' },
    fullHouse: { name: 'Full house', how: 'Win a showdown with a full house.' },
    longShot: { name: 'Against all odds', how: `Win an all-in after your chances had dropped to ${LONG_SHOT_PERCENT}% or less.` },
    lastStanding: { name: 'Last one standing', how: `Win a game against at least ${LAST_STANDING} others.` },
    hundred: { name: 'A hundred pots', how: `Win ${HUNDRED} hands.` },
    quads: { name: 'Four of a kind', how: 'Win a showdown with four of a kind.' },
    fullTable: { name: 'Clean sweep', how: 'Win a game against seven others.' },
    straightFlush: { name: 'Straight flush', how: 'Win a showdown with a straight flush.' },
    royalFlush: { name: 'Royal flush', how: 'Win a showdown with a royal flush.' },
  },
  de: {
    firstWin: { name: 'Erster Pot', how: 'Gewinne eine Hand.' },
    knockout: { name: 'Und tschüss', how: 'Nimm jemandem die letzten Chips ab.' },
    bluff: { name: 'Eiskalt', how: 'Bring alle zum Passen, obwohl du nichts hast, und zeig dann beide Karten.' },
    flush: { name: 'Flush', how: 'Gewinne einen Showdown mit einem Flush.' },
    fullHouse: { name: 'Full House', how: 'Gewinne einen Showdown mit einem Full House.' },
    longShot: { name: 'Gegen jede Chance', how: `Gewinne ein All-in, nachdem deine Chance auf ${LONG_SHOT_PERCENT} % oder weniger gefallen war.` },
    lastStanding: { name: 'Als Letztes übrig', how: `Gewinne ein Spiel gegen mindestens ${LAST_STANDING} andere.` },
    hundred: { name: 'Hundert Pötte', how: `Gewinne ${HUNDRED} Hände.` },
    quads: { name: 'Vierling', how: 'Gewinne einen Showdown mit einem Vierling.' },
    fullTable: { name: 'Reiner Tisch', how: 'Gewinne ein Spiel gegen sieben andere.' },
    straightFlush: { name: 'Straight Flush', how: 'Gewinne einen Showdown mit einem Straight Flush.' },
    royalFlush: { name: 'Royal Flush', how: 'Gewinne einen Showdown mit einem Royal Flush.' },
  },
};

export const itemName = (kind: Kind, item: string, language: Language): string => (names[language][kind] as Record<string, string>)[item] ?? item;
export const featText = (feat: Feat, language: Language): { name: string; how: string } => feats[language][feat];
