import { internal } from './_generated/api.js';
import { internalMutation } from './_generated/server.js';
import { removeTable } from './tables.ts';

const KEEP_TABLES_MS = 7 * 24 * 60 * 60_000;
const BATCH = 200;

/** Deletes expired sessions and tables nobody has played at for a week. */
export const run = internalMutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    const now = Date.now();
    const sessions = await ctx.db.query('sessions').withIndex('by_expiry', (q) => q.lt('expiresAt', now)).take(BATCH);
    for (const session of sessions) await ctx.db.delete('sessions', session._id);
    const tables = await ctx.db.query('tables').withIndex('by_update', (q) => q.lt('updatedAt', now - KEEP_TABLES_MS)).take(BATCH);
    for (const table of tables) await removeTable(ctx, table);
    if (sessions.length === BATCH || tables.length === BATCH) await ctx.scheduler.runAfter(0, internal.cleanup.run, {});
  },
});
