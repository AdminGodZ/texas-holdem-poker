import { v } from 'convex/values';
import type { QueryCtx } from './_generated/server.js';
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

/** Stores a new password and signs out every session. */
export const changePassword = serverMutation({
  args: { userId: v.id('users'), passwordHash: v.string() },
  handler: async (ctx, { userId, passwordHash }) => {
    await ctx.db.patch('users', userId, { passwordHash });
    const sessions = await ctx.db.query('sessions').withIndex('by_user', (q) => q.eq('userId', userId)).collect();
    for (const session of sessions) await ctx.db.delete('sessions', session._id);
  },
});

export const openSession = serverMutation({
  args: { userId: v.id('users'), tokenHash: v.string(), expiresAt: v.number() },
  handler: async (ctx, session) => {
    await ctx.db.insert('sessions', session);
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
    return user && { user: { id: user._id, username: user.username }, expiresAt: found.expiresAt };
  },
});

export const account = serverQuery({
  args: { userId: v.id('users') },
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get('users', userId);
    if (!user) return null;
    const { username, handsPlayed, handsWon, biggestPot, netChips } = user;
    return { username, createdAt: user._creationTime, stats: { handsPlayed, handsWon, biggestPot, netChips } };
  },
});

export const recordHands = serverMutation({
  args: {
    records: v.array(v.object({ userId: v.id('users'), won: v.boolean(), net: v.number(), payout: v.number() })),
  },
  handler: async (ctx, { records }) => {
    for (const { userId, won, net, payout } of records) {
      const user = await ctx.db.get('users', userId);
      if (!user) continue;
      await ctx.db.patch('users', userId, {
        handsPlayed: user.handsPlayed + 1,
        handsWon: user.handsWon + (won ? 1 : 0),
        biggestPot: Math.max(user.biggestPot, payout),
        netChips: user.netChips + net,
      });
    }
  },
});
