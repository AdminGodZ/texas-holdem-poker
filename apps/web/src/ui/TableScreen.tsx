import type { Action, BotLevel } from '@poker/engine';
import type { Account, Reaction, TableView, Venue } from '@poker/protocol';
import { HANDS_PER_BLIND, REACTIONS, SEATING_ORDER } from '@poker/protocol/options';
import { PACE } from '@poker/protocol/pace';
import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { useText, reactionText } from '../i18n/index.ts';
import { audio } from '../lib/audio.ts';
import { ask, type TableConnection } from '../lib/connection.ts';
import { useNotice } from '../lib/notice.ts';
import { navigate } from '../lib/route.ts';
import { updateSettings, useSettings } from '../lib/settings.ts';
import { type Caption, championOf, isBetweenGames } from '../lib/story.ts';
import { dye, useDye } from '../scene/colours.ts';
import type { Layout } from '../scene/layout.ts';
import { Button, Dialog, IconButton, messageOf } from './bits.tsx';
import { CollectionDialog } from './Collection.tsx';
import { Controls, Paused } from './Controls.tsx';
import { AddBots, type HostActions, Invite, PlayersDialog } from './Players.tsx';
import { RankingsDialog } from './Rankings.tsx';
import { Rewards } from './Rewards.tsx';
import { SceneDialog } from './SceneDialog.tsx';
import { HostRules, SettingsDialog, YourLook } from './Settings.tsx';
import { fit, Part, Stage, Word } from './Stage.tsx';
import { myTagTop } from './Tags.tsx';

const NOTICE_MS = 4200;

