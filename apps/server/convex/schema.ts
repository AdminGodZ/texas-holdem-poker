import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

/** What someone picked out of the collection. The game server knows what these names mean. */
export const look = v.object({ mask: v.optional(v.string()), back: v.optional(v.string()), cloth: v.optional(v.string()) });

/** What `Table.snapshot()` returns. */
export const tableState = v.object({
  id: v.string(),
  settings: v.object({ startingChips: v.number(), smallBlind: v.number(), turnSeconds: v.number(), rising: v.optional(v.boolean()) }),
  blinds: v.optional(v.object({ small: v.number(), since: v.number() })),
  hostId: v.union(v.string(), v.null()),
  started: v.boolean(),
  paused: v.optional(v.boolean()),
  venue: v.optional(v.union(v.literal('saloon'), v.literal('train'), v.literal('riverboat'), v.literal('lodge'))),
  button: v.union(v.number(), v.null()),
  handNumber: v.number(),
  seats: v.array(
    v.union(
      v.null(),
      v.object({
        id: v.string(),
        name: v.string(),
        kind: v.union(v.literal('human'), v.literal('bot')),
        level: v.union(v.literal('easy'), v.literal('medium'), v.literal('hard'), v.null()),
        stack: v.number(),
        away: v.boolean(),
        look: v.optional(look),
      }),
    ),
  ),
  gone: v.optional(v.record(v.string(), v.number())),
});

export default defineSchema({
  users: defineTable({
    username: v.string(),
    /** The username in lower case. Names that only differ in letter case count as the same. */
    usernameKey: v.string(),
    passwordHash: v.string(),
    handsPlayed: v.number(),
    handsWon: v.number(),
    biggestPot: v.number(),
    netChips: v.number(),
    /** Play money for looks. Missing until something is earned or bought, and then it starts with a present. */
    gold: v.optional(v.number()),
    owned: v.optional(v.array(v.string())),
    feats: v.optional(v.array(v.string())),
    look: v.optional(look),
  }).index('by_username_key', ['usernameKey']),

  sessions: defineTable({
    tokenHash: v.string(),
    userId: v.id('users'),
    expiresAt: v.number(),
  })
    .index('by_token_hash', ['tokenHash'])
    .index('by_user', ['userId'])
    .index('by_expiry', ['expiresAt']),

  tables: defineTable({
    /** The code players share. */
    code: v.string(),
    state: tableState,
    updatedAt: v.number(),
  })
    .index('by_code', ['code'])
    .index('by_update', ['updatedAt']),

  /** Who sits where, because the people inside `state` cannot be looked up. */
  seats: defineTable({
    userId: v.string(),
    tableId: v.id('tables'),
  })
    .index('by_user', ['userId'])
    .index('by_table', ['tableId']),
});
