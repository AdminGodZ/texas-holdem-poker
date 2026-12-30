import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel.js';
import type { MutationCtx, QueryCtx } from './_generated/server.js';
import { serverMutation, serverQuery } from './guard.ts';

const byUsername = (ctx: QueryCtx, username: string) =>
  ctx.db.query('users').withIndex('by_username_key', (q) => q.eq('usernameKey', username.toLowerCase())).unique();

const byToken = (ctx: QueryCtx, tokenHash: string) =>
  ctx.db.query('sessions').withIndex('by_token_hash', (q) => q.eq('tokenHash', tokenHash)).unique();

/** Returns null when the username is taken. Of two simultaneous sign-ups, Convex runs one again and it finds the other. */
export const register = serverMutation({
  args: { username: v.string(), passwordHash: v.string() },
  handler: async (ctx, { username, passwordHash }) => {
    if (await byUsername(ctx, username)) return null;
    const id = await ctx.db.insert('users', {
      username, usernameKey: username.toLowerCase(), passwordHash, handsPlayed: 0, handsWon: 0, biggestPot: 0, netChips: 0,
    });
    return { id, username };
  },
});

export const credentials = serverQuery({
  args: { username: v.string() },
  handler: async (ctx, { username }) => {
    const user = await byUsername(ctx, username);
    return user && { id: user._id, username: user.username, passwordHash: user.passwordHash };
  },
});

/**
 * Stores a new password and signs out every session. Returns false if the password is no longer the one that was checked,
 * because it was changed somewhere else at the same moment.
 */
export const changePassword = serverMutation({
  // `checked` is missing while a server from before that comparison is still running.
  args: { userId: v.id('users'), passwordHash: v.string(), checked: v.optional(v.string()) },
  handler: async (ctx, { userId, passwordHash, checked }) => {
    const user = await ctx.db.get('users', userId);
    if (!user) return false;
    if (checked !== undefined && checked !== user.passwordHash) return false;
    await ctx.db.patch('users', userId, { passwordHash });
    const sessions = await ctx.db.query('sessions').withIndex('by_user', (q) => q.eq('userId', userId)).collect();
    for (const session of sessions) await ctx.db.delete('sessions', session._id);
    return true;
  },
});

/** On how many devices someone can be signed in. More than anyone needs, but few enough to end all of them in one go. */
const SESSIONS_PER_USER = 20;

/**
 * Signs someone in and lets go of their oldest sessions. Returns false if the password is no longer the one that was
 * checked, so nobody gets in with an old password while it is being changed.
 */
export const openSession = serverMutation({
  // `checked` is missing while a server from before that comparison is still running.
  args: { userId: v.id('users'), tokenHash: v.string(), expiresAt: v.number(), checked: v.optional(v.string()) },
  handler: async (ctx, { checked, ...session }) => {
    const user = await ctx.db.get('users', session.userId);
    if (!user) return false;
    if (checked !== undefined && checked !== user.passwordHash) return false;
    await ctx.db.insert('sessions', session);
    const newest = await ctx.db.query('sessions').withIndex('by_user', (q) => q.eq('userId', session.userId)).order('desc').take(SESSIONS_PER_USER + 100);
    for (const old of newest.slice(SESSIONS_PER_USER)) await ctx.db.delete('sessions', old._id);
    return true;
  },
});

export const closeSession = serverMutation({
  args: { tokenHash: v.string() },
  handler: async (ctx, { tokenHash }) => {
    const session = await byToken(ctx, tokenHash);
    if (session) await ctx.db.delete('sessions', session._id);
  },
});

/** The caller has to check `expiresAt`. A query is cached, so it cannot depend on the time. */
export const session = serverQuery({
  args: { tokenHash: v.string() },
  handler: async (ctx, { tokenHash }) => {
    const found = await byToken(ctx, tokenHash);
    const user = found && (await ctx.db.get('users', found.userId));
    return user && { user: { id: user._id, username: user.username, look: user.look ?? {} }, expiresAt: found.expiresAt };
  },
});

