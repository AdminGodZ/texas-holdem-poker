import type { Feat } from '@poker/protocol';
import { vi } from 'vitest';
import type { HandRecord } from '../src/accounts.ts';
import type { Listener, TableHooks } from '../src/table.ts';

export const ann = { id: 'ann', username: 'Ann' };
export const ben = { id: 'ben', username: 'Ben' };
export const settings = { startingChips: 1000, smallBlind: 10, turnSeconds: 15, rising: false } as const;

export const onState = (state: Listener['state']): Listener => ({ state, reaction: () => {}, quip: () => {}, earned: () => {}, closed: () => {} });

/** Always the same random numbers, and nothing is stored. */
export function setup() {
  let seed = 1;
  const records: HandRecord[] = [];
  const feats: [userId: string, feat: Feat][] = [];
  const empty = vi.fn();
  const failed = vi.fn();
  const hooks: TableHooks = {
    randomInt: (max) => {
      seed = (seed * 48271) % 2147483647;
      return seed % max;
    },
    pace: 1,
    save: () => {},
    handFinished: (hand) => records.push(...hand),
    feat: (userId, feat) => feats.push([userId, feat]),
    empty,
    failed,
  };
  return { hooks, records, feats, empty, failed };
}
