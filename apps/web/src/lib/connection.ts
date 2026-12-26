import type { ClientToServerEvents, Earned, Quip, Reaction, Reply, ServerToClientEvents, TableView } from '@poker/protocol';
import { problems } from '@poker/protocol/messages';
import { PACE } from '@poker/protocol/pace';
import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useText } from '../i18n/index.ts';
import { playEvents } from './score.ts';
import { type Caption, captionAfter, type CaptionEvent, describe, eventsBetween, type StoryEvent } from './story.ts';

const RETRY_MS = 3000;

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: GameSocket | null = null;
let signedOut: (() => void) | null = null;

/** Decides what happens when the session is over, for example because the password was changed on another device. */
export const whenSignedOut = (run: () => void): void => {
  signedOut = run;
};

/** One connection per signed-in visit. It authenticates with the session cookie. */
export function getSocket(): GameSocket {
  if (socket) return socket;
  const fresh: GameSocket = io({ transports: ['websocket', 'polling'] });
  // The connection only retries by itself if the server cannot be reached or the line breaks. It gives up if the
  // server refuses it, which also happens while the database does not answer, and if the server ends it on purpose.
  fresh.on('connect_error', (error) => {
    if (error.message === 'signed-out') signedOut?.();
    else if (!fresh.active) setTimeout(() => { if (fresh === socket) fresh.connect(); }, RETRY_MS);
  });
  fresh.on('disconnect', (reason) => {
    if (reason === 'io server disconnect') fresh.connect();
  });
  return (socket = fresh);
}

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
    const timer = setTimeout(() => reject(new Error(problems.timeout)), TIMEOUT_MS);
    send(getSocket(), (reply) => {
      clearTimeout(timer);
      if (reply.ok) resolve(reply);
      else reject(new Refusal(reply.error));
    });
  });
}

/** Something above a player's head: a reaction someone picked, or a line from a bot. */
export type Remark = { id: number; seat: number } & ({ reaction: Reaction } | { quip: Quip });

export interface TableConnection {
  view: TableView | null;
  caption: Caption | null;
  /** The latest news in words, for screen readers. */
  news: string;
  online: boolean;
  remarks: Remark[];
  /** What the last hand was worth, once you have seen that you won it. */
  earned: Earned | null;
}

const REACTION_MS = 3200;
/** Long enough to read a short sentence while something else is going on. */
const QUIP_MS = 4600;

/**
 * Joins a table and keeps up with it, also through lost connections.
 * @param onClosed The table cannot be opened, or the seat was lost. Must not change between renders.
 * @param onEarned You have more gold than before. Must not change between renders.
 */
export function useTableConnection(tableId: string | null, onClosed: (message: string) => void, onEarned: (earned: Earned) => void): TableConnection {
  const t = useText();
  const [state, setState] = useState<{ view: TableView; caption: CaptionEvent | null; news: StoryEvent[] } | null>(null);
  const [online, setOnline] = useState(true);
  const [remarks, setRemarks] = useState<Remark[]>([]);
  const [earned, setEarned] = useState<Earned | null>(null);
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
    const lost = () => setOnline(false);
    const receive = (view: TableView) => {
      if (view.id !== tableId) return;
      const events = eventsBetween(last, view);
      last = view;
      playEvents(events, view);
      const caption = captionAfter(events, view);
      setState((before) => ({
        view,
        caption: caption === undefined ? (before?.caption ?? null) : caption,
        news: events.length ? events : (before?.news ?? []),
      }));
    };
    const show = (event: { seat: number } & ({ reaction: Reaction } | { quip: Quip })) => {
      const id = ++counter.current;
      setRemarks((list) => [...list.filter((r) => r.seat !== event.seat), { id, ...event }]);
      setTimeout(() => setRemarks((list) => list.filter((r) => r.id !== id)), 'quip' in event ? QUIP_MS : REACTION_MS);
    };
    // The server says it right away, but nobody wants to know before the winner is called and paid.
    const waits = new Set<ReturnType<typeof setTimeout>>();
    const earn = (reward: Earned) => {
      const wait = last?.hand?.result?.shown.length ? PACE.payWinner + PACE.chips + 0.3 : 1.6;
      const timer = setTimeout(() => {
        waits.delete(timer);
        setEarned(reward);
        onEarned(reward);
      }, wait * 1000);
      waits.add(timer);
    };
    connection.on('connect', connected);
    connection.on('disconnect', lost);
    connection.on('connect_error', lost);
    connection.on('table:state', receive);
    connection.on('table:closed', onClosed);
    connection.on('table:reaction', show);
    connection.on('table:quip', show);
    connection.on('earned', earn);
    if (connection.connected) enter();
    return () => {
      connection.off('connect', connected);
      connection.off('disconnect', lost);
      connection.off('connect_error', lost);
      connection.off('table:state', receive);
      connection.off('table:closed', onClosed);
      connection.off('table:reaction', show);
      connection.off('table:quip', show);
      connection.off('earned', earn);
      for (const timer of waits) clearTimeout(timer);
      // The table keeps the seat, but no longer counts this person as present.
      closeSocket();
      setState(null);
      setRemarks([]);
      setEarned(null);
      setOnline(true);
    };
  }, [tableId, onClosed, onEarned]);

  const mine = state?.view.id === tableId ? state : null;
  const caption = mine?.caption;
  const words = mine && caption && describe(caption.event, mine.view, t);
  const news = mine?.news.map((event) => describe(event, mine.view, t))
    .map((item) => item && [item.text, item.detail, item.out].filter(Boolean).join(', ')).filter(Boolean);
  return {
    view: mine?.view ?? null,
    caption: caption && words ? { key: caption.key, tone: caption.tone, ...words } : null,
    news: news?.length ? `${news.join('. ')}.` : '',
    online,
    remarks,
    earned,
  };
}