export const account = serverQuery({
  args: { userId: v.id('users') },
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get('users', userId);
    if (!user) return null;
    const { username, handsPlayed, handsWon, biggestPot, netChips, gold, owned = [], feats = [], look = {} } = user;
    return {
      username, createdAt: user._creationTime, stats: { handsPlayed, handsWon, biggestPot, netChips }, gold: gold ?? null, owned, feats, look,
    };
  },
});

/** Something that counts only once, with the gold it brings. */
const feat = v.object({ id: v.string(), gold: v.number(), wins: v.optional(v.number()) });

/** What changes for someone who earned gold or did something for the first time, and what to tell them about it. */
function rewarded(user: Doc<'users'>, startGold: number, base: number, reached: readonly { id: string; gold: number; wins?: number }[], handsWon: number) {
  const before = user.feats ?? [];
  const fresh = reached.filter(({ id, wins = 0 }) => !before.includes(id) && handsWon >= wins);
  const gold = fresh.reduce((sum, { gold }) => sum + gold, base);
  if (gold === 0) return { change: {}, news: [] };
  const total = (user.gold ?? startGold) + gold;
  const feats = fresh.map(({ id }) => id);
  return { change: { gold: total, feats: [...before, ...feats] }, news: [{ userId: user._id as string, gold, total, feats }] };
}

export const recordHands = serverMutation({
  args: {
    // The last three are missing while a server from before there was gold is still running.
    records: v.array(v.object({
      userId: v.id('users'), won: v.boolean(), net: v.number(), payout: v.number(), gold: v.optional(v.number()), feats: v.optional(v.array(feat)),
    })),
    startGold: v.optional(v.number()),
  },
  handler: async (ctx, { records, startGold = 0 }) => {
    const rewards = [];
    for (const { userId, won, net, payout, gold = 0, feats = [] } of records) {
      const user = await ctx.db.get('users', userId);
      if (!user) continue;
      const handsWon = user.handsWon + (won ? 1 : 0);
      const { change, news } = rewarded(user, startGold, gold, feats, handsWon);
      await ctx.db.patch('users', userId, {
        handsPlayed: user.handsPlayed + 1,
        handsWon,
        biggestPot: Math.max(user.biggestPot, payout),
        netChips: user.netChips + net,
        ...change,
      });
      rewards.push(...news);
    }
    return rewards;
  },
});

/** For what happens outside of a hand's result. */
export const recordFeats = serverMutation({
  args: { userId: v.id('users'), feats: v.array(feat), startGold: v.number() },
  handler: async (ctx, { userId, feats, startGold }) => {
    const user = await ctx.db.get('users', userId);
    if (!user) return [];
    const { change, news } = rewarded(user, startGold, 0, feats, user.handsWon);
    await ctx.db.patch('users', userId, change);
    return news;
  },
});

const kind = v.union(v.literal('mask'), v.literal('back'), v.literal('cloth'));

async function putOn(ctx: MutationCtx, user: Doc<'users'>, on: keyof NonNullable<Doc<'users'>['look']>, item: string): Promise<void> {
  await ctx.db.patch('users', user._id, { look: { ...user.look, [on]: item } });
}

/**
 * Takes the gold and hands over the thing in one step, so nothing can be paid with the same gold twice. Returns false
 * if there is not enough. The game server has already looked up the price.
 */
export const buy = serverMutation({
  args: { userId: v.id('users'), key: v.string(), price: v.number(), startGold: v.number(), kind, item: v.string() },
  handler: async (ctx, { userId, key, price, startGold, kind: on, item }) => {
    const user = await ctx.db.get('users', userId);
    if (!user) return false;
    const { owned = [], gold = startGold } = user;
    if (!owned.includes(key)) {
      if (gold < price) return false;
      await ctx.db.patch('users', userId, { gold: gold - price, owned: [...owned, key] });
    }
    await putOn(ctx, user, on, item);
    return true;
  },
});

/** The game server has already checked that this person has it. */
export const wear = serverMutation({
  args: { userId: v.id('users'), kind, item: v.string() },
  handler: async (ctx, { userId, kind: on, item }) => {
    const user = await ctx.db.get('users', userId);
    if (user) await putOn(ctx, user, on, item);
  },
});