/** Everything on top of the picture while you are at a table. */
export function TableScreen({ view, layout, connection, account, onAccount }: {
  view: TableView;
  layout: Layout;
  connection: TableConnection;
  account: Account;
  onAccount: (account: Account) => void;
}) {
  const t = useText();
  const { muted } = useSettings();
  const [open, setOpen] = useState<'settings' | 'collection' | 'scene' | 'rankings' | 'players' | 'leave' | null>(null);
  const [notice, showNotice] = useNotice(NOTICE_MS);
  const [newTimer, showNewTimer] = useNotice<number>(NOTICE_MS);
  const [newBlinds, showNewBlinds] = useNotice<{ small: number; rising: boolean; up: boolean }>(NOTICE_MS);
  const [moved, showMoved] = useNotice<{ name: string; venue: Venue }>(NOTICE_MS);
  const { you } = view;
  useDye(account.look.mask);

  const complain = useCallback((error: unknown) => {
    audio.play('ui-error');
    showNotice(messageOf(error));
  }, [showNotice]);
  const tell = useCallback((send: Parameters<typeof ask>[0]) => void ask(send).catch(complain), [complain]);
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
      const seat = SEATING_ORDER.find((at) => !view.seats[at]);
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

  const setPaused = (paused: boolean) => tell((socket, ack) => socket.emit('table:pause', { paused }, ack));

  const myTurn = you.legal !== null && !view.paused;
  useEffect(() => {
    document.title = myTurn ? `${t.turn} - Texas Hold'em Poker` : "Texas Hold'em Poker";
    return () => {
      document.title = "Texas Hold'em Poker";
    };
  }, [myTurn, t]);

  const { turnSeconds } = view.settings;
  const knownTimer = useRef(turnSeconds);
  useEffect(() => {
    if (knownTimer.current === turnSeconds) return;
    knownTimer.current = turnSeconds;
    showNewTimer(turnSeconds);
  }, [turnSeconds, showNewTimer]);

  const { small } = view.blinds;
  const rising = view.blinds.upIn !== null;
  const knownBlinds = useRef({ small, rising });
  useEffect(() => {
    const before = knownBlinds.current;
    knownBlinds.current = { small, rising };
    const up = small > before.small;
    if (up) audio.play('chips-raise', { delay: 0.2 });
    if (up || rising !== before.rising) showNewBlinds({ small, rising, up });
  }, [small, rising, showNewBlinds]);

  const { venue, movedBy } = view;
  const knownVenue = useRef(venue);
  useEffect(() => {
    if (knownVenue.current === venue) return;
    knownVenue.current = venue;
    if (movedBy !== null) showMoved({ name: movedBy, venue });
  }, [venue, movedBy, showMoved]);
  const move = (next: Venue) => {
    // The next table you open stands there as well.
    updateSettings({ venue: next });
    tell((socket, ack) => socket.emit('table:venue', { venue: next }, ack));
  };

  const problem = !connection.online ? t.lost : notice && t.error(notice);
  const blindNews = newBlinds && (newBlinds.up ? t.blindsUp(t.blindPair(newBlinds.small)) : newBlinds.rising ? t.blindsRise(HANDS_PER_BLIND) : t.blindsStay(t.blindPair(newBlinds.small)));
  const message = problem ?? (moved && t.moved(moved.name, moved.venue)) ?? (newTimer && t.newTimer(newTimer)) ?? blindNews;

  const close = () => setOpen(null);
  const mine = you.seat === null ? undefined : view.seats[you.seat]?.hand;
  const myCards = mine && !mine.folded ? [...mine.cards.filter((card) => card !== null), ...(view.hand?.board ?? [])] : undefined;
  const seated = you.seat !== null;
  const result = view.hand?.result;
  const unseen = result?.shown.length === 0 && result.payouts[0]?.seat === you.seat;
  // At the end of a hand, phones have cards all over the middle of the table, and nothing to decide in the panel below.
  // Unless you won because everyone folded, since then you can show your cards there.
  const below = !unseen && (layout.portrait || layout.height <= 520) && connection.caption?.tone === 'win' && !you.away && Boolean(mine);
  const panel = layout.console.top + 62 * layout.unit;
  const pause = you.isHost && !view.paused && !isBetweenGames(view) && <IconButton icon="pause" label={t.pause} onClick={() => setPaused(true)} />;
  const alone = you.isHost && view.watching === 0 && !view.seats.some((seat) => seat?.kind === 'human' && seat.seat !== you.seat);

  return (
    <motion.main
      className="table-screen" data-portrait={layout.portrait || undefined} data-paused={view.paused || undefined} data-result-below={below || undefined}
      style={{ '--unit': layout.unit, '--tag-top': `${myTagTop(layout)}px` } as CSSProperties}
      initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: .3, duration: .5 } }} exit={{ opacity: 0, transition: { duration: 0.3 } }}
    >
      <div className="lights-down" />
      <h1 className="sr-only">{t.pokerTable} {view.id}</h1>
      <div className="bar">
        <IconButton icon="back" label={t.leaveTable} onClick={() => setOpen('leave')} />
        <div className="table-code">
          <span>{t.blinds} {t.blindPair(small)}{view.blinds.upIn !== null && !isBetweenGames(view) && <small>{t.blindsIn(view.blinds.upIn)}</small>}</span>
          <span>{t.table} <b>{view.id}</b></span>
        </div>
        {view.hand && (
          <div className="hand-stage">
            <strong>{view.hand.result ? t.result : view.hand.street === 'preflop' ? 'Pre-flop' : view.hand.street}</strong>
            <span>{t.hand} {view.hand.number}</span>
          </div>
        )}
        <span className="spacer" />
        {layout.portrait && pause}
        <IconButton icon="cards" label={t.rankings} onClick={() => setOpen('rankings')} />
        <IconButton icon="people" label={t.players} onClick={() => setOpen('players')} />
        <IconButton icon="scene" label={t.scene} onClick={() => setOpen('scene')} />
        <IconButton data-spare icon={muted ? 'muted' : 'sound'} label={muted ? t.soundOn : t.soundOff} onClick={() => updateSettings({ muted: !muted })} />
        <IconButton icon="settings" label={t.settings} onClick={() => setOpen('settings')} />
      </div>

      {view.phase === 'lobby' && <Lobby view={view} host={host} onStart={() => tell((socket, ack) => socket.emit('table:start', ack))} />}
      {view.phase === 'over' && <Finale view={view} onRestart={() => tell((socket, ack) => socket.emit('table:restart', ack))} onLeave={() => void leave()} />}
      <Title key={view.hand?.number} caption={view.hand ? connection.caption : null} top={below ? (panel + layout.height) / 2 : layout.pot.y} pot={view.hand?.pot ?? 0} />

      {(seated || you.isHost) && !isBetweenGames(view) && (
        <div className="corner">
          {seated && <Reactions onPick={(reaction) => tell((socket, ack) => socket.emit('table:react', { reaction }, ack))} />}
          {!layout.portrait && pause}
          {/* Alone with bots there is nobody to play on, so pausing does the job. During a pause this would slide under the pointer. */}
          {seated && !alone && !view.paused && !you.away && !you.out && (
            <IconButton icon="away" label={t.break} onClick={() => tell((socket, ack) => socket.emit('table:away', { away: true }, ack))} />
          )}
        </div>
      )}
      {!isBetweenGames(view) && (
        <Controls
          view={view} onAct={act}
          onBack={() => tell((socket, ack) => socket.emit('table:away', { away: false }, ack))}
          onShow={(cards) => tell((socket, ack) => socket.emit('table:show', { hand: view.hand?.number ?? 0, cards }, ack))}
        />
      )}

      {view.paused && <Paused view={view} onResume={() => setPaused(false)} />}

      <p className="sr-only" aria-live="polite">{connection.news}</p>
      <AnimatePresence>
        {message && (
          <motion.p className="notice" data-news={!problem || undefined} role="alert" initial={{ opacity: 0, y: -16, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: -10, x: '-50%' }}>
            {message}
          </motion.p>
        )}
      </AnimatePresence>

      <Rewards earned={connection.earned} />

      {open === 'settings' && (
        <SettingsDialog onClose={close}>
          <YourLook account={account} onOpen={() => setOpen('collection')} />
          {you.isHost && <HostRules turnSeconds={turnSeconds} rising={rising} />}
        </SettingsDialog>
      )}
      {open === 'collection' && <CollectionDialog account={account} onAccount={onAccount} onClose={close} />}
      {open === 'scene' && <SceneDialog venue={venue} onPick={move} onClose={close} />}
      {open === 'rankings' && <RankingsDialog cards={myCards} onClose={close} />}
      {open === 'players' && <PlayersDialog view={view} onClose={close} {...host} />}
      {open === 'leave' && (
        <Dialog small title={t.confirmLeave} onClose={close}>
          <p className="dialog-intro">
            {t.giveUp} {alone ? t.lastPlayer : seated && !you.out && view.phase !== 'lobby' && t.leaveHand}
          </p>
          <div className="actions">
            <Button look="ember" onClick={() => void leave()}>{t.leave}</Button>
            <Button look="quiet" onClick={close}>{t.stay}</Button>
          </div>
        </Dialog>
      )}
    </motion.main>
  );
}

