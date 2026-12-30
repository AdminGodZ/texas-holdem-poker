import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { setTimeout } from 'node:timers/promises';
import { normalizeIP } from '@fastify/rate-limit';
import {
  type Account, actSchema, addBotSchema, awaySchema, type ClientToServerEvents, createTableSchema, pauseSchema, reactSchema, removeSeatSchema,
  type Reply, risingSchema, type ServerToClientEvents, showSchema, tableIdSchema, turnSecondsSchema, venueSchema,
} from '@poker/protocol';
import { problems } from '@poker/protocol/messages';
import { Server, type Socket } from 'socket.io';
import { ZodError } from 'zod';
import { type Accounts, hashToken, type User } from './accounts.ts';
import { isSameOrigin, SESSION_COOKIE } from './app.ts';
import { Limiter } from './limiter.ts';
import { type Table, TableError } from './table.ts';
import type { Tables } from './tables.ts';

interface SocketData {
  user: User;
  /** How many times sessions had been ended when this one was looked up. */
  ended: number;
}

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const MESSAGES_PER_WINDOW = 40;
const WINDOW_MS = 10_000;
const REACTION_GAP_MS = 1200;
/** Open windows, with room for some that were lost and not noticed yet. */
const CONNECTIONS_PER_USER = 10;

function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of header?.split(';') ?? []) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return undefined;
}

/** The visitor's address, found the same way as Fastify does it for all other requests. */
function addressOf(request: IncomingMessage, proxies: number): string {
  const forwarded = [request.headers['x-forwarded-for'] ?? []].flat().join(',').split(',').map((part) => part.trim()).filter(Boolean);
  const hops = [request.socket.remoteAddress ?? '', ...forwarded.reverse()];
  return normalizeIP(hops[Math.min(proxies, hops.length - 1)] ?? '');
}

const userRoom = (id: string): string => `user:${id}`;
const sessionRoom = (token: string): string => `session:${hashToken(token)}`;

