import { ConvexHttpClient } from 'convex/browser';
import type { FunctionReference, FunctionReturnType } from 'convex/server';

type Query = FunctionReference<'query'>;
type Mutation = FunctionReference<'mutation'>;
/** The secret is added on the way out, so callers do not pass it. */
type Args<F extends Query | Mutation> = Omit<F['_args'], 'secret'>;

export interface Database {
  query<F extends Query>(fn: F, args: Args<F>): Promise<FunctionReturnType<F>>;
  mutation<F extends Mutation>(fn: F, args: Args<F>): Promise<FunctionReturnType<F>>;
}

/** Whatever runs the functions in `convex/`: the cloud, or this process in tests. */
interface Runner {
  query: (fn: Query, args: Record<string, unknown>) => Promise<unknown>;
  mutation: (fn: Mutation, args: Record<string, unknown>) => Promise<unknown>;
}

export function withSecret(runner: Runner, secret: string): Database {
  /** Some errors quote everything that was sent, and errors end up in the log. */
  const discreet = async (run: () => Promise<unknown>): Promise<unknown> => {
    try {
      return await run();
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes(secret)) throw error;
      // eslint-disable-next-line preserve-caught-error -- The original is exactly what must not be passed on.
      throw new Error(error.message.replaceAll(secret, '[secret]'));
    }
  };
  return {
    query: <F extends Query>(fn: F, args: Args<F>) => discreet(() => runner.query(fn, { ...args, secret })),
    mutation: <F extends Mutation>(fn: F, args: Args<F>) => discreet(() => runner.mutation(fn, { ...args, secret })),
  };
}

/** Without a limit, one stuck request would hold up everything a table still has to store. */
const TIMEOUT_MS = 15_000;

/** Calls the functions in `convex/` over HTTPS. */
export function openDatabase(url: string, secret: string): Database {
  const client = new ConvexHttpClient(url, {
    fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }),
  });
  return withSecret({
    query: (fn, args) => client.query(fn, args),
    // The client would otherwise send one mutation at a time for the whole server. Tables keep their own order.
    mutation: (fn, args) => client.mutation(fn, args, { skipQueue: true }),
  }, secret);
}
