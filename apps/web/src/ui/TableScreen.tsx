import type { Action, BotLevel } from '@poker/engine';
import type { ClientToServerEvents, Reply, TableView } from '@poker/protocol';
import { REACTIONS } from '@poker/protocol/options';
import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { audio } from '../lib/audio.ts';
import { ask, type TableConnection } from '../lib/connection.ts';
import { navigate } from '../lib/route.ts';
import { updateSettings, useSettings } from '../lib/settings.ts';
import { type Caption, chips } from '../lib/story.ts';
import type { Layout } from '../scene/layout.ts';
import { Button, Dialog, IconButton, messageOf } from './bits.tsx';
import { Controls } from './Controls.tsx';
import { myTagTop } from './Tags.tsx';
import { AddBots, type HostActions, Invite, PlayersDialog } from './Players.tsx';
import { RankingsDialog } from './Rankings.tsx';
import { SettingsDialog } from './Settings.tsx';

type Send = (socket: Socket<object, ClientToServerEvents>, ack: (reply: Reply) => void) => void;

const NOTICE_MS = 4200;

/** Everything on top of the picture while you are at a table. */
export function TableScreen({ view, layout, connection }: { view: TableView; layout: Layout; connection: TableConnection }) {
  const { muted } = useSettings();
  const [open, setOpen] = useState<'settings' | 'rankings' | 'players' | 'leave' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { you } = view;

  const complain = useCallback((error: unknown) => {
    audio.play('ui-error');
    setNotice(messageOf(error));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(null), NOTICE_MS);
  }, []);
  const tell = useCallback((send: Send) => void ask(send as Parameters<typeof ask>[0]).catch(complain), [complain]);
  const act = useCallback(
    (turnId: number, action: Action) =>
      ask((socket, ack) => socket.emit('table:act', { turnId, action }, ack)).then(
        () => undefined,
        (error: unknown) => {
          complain(error);
          throw error;
        },
      ),
    [complain],
  );
  const host: HostActions = {
    onAddBot: (level: BotLevel) => {
      const seat = [4, 2, 6, 1, 7, 3, 5, 0].find((at) => !view.seats[at]);
      if (seat !== undefined) tell((socket, ack) => socket.emit('table:add-bot', { seat, level }, ack));
    },
    onRemove: (seat) => tell((socket, ack) => socket.emit('table:remove-seat', { seat }, ack)),
  };
  const leave = async () => {
    try {
      await ask((socket, ack) => socket.emit('table:leave', ack));
      navigate('/');
    } catch (error) {
      complain(error);
    }
  };

  const myTurn = you.legal !== null;
  useEffect(() => {
    document.title = myTurn ? "Your turn - Texas Hold'em Poker" : "Texas Hold'em Poker";
    return () => {
      document.title = "Texas Hold'em Poker";
    };
  }, [myTurn]);

  const close = () => setOpen(null);
  const seated = you.seat !== null;

  return (
    <motion.main
      className="table-screen" data-portrait={layout.portrait || undefined}
      style={{ '--unit': layout.unit, '--tag-top': `${myTagTop(layout)}px` } as CSSProperties}
      initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: .18, duration: .32 } }} exit={{ opacity: 0, transition: { duration: 0.3 } }}
    >
      <h1 className="sr-only">Poker table {view.id}</h1>
      <div className="bar">
        <IconButton icon="back" label="Leave the table" onClick={() => setOpen('leave')} />
        <div className="table-code">
          <span>Table <b>{view.id}</b></span>
          <span>Blinds {view.settings.smallBlind} / {view.settings.smallBlind * 2}</span>
        </div>
        <span className="spacer" />
        <IconButton icon="cards" label="Which hand wins" onClick={() => setOpen('rankings')} />
        <IconButton icon="people" label="Players and invites" onClick={() => setOpen('players')} />
        <IconButton icon={muted ? 'muted' : 'sound'} label={muted ? 'Turn sound on' : 'Turn sound off'} onClick={() => updateSettings({ muted: !muted })} />
        <IconButton icon="settings" label="Settings" onClick={() => setOpen('settings')} />
      </div>

      {view.phase === 'lobby' && <Lobby view={view} host={host} onStart={() => tell((socket, ack) => socket.emit('table:start', ack))} />}
      <Title key={view.hand?.number} caption={connection.caption} top={layout.pot.y} pot={view.hand?.pot ?? 0} />

      {seated && view.phase !== 'lobby' && (
        <div className="corner">
          {view.hand && (
            <div className="hand-stage">
              <span>Hand #{view.hand.number}</span>
              <strong>{view.hand.result ? 'Result' : view.hand.street === 'preflop' ? 'Pre-flop' : view.hand.street}</strong>
            </div>
          )}
          <Reactions onPick={(reaction) => tell((socket, ack) => socket.emit('table:react', { reaction }, ack))} />
          {!you.away && !you.outOfChips && (
            <IconButton icon="away" label="Take a break" onClick={() => tell((socket, ack) => socket.emit('table:away', { away: true }, ack))} />
          )}
        </div>
      )}
      {view.phase !== 'lobby' && (
        <Controls
          view={view} onAct={act}
          onRebuy={() => tell((socket, ack) => socket.emit('table:rebuy', ack))}
          onBack={() => tell((socket, ack) => socket.emit('table:away', { away: false }, ack))}
        />
      )}

      <p className="sr-only" aria-live="polite">{connection.news}</p>
      <AnimatePresence>
        {(notice ?? !connection.online) && (
          <motion.p className="notice" role="alert" initial={{ opacity: 0, y: -16, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: -10, x: '-50%' }}>
            {connection.online ? notice : 'Connection lost. Trying to get back to the table.'}
          </motion.p>
        )}
      </AnimatePresence>

      {open === 'settings' && <SettingsDialog onClose={close} />}
      {open === 'rankings' && <RankingsDialog onClose={close} />}
      {open === 'players' && <PlayersDialog view={view} onClose={close} {...host} />}
      {open === 'leave' && (
        <Dialog title="Leave the table?" onClose={close}>
          <p className="dialog-intro">
            {seated && view.phase !== 'lobby' ? 'You give up your seat and your chips stay behind. A hand in progress counts as folded.' : 'You give up your seat.'}
            {you.isHost && !view.seats.some((seat) => seat?.kind === 'human' && seat.seat !== you.seat) && ' Nobody else is here, so the table closes.'}
          </p>
          <div className="panel-actions">
            <Button look="ember" onClick={() => void leave()}>Leave</Button>
            <Button look="quiet" onClick={close}>Stay</Button>
          </div>
        </Dialog>
      )}
    </motion.main>
  );
}

