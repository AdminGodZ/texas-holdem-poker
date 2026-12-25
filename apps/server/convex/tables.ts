import { type Infer, v } from 'convex/values';
import type { Doc } from './_generated/dataModel.js';
import type { MutationCtx, QueryCtx } from './_generated/server.js';
import { serverMutation, serverQuery } from './guard.ts';
import { tableState } from './schema.ts';

/** How many of a person's tables the home screen offers. */
const SHOWN = 5;

const byCode = (ctx: QueryCtx, code: string) =>
  ctx.db.query('tables').withIndex('by_code', (q) => q.eq('code', code)).unique();

const people = (state: Infer<typeof tableState>): string[] =>
  state.seats.flatMap((seat) => (seat?.kind === 'human' ? [seat.id] : []));

const seatsAt = (ctx: QueryCtx, table: Doc<'tables'>) =>
  ctx.db.query('seats').withIndex('by_table', (q) => q.eq('tableId', table._id)).collect();

export async function removeTable(ctx: MutationCtx, table: Doc<'tables'>): Promise<void> {
  for (const seat of await seatsAt(ctx, table)) await ctx.db.delete('seats', seat._id);
  await ctx.db.delete('tables', table._id);
}

export const get = serverQuery({
  args: { code: v.string() },
  handler: async (ctx, { code }) => (await byCode(ctx, code))?.state ?? null,
});

export const save = serverMutation({
  args: { code: v.string(), state: tableState },
  handler: async (ctx, { code, state }) => {
    const table = await byCode(ctx, code);
    const now = people(state);
    if (!table) {
      const tableId = await ctx.db.insert('tables', { code, state, updatedAt: Date.now() });
      for (const userId of now) await ctx.db.insert('seats', { userId, tableId });
      return;
    }
    await ctx.db.patch('tables', table._id, { state, updatedAt: Date.now() });
    // Most saves only change chips, so the seats are left alone unless someone came or went.
    const before = people(table.state);
    if (before.length === now.length && before.every((id) => now.includes(id))) return;
    for (const seat of await seatsAt(ctx, table)) {
      if (!now.includes(seat.userId)) await ctx.db.delete('seats', seat._id);
    }
    for (const userId of now) {
      if (!before.includes(userId)) await ctx.db.insert('seats', { userId, tableId: table._id });
    }
  },
});

export const remove = serverMutation({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const table = await byCode(ctx, code);
    if (table) await removeTable(ctx, table);
  },
});

/** Codes of the tables a person sits at, the most recently used first. */
export const mine = serverQuery({
  args: { userId: v.string() },
  handler: async (ctx, { userId }) => {
    const seats = await ctx.db.query('seats').withIndex('by_user', (q) => q.eq('userId', userId)).order('desc').take(50);
    const tables = await Promise.all(seats.map((seat) => ctx.db.get('tables', seat.tableId)));
    return tables
      .filter((table) => table !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, SHOWN)
      .map((table) => table.code);
  },
});
