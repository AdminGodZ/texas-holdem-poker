import type { ClientToServerEvents, Reaction, Reply, ServerToClientEvents, TableView } from '@poker/protocol';
import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { playEvents } from './score.ts';
import { type Caption, captionAfter, describe, eventsBetween } from './story.ts';

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: GameSocket | null = null;

/** One connection per signed-in visit. It authenticates with the session cookie. */
export const getSocket = (): GameSocket => (socket ??= io({ transports: ['websocket', 'polling'] }));

export function closeSocket(): void {
  socket?.disconnect();
  socket = null;
}

const TIMEOUT_MS = 8000;

/** The server understood and said no, as opposed to not answering at all. */
class Refusal extends Error {}

/** Sends a request and resolves with the answer, or throws with a message for the player. */
export function ask<T extends object = object>(send: (socket: GameSocket, ack: (reply: Reply<T>) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The game server is not answering. Check your connection.')), TIMEOUT_MS);
    send(getSocket(), (reply) => {
      clearTimeout(timer);
      if (reply.ok) resolve(reply);
      else reject(new Refusal(reply.error));
    });
  });
}

export interface ShownReaction {
  id: number;
  seat: number;
  reaction: Reaction;
}

export interface TableConnection {
  view: TableView | null;
  caption: Caption | null;
  /** The latest news in words, for screen readers. */
  news: string;
  online: boolean;
  reactions: ShownReaction[];
}

const REACTION_MS = 3200;

interface Handlers {
  onSignedOut: () => void;
  /** The table cannot be opened, or the seat was lost. */
  onClosed: (message: string) => void;
}

/** Joins a table and keeps up with it, also through lost connections. The handlers must not change between renders. */
export function useTableConnection(tableId: string | null, { onSignedOut, onClosed }: Handlers): TableConnection {
  const [state, setState] = useState<{ view: TableView; caption: Caption | null; news: string } | null>(null);
  const [online, setOnline] = useState(true);
  const [reactions, setReactions] = useState<ShownReaction[]>([]);
  const counter = useRef(0);

  useEffect(() => {
    if (!tableId) return;
    const connection = getSocket();
    let last: TableView | null = null;
    const enter = () => {
      ask((s, ack) => s.emit('table:enter', { tableId }, ack)).catch((error: unknown) => {
        if (error instanceof Refusal) onClosed(error.message);
        else if (connection === socket) connection.disconnect().connect();
      });
    };
    const connected = () => {
      setOnline(true);
      enter();
    };
    const lost = (reason: string) => {
      setOnline(false);
      // The server ends connections on purpose when the password changed. Those do not retry by themselves.
      if (reason === 'io server disconnect') connection.connect();
    };
    const refused = (error: Error) => {
      if (error.message === 'signed-out') onSignedOut();
      else setOnline(false);
    };
    const receive = (view: TableView) => {
      if (view.id !== tableId) return;
      const events = eventsBetween(last, view);
      last = view;
      playEvents(events, view);
      const caption = captionAfter(events, view);
      const news = events.map((event) => describe(event, view)).map((words) => words && [words.text, words.detail].filter(Boolean).join(', ')).filter(Boolean);
      setState((before) => ({
        view,
        caption: caption === undefined ? (before?.caption ?? null) : caption,
        news: news.length ? `${news.join('. ')}.` : (before?.news ?? ''),
      }));
    };
    const reacted = (event: { seat: number; reaction: Reaction }) => {
      const id = ++counter.current;
      setReactions((list) => [...list.filter((r) => r.seat !== event.seat), { id, ...event }]);
      setTimeout(() => setReactions((list) => list.filter((r) => r.id !== id)), REACTION_MS);
    };
    connection.on('connect', connected);
    connection.on('disconnect', lost);
    connection.on('connect_error', refused);
    connection.on('table:state', receive);
    connection.on('table:closed', onClosed);
    connection.on('table:reaction', reacted);
    if (connection.connected) enter();
    return () => {
      connection.off('connect', connected);
      connection.off('disconnect', lost);
      connection.off('connect_error', refused);
      connection.off('table:state', receive);
      connection.off('table:closed', onClosed);
      connection.off('table:reaction', reacted);
      // The table keeps the seat, but no longer counts this person as present.
      closeSocket();
      setState(null);
      setReactions([]);
      setOnline(true);
    };
  }, [tableId, onSignedOut, onClosed]);

  const mine = state?.view.id === tableId ? state : null;
  return {
    view: mine?.view ?? null,
    caption: mine?.caption ?? null,
    news: mine?.news ?? '',
    online,
    reactions,
  };
}
