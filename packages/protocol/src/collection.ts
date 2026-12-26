import type { Temper } from '@poker/engine';

/**
 * Gold is a second kind of play money. It has nothing to do with the chips of a game: it cannot be bet or lost, and it
 * only buys looks. The server alone decides who earns it, the browser just shows the prices.
 */
export const START_GOLD = 100;

/** Things that are celebrated once, the easier ones first, with the gold they bring. */
export const FEATS = {
  firstWin: 50,
  knockout: 50,
  bluff: 75,
  flush: 75,
  fullHouse: 100,
  longShot: 150,
  lastStanding: 150,
  hundred: 200,
  quads: 250,
  fullTable: 400,
  straightFlush: 500,
  royalFlush: 1000,
} as const;
export type Feat = keyof typeof FEATS;

/** What a feat asks for, where that is a number. */
export const LONG_SHOT_PERCENT = 20;
export const LAST_STANDING = 3;
export const HUNDRED = 100;

/** For everyone who loses their last chips to you. */
export const KNOCKOUT_GOLD = 25;
/** A hand you win brings more gold the bigger the pot was, measured in big blinds. */
export const potGold = (payout: number, bigBlind: number): number => Math.min(10, Math.max(1, Math.floor(payout / (bigBlind * 4))));

/** How something gets into a collection: it is there from the start, costs gold, or comes with a feat. */
export type Way = 'free' | number | Feat;

export const COLLECTION = {
  mask: {
    skull: 'free', desert: 'free', wolf: 'free', ember: 'free', oni: 'free', white: 'free', violet: 'free', aviator: 'free', emerald: 'free',
    bone: 100, scorpion: 100, frost: 150, snake: 150, gears: 200, raven: 200, bear: 200, storm: 250, porcelain: 250, thorns: 250,
    leopard: 300, chrome: 350, fire: 400,
    spade: 'flush', eye: 'bluff', lion: 'quads', dragon: 'fullTable', sun: 'straightFlush',
  },
  back: {
    scene: 'free',
    frost: 100, clockwork: 150, serpent: 150, raven: 200, rose: 200, phoenix: 300,
    skulls: 'hundred', royal: 'royalFlush',
  },
  cloth: {
    scene: 'free',
    roses: 400, storm: 500, royal: 1000,
    dragon: 'lastStanding',
  },
} as const satisfies Record<string, Record<string, Way>>;

export type Kind = keyof typeof COLLECTION;
export type Item<K extends Kind = Kind> = K extends Kind ? keyof (typeof COLLECTION)[K] : never;
export type Mask = Item<'mask'>;
export type Back = Item<'back'>;
export type Cloth = Item<'cloth'>;

/** What someone has on: a face, the backs of their two cards, and the cloth on tables they host. */
export interface Look {
  mask: Mask;
  back: Back;
  cloth: Cloth;
}

export const KINDS = Object.keys(COLLECTION) as Kind[];
export const itemsOf = <K extends Kind>(kind: K): Item<K>[] => Object.keys(COLLECTION[kind]) as Item<K>[];
/** Null if there is no such thing. */
export const wayTo = (kind: Kind, item: string): Way | null => (Object.hasOwn(COLLECTION[kind], item) ? (COLLECTION[kind] as Record<string, Way>)[item]! : null);
/** The name under which something you bought is stored. */
export const keyOf = (kind: Kind, item: string): string => `${kind}:${item}`;

export function has({ owned, feats }: { owned: readonly string[]; feats: readonly Feat[] }, kind: Kind, item: string): boolean {
  const way = wayTo(kind, item);
  return way === 'free' || (typeof way === 'number' ? owned.includes(keyOf(kind, item)) : way !== null && feats.includes(way));
}

/** What a feat adds to the collection, if anything. */
export const prizeOf = (feat: Feat): { kind: Kind; item: string } | null => {
  for (const kind of KINDS) for (const item of itemsOf(kind)) if (wayTo(kind, item) === feat) return { kind, item };
  return null;
};

const FREE_MASKS = itemsOf('mask').filter((mask) => wayTo('mask', mask) === 'free');

/** Fills in what someone has not picked. The face comes from their id, so it is the same one everywhere from the start. */
export function lookOf(id: string, picked: Partial<Record<Kind, string | undefined>> = {}): Look {
  const known = <K extends Kind>(kind: K, fallback: Item<K>): Item<K> => {
    const item = picked[kind];
    return item !== undefined && wayTo(kind, item) !== null ? (item as Item<K>) : fallback;
  };
  let sum = 0;
  for (const letter of id) sum = (sum * 31 + letter.charCodeAt(0)) % 65_521;
  return { mask: known('mask', FREE_MASKS[sum % FREE_MASKS.length]!), back: known('back', 'scene'), cloth: known('cloth', 'scene') };
}

/** The bots, what they are like and their faces. Whoever meets one again at another table knows what to expect. */
export const BOTS = {
  Dusty: { temper: 'reckless', mask: 'scorpion' },
  Marfa: { temper: 'bluffer', mask: 'raven' },
  Juniper: { temper: 'patient', mask: 'bone' },
  Colt: { temper: 'reckless', mask: 'fire' },
  Sage: { temper: 'patient', mask: 'porcelain' },
  Waylon: { temper: 'bluffer', mask: 'storm' },
  Odessa: { temper: 'bluffer', mask: 'chrome' },
  Boone: { temper: 'reckless', mask: 'bear' },
  Tex: { temper: 'reckless', mask: 'leopard' },
  Willa: { temper: 'patient', mask: 'frost' },
  Abilene: { temper: 'patient', mask: 'thorns' },
  Hank: { temper: 'patient', mask: 'gears' },
  Pecos: { temper: 'reckless', mask: 'snake' },
  Loretta: { temper: 'bluffer', mask: 'spade' },
} as const satisfies Record<string, { temper: Temper; mask: Mask }>;
export type BotName = keyof typeof BOTS;
export const BOT_NAMES = Object.keys(BOTS) as [BotName, ...BotName[]];

/**
 * Picks the next bot for a table. Different characters make a better evening, so the rarest kind there comes first.
 * @param randomInt Returns a number from 0 up to, but not including, the one it gets.
 */
export function nextBot(free: readonly BotName[], seated: readonly BotName[], randomInt: (max: number) => number): BotName {
  const count = (name: BotName): number => seated.filter((other) => BOTS[other].temper === BOTS[name].temper).length;
  const fewest = Math.min(...free.map(count));
  const wanted = free.filter((name) => count(name) === fewest);
  return wanted[randomInt(wanted.length)]!;
}