function Lobby({ view, host, onStart }: { view: TableView; host: HostActions; onStart: () => void }) {
  const t = useText();
  const players = view.seats.filter(Boolean).length;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  const hostName = view.seats.find((seat) => seat?.isHost)?.name;
  return (
    <section className="lobby">
      <h2>{players < 2 ? t.who : t.tableCount(players)}</h2>
      <p>{local ? t.local : t.share}</p>
      <Invite tableId={view.id} />
      {view.you.isHost ? (
        <>
          <AddBots view={view} onAddBot={host.onAddBot} />
          <Button look="ember" className="start" disabled={players < 2} onClick={onStart}>{t.deal}</Button>
        </>
      ) : (
        <p className="waiting">{t.waitingForDeal(hostName)}</p>
      )}
    </section>
  );
}

/** Everybody sees the last hand end before the curtain comes down. */
const CURTAIN = 0.7;

/** The game is decided, and whoever won it takes the stage. The host can start a new one, in which everybody has chips again. */
function Finale({ view, onRestart, onLeave }: { view: TableView; onRestart: () => void; onLeave: () => void }) {
  const t = useText();
  const still = useSettings().motion === 'calm';
  const { you, seats, settings } = view;
  const champion = championOf(view);
  const mine = champion?.seat === you.seat;
  const title = champion ? t.winsGame(mine ? t.you : champion.name, mine) : you.out ? t.out : t.botsWin;
  const detail = mine ? t.allChips(t.chips(champion.stack)) : !you.out ? null : champion ? t.noChips : t.outBots;
  const [left, right] = t.winWords(champion && (mine ? t.you : champion.name), mine);
  // Of several bots, the one with the most chips steps forward.
  const face = champion ?? seats.reduce((best, seat) => (seat && seat.stack > (best?.stack ?? -1) ? seat : best), null);
  if (!face) return null;
  return (
    <motion.section
      className="home finale dyed" role="status" data-still={still || undefined} style={{ ...dye(face.mask), ...fit(left, right) }}
      initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: CURTAIN, duration: 0.6 } }}
    >
      <h2 className="sr-only">{title}</h2>
      <Stage mask={face.mask} view="over" act="face" still={still}>
        <div className="act" data-act="face" data-view="over">
          <div className="side left">
            <Word from="left" wait={CURTAIN + 0.35}>{left}</Word>
            <Part wait={CURTAIN + 0.75}>
              {detail && <p className="lead">{detail}</p>}
              <div className="actions">
                {you.isHost && <Button look="ember" onClick={onRestart}>{t.newGame}</Button>}
                <Button look={you.isHost ? 'quiet' : 'line'} onClick={onLeave}>{t.leaveTable}</Button>
              </div>
              <p className="fine">{you.isHost ? t.newGameHint(t.chips(settings.startingChips)) : t.waitingForGame(seats.find((seat) => seat?.isHost)?.name)}</p>
            </Part>
          </div>
          <div className="side right"><Word from="right" wait={CURTAIN + 0.35}>{right}</Word></div>
        </div>
      </Stage>
    </motion.section>
  );
}

