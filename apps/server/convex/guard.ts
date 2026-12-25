import { customMutation, customQuery } from 'convex-helpers/server/customFunctions';
import { ConvexError, v } from 'convex/values';
import { env, mutation, query } from './_generated/server.js';

/** Functions are reachable from the internet, so each one checks that the game server is calling. */
const fromServer = {
  args: { secret: v.string() },
  input: (_ctx: unknown, { secret }: { secret: string }) => {
    if (secret !== env.SERVER_SECRET) throw new ConvexError('SERVER_SECRET does not match the one stored in Convex.');
    return Promise.resolve({ ctx: {}, args: {} });
  },
};

export const serverQuery = customQuery(query, fromServer);
export const serverMutation = customMutation(mutation, fromServer);
