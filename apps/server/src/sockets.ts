import type { Server as HttpServer } from 'node:http';
import {
  actSchema, addBotSchema, awaySchema, type ClientToServerEvents, createTableSchema, reactSchema, removeSeatSchema, type Reply,
  type ServerToClientEvents, tableIdSchema,
} from '@poker/protocol';
import { Server, type Socket } from 'socket.io';
import { ZodError } from 'zod';
import type { Accounts, User } from './accounts.ts';
import { isSameOrigin, SESSION_COOKIE } from './app.ts';
import { type Table, TableError } from './table.ts';
import type { Tables } from './tables.ts';

interface SocketData {
  user: User;
}

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const MESSAGES_PER_WINDOW = 40;
const WINDOW_MS = 10_000;
const REACTION_GAP_MS = 1200;

function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of header?.split(';') ?? []) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return undefined;
}

export function attachSockets(server: HttpServer, accounts: Accounts, tables: Tables) {
  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(server, {
    maxHttpBufferSize: 16 * 1024,
    // Notices a dead connection within 18 seconds. The defaults take 45, which is longer than most turns.
    pingInterval: 10_000,
    pingTimeout: 8000,
    allowRequest: (request, decide) => decide(null, isSameOrigin(request.headers.origin, request.headers.host)),
  });

  io.use((socket, next) => {
    const signedOut = () => next(new Error('signed-out'));
    let token: string | undefined;
    try {
      token = readCookie(socket.handshake.headers.cookie, SESSION_COOKIE);
    } catch {
      signedOut(); return;
    }
    accounts.userForSession(token).then((user) => {
      if (!user) { signedOut(); return; }
      socket.data.user = user;
      next();
    }, next);
  });

  io.on('connection', (socket: GameSocket) => {
    const { user } = socket.data;
    let table: Table | null = null;
    let stopListening: (() => void) | null = null;
    let count = 0;
    let windowStart = Date.now();
    void socket.join(`user:${user.id}`);

    const detach = () => {
      stopListening?.();
      stopListening = null;
      table = null;
    };

    /** Runs a request and turns anything that goes wrong into a message for the player. */
    const answer = async <T extends object>(ack: unknown, run: () => T | Promise<T>): Promise<void> => {
      if (typeof ack !== 'function') return;
      const reply = ack as (reply: Reply<T>) => void;
      if (Date.now() - windowStart > WINDOW_MS) {
        windowStart = Date.now();
        count = 0;
      }
      if (++count > MESSAGES_PER_WINDOW) { reply({ ok: false, error: 'Slow down a little and try again.' }); return; }
      try {
        reply({ ok: true, ...(await run()) });
      } catch (error) {
        if (error instanceof TableError) { reply({ ok: false, error: error.message }); return; }
        if (error instanceof ZodError) { reply({ ok: false, error: 'That did not work. Reload the page and try again.' }); return; }
        console.error('Table request failed:', error);
        reply({ ok: false, error: 'Something broke on our side. Try again.' });
      }
    };

    const current = (): Table => {
      if (!table) throw new TableError('You are not at a table.');
      return table;
    };

    socket.on('table:create', (input, ack) =>
      answer(ack, () => ({ tableId: tables.create(user, createTableSchema.parse(input)).id })),
    );
    socket.on('table:enter', (input: { tableId?: unknown } | undefined, ack) =>
      answer(ack, async () => {
        const id = tableIdSchema.safeParse(input?.tableId);
        const next = id.success ? await tables.get(id.data) : null;
        if (!next) throw new TableError('This table does not exist any more.');
        if (!socket.connected) return {};
        detach();
        stopListening = next.enter(user, {
          state: (view) => socket.emit('table:state', view),
          reaction: (event) => socket.emit('table:reaction', event),
        });
        table = next;
        return {};
      }),
    );
    socket.on('table:leave', (ack) =>
      answer(ack, () => {
        const leaving = current();
        detach();
        leaving.leave(user.id);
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
    socket.on('table:rebuy', (ack) => answer(ack, () => (current().rebuy(user.id), {})));
    socket.on('table:away', (input, ack) =>
      answer(ack, () => (current().setAway(user.id, awaySchema.parse(input).away), {})),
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
        const removed = current().removeSeat(user.id, removeSeatSchema.parse(input).seat);
        if (removed) io.to(`user:${removed}`).emit('table:closed', 'The host removed you from the table.');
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

  return {
    disconnectUser: (userId: string) => io.in(`user:${userId}`).disconnectSockets(true),
    close: async () => {
      io.disconnectSockets(true);
      await io.close();
    },
  };
}