/** Big words across the table, like a title card in a film. */
function Title({ caption, top, pot }: { caption: Caption | null; top: number; pot: number }) {
  const t = useText();
  const [gone, setGone] = useState<string | null>(null);
  const key = caption?.key;
  const passing = caption?.tone === 'allIn';
  useEffect(() => {
    if (!key || !passing) return;
    const timeout = setTimeout(() => setGone(key), 2400);
    return () => clearTimeout(timeout);
  }, [key, passing]);

  // The winner is only announced once the chips are out of the way.
  return (
    <AnimatePresence mode="wait">
      {caption && caption.key !== gone && (
        <motion.div
          key={caption.key} className="title-card dyed" data-tone={caption.tone} style={{ top, ...(caption.mask && dye(caption.mask)) }}
          initial={{ opacity: 0, scale: passing ? 1.3 : 0.94, y: '-50%' }}
          animate={{ opacity: 1, scale: 1, y: '-50%', transition: { delay: passing ? 0.15 : caption.detail ? PACE.payWinner + 0.4 : 0.9, duration: 0.8, ease: [0.16, 0.7, 0.2, 1] } }}
          exit={{ opacity: 0, transition: { duration: 0.3 } }}
        >
          <strong>{caption.text}</strong>
          {passing && <span>{t.pot} {t.chips(pot)}</span>}
          {caption.detail && <span data-late={caption.late ? true : undefined}>{caption.detail}</span>}
          {caption.out && <span className="knocked-out">{caption.out}</span>}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Reactions({ onPick }: { onPick: (reaction: Reaction) => void }) {
  const t = useText();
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
      <IconButton icon="smile" label={t.react} aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div className="reaction-picker">
          {REACTIONS.map((reaction) => (
            <button key={reaction} type="button" data-words={reaction.length > 3 || undefined} onClick={() => { onPick(reaction); setOpen(false); }}>{reactionText(reaction, t)}</button>
          ))}
        </div>
      )}
    </div>
  );
}