function Lobby({ view, host, onStart }: { view: TableView; host: HostActions; onStart: () => void }) {
  const players = view.seats.filter(Boolean).length;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  const hostName = view.seats.find((seat) => seat?.isHost)?.name ?? 'the host';
  return (
    <section className="lobby">
      <h2>{players < 2 ? 'Who is playing?' : `${players} at the table`}</h2>
      <p>{local ? 'Local game. Open the link in another browser on this computer to join.' : 'Share this link to invite friends to your table.'}</p>
      <Invite tableId={view.id} />
      {view.you.isHost ? (
        <>
          <AddBots view={view} onAddBot={host.onAddBot} />
          <Button look="ember" className="start" disabled={players < 2} onClick={onStart}>Deal the cards</Button>
        </>
      ) : (
        <p className="waiting">Waiting for {hostName} to deal the cards.</p>
      )}
    </section>
  );
}

/** Big words across the table, like a title card in a film. */
function Title({ caption, top, pot }: { caption: Caption | null; top: number; pot: number }) {
  const [gone, setGone] = useState<string | null>(null);
  const key = caption?.key;
  const passing = caption?.tone === 'allIn';
  useEffect(() => {
    if (!key || !passing) return;
    const timeout = setTimeout(() => setGone(key), 2100);
    return () => clearTimeout(timeout);
  }, [key, passing]);

  return (
    <AnimatePresence>
      {caption && caption.key !== gone && (
        <motion.div
          key={caption.key} className="title-card" data-tone={caption.tone} style={{ top }}
          initial={{ opacity: 0, scale: passing ? 1.5 : 0.9, y: '-50%' }}
          animate={{ opacity: 1, scale: 1, y: '-50%', transition: { delay: caption.detail ? 0.9 : 0.1, duration: 0.55, ease: [0.16, 0.8, 0.2, 1] } }}
          exit={{ opacity: 0, transition: { duration: 0.25 } }}
        >
          <strong>{caption.text}</strong>
          {passing && <span>Pot {chips(pot)}</span>}
          {caption.detail && <span>{caption.detail}</span>}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Reactions({ onPick }: { onPick: (reaction: (typeof REACTIONS)[number]) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', outside);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', outside);
    };
  }, [open]);
  return (
    <div className="reactions" ref={box}>
      <IconButton icon="smile" label="React" aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div className="reaction-picker">
          {REACTIONS.map((reaction) => (
            <button key={reaction} type="button" data-words={reaction.length > 3 || undefined} onClick={() => { onPick(reaction); setOpen(false); }}>{reaction}</button>
          ))}
        </div>
      )}
    </div>
  );
}