export function attachSockets(
  server: HttpServer, accounts: Accounts, tables: Tables, { proxies, visitLimit }: { proxies: number; visitLimit: number },
) {
  const visits = new Limiter(visitLimit, 60_000);
  const messages = new Limiter(MESSAGES_PER_WINDOW, WINDOW_MS);
  let ended = 0;
  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(server, {
    maxHttpBufferSize: 16 * 1024,
    // Notices a dead connection within 18 seconds. The defaults take 45, which is longer than most turns.
    pingInterval: 10_000,
    pingTimeout: 8000,
    allowRequest: (request, decide) =>
      decide(null, isSameOrigin(request.headers.origin, request.headers.host) && visits.allows(addressOf(request, proxies))),
  });

  io.use((socket, next) => {
    const signedOut = () => next(new Error('signed-out'));
    const before = ended;
    let token: string | undefined;
    try {
      token = readCookie(socket.handshake.headers.cookie, SESSION_COOKIE);
    } catch {
      signedOut(); return;
    }
    accounts.userForSession(token).then((user) => {
      if (!user || !token) { signedOut(); return; }
      if ((io.sockets.adapter.rooms.get(userRoom(user.id))?.size ?? 0) >= CONNECTIONS_PER_USER) { next(new Error('too-many')); return; }
      // Joining here already makes many connections at once count each other.
      void socket.join([userRoom(user.id), sessionRoom(token)]);
      socket.data = { user, ended: before };
      next();
    }, (error: unknown) => {
      console.error('Could not check a session:', error);
      next(new Error('unavailable'));
    });
  });

  io.on('connection', (socket: GameSocket) => {
    const { user } = socket.data;
    // This one may have been ended while it was being looked up. The browser asks again, and then it is certain.
    if (socket.data.ended !== ended) { socket.disconnect(true); return; }
    let table: Table | null = null;
    let stopListening: (() => void) | null = null;

    const detach = () => {
      stopListening?.();
      stopListening = null;
      table = null;
    };

    /** Runs a request and turns anything that goes wrong into a message for the player. */
    const answer = async <T extends object>(ack: unknown, run: () => T | Promise<T>): Promise<void> => {
      if (typeof ack !== 'function') return;
      const reply = ack as (reply: Reply<T>) => void;
      if (!messages.allows(user.id)) { reply({ ok: false, error: problems.slow }); return; }
      try {
        reply({ ok: true, ...(await run()) });
      } catch (error) {
        if (error instanceof TableError) { reply({ ok: false, error: error.message }); return; }
        if (error instanceof ZodError) { reply({ ok: false, error: problems.reload }); return; }
        console.error('Table request failed:', error);
        reply({ ok: false, error: problems.failed });
      }
    };

    const current = (): Table => {
      if (!table) throw new TableError(problems.notAtTable);
      return table;
    };

    socket.on('table:create', (input, ack) =>
      answer(ack, () => ({ tableId: tables.create(user, createTableSchema.parse(input)).id })),
    );
    socket.on('table:enter', (input: { tableId?: unknown } | undefined, ack) =>
      answer(ack, async () => {
        const id = tableIdSchema.safeParse(input?.tableId);
        const next = id.success ? await tables.get(id.data) : null;
        if (!next) throw new TableError(problems.gone);
        if (!socket.connected) return {};
        if (!next.has(user.id)) tables.checkRoom(user.id);
        detach();
        stopListening = next.enter(user, {
          state: (view) => socket.emit('table:state', view),
          reaction: (event) => socket.emit('table:reaction', event),
          quip: (event) => socket.emit('table:quip', event),
          earned: (earned) => socket.emit('earned', earned),
          closed: (reason) => {
            detach();
            socket.emit('table:closed', reason);
          },
        });
        table = next;
        return {};
      }),
    );
    socket.on('table:leave', (ack) =>
      answer(ack, async () => {
        const leaving = current();
        detach();
        leaving.leave(user.id);
        // The home screen shows the results next, and the last hand should be in there. It is not worth a long wait.
        await Promise.race([tables.stored(leaving.id), setTimeout(1000, undefined, { ref: false })]);
        return {};
      }),
    );
    socket.on('table:start', (ack) => answer(ack, () => (current().start(user.id), {})));
    socket.on('table:act', (input, ack) =>
      answer(ack, () => {
        const { turnId, action } = actSchema.parse(input);
        current().playerActs(user.id, turnId, action);
        return {};
      }),
    );
    socket.on('table:restart', (ack) => answer(ack, () => (current().restart(user.id), {})));
    socket.on('table:away', (input, ack) =>
      answer(ack, () => (current().setAway(user.id, awaySchema.parse(input).away), {})),
    );
    socket.on('table:pause', (input, ack) =>
      answer(ack, () => (current().setPaused(user.id, pauseSchema.parse(input).paused), {})),
    );
    socket.on('table:turn-seconds', (input, ack) =>
      answer(ack, () => (current().setTurnSeconds(user.id, turnSecondsSchema.parse(input).turnSeconds), {})),
    );
    socket.on('table:rising', (input, ack) =>
      answer(ack, () => (current().setRising(user.id, risingSchema.parse(input).rising), {})),
    );
    socket.on('table:show', (input, ack) =>
      answer(ack, () => {
        const { hand, cards } = showSchema.parse(input);
        current().showCards(user.id, hand, cards);
        return {};
      }),
    );
    socket.on('table:venue', (input, ack) =>
      answer(ack, () => (current().setVenue(user.id, venueSchema.parse(input).venue), {})),
    );
    socket.on('table:add-bot', (input, ack) =>
      answer(ack, () => {
        const { seat, level } = addBotSchema.parse(input);
        current().addBot(user.id, seat, level);
        return {};
      }),
    );
    socket.on('table:remove-seat', (input, ack) =>
      answer(ack, () => {
        current().removeSeat(user.id, removeSeatSchema.parse(input).seat);
        return {};
      }),
    );
    let lastReaction = 0;
    socket.on('table:react', (input, ack) =>
      answer(ack, () => {
        const { reaction } = reactSchema.parse(input);
        if (Date.now() - lastReaction < REACTION_GAP_MS) return {};
        lastReaction = Date.now();
        current().react(user.id, reaction);
        return {};
      }),
    );
    socket.on('tables:mine', (ack) => answer(ack, async () => ({ tables: await tables.mine(user) })));
    socket.on('disconnect', detach);
  });

  /** Whoever is connected with a session that no longer counts has to go. */
  const end = (room: string) => {
    ended++;
    io.in(room).disconnectSockets(true);
  };

  return {
    /** Every open connection of this person, and every table they sit at, gets their new look. */
    dress: (userId: string, { username, look }: Pick<Account, 'username' | 'look'>) => {
      for (const { data } of io.sockets.sockets.values()) if (data.user.id === userId) data.user.look = look;
      tables.dress({ id: userId, username, look });
    },
    disconnectUser: (userId: string) => end(userRoom(userId)),
    disconnectSession: (token: string) => end(sessionRoom(token)),
    close: async () => {
      io.disconnectSockets(true);
      await io.close();
    },
  };
}
