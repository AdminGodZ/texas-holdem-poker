import { defineApp } from 'convex/server';
import { v } from 'convex/values';

export default defineApp({
  env: {
    /** Shared with the game server. Nobody else may call the functions in this folder. */
    SERVER_SECRET: v.string(),
  },
});
