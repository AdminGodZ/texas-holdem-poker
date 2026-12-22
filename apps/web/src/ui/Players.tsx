import { BOT_LEVELS, type BotLevel } from '@poker/engine';
import type { TableView } from '@poker/protocol';
import { type CSSProperties, useRef, useState } from 'react';
import { chips } from '../lib/story.ts';
import { PLAYER_COLORS } from '../scene/Figure.tsx';
import { Button, Dialog, Icon, IconButton } from './bits.tsx';
import { LEVEL_NAMES } from './TableSetup.tsx';

export const inviteLink = (tableId: string): string => `${window.location.origin}/table/${tableId}`;

export interface HostActions {
  onAddBot: (level: BotLevel) => void;
  onRemove: (seat: number) => void;
}

/** Copies the link with one click. The field also works by hand. */
export function Invite({ tableId }: { tableId: string }) {
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const link = inviteLink(tableId);
  const share = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      field.current?.select(); // The browser said no, so make copying by hand easy.
    }
  };
  return (
    <div className="invite">
      <input ref={field} readOnly value={link} aria-label="Invite link" onFocus={(event) => event.target.select()} />
      <Button look="cream" onClick={() => void share()}>
        <Icon name={copied ? 'check' : 'link'} />
        <span aria-live="polite">{copied ? 'Copied' : 'Copy link'}</span>
      </Button>
    </div>
  );
}

export function AddBots({ view, onAddBot }: { view: TableView; onAddBot: HostActions['onAddBot'] }) {
  const full = view.seats.every(Boolean);
  return (
    <div className="add-bots" role="group" aria-label="Add a bot">
      <span>{full ? 'Every seat is taken' : 'Add a bot'}</span>
      {BOT_LEVELS.map((level) => (
        <Button key={level} disabled={full} onClick={() => onAddBot(level)}>{LEVEL_NAMES[level]}</Button>
      ))}
    </div>
  );
}

export function PlayersDialog({ view, onClose, onAddBot, onRemove }: { view: TableView; onClose: () => void } & HostActions) {
  const { isHost } = view.you;
  return (
    <Dialog title="At this table" onClose={onClose}>
      <ul className="people">
        {view.seats.map((seat) => seat && (
          <li key={seat.seat} style={{ '--accent': PLAYER_COLORS[seat.seat] } as CSSProperties}>
            <span>
              <strong>{seat.name}{seat.seat === view.you.seat && ' (you)'}</strong>
              <small>
                {[
                  seat.level ? `${LEVEL_NAMES[seat.level]} bot` : seat.isHost ? 'Host' : 'Player',
                  seat.connected ? (seat.away ? 'away' : null) : 'disconnected',
                ].filter(Boolean).join(', ')}
              </small>
            </span>
            <b>{chips(seat.stack)}</b>
            {isHost && seat.seat !== view.you.seat && <IconButton icon="close" label={`Remove ${seat.name}`} onClick={() => onRemove(seat.seat)} />}
          </li>
        ))}
      </ul>
      {view.watching > 0 && <p className="dialog-intro">{view.watching} {view.watching === 1 ? 'person is' : 'people are'} waiting for a seat.</p>}
      {isHost && <AddBots view={view} onAddBot={onAddBot} />}
      <h3>Invite friends</h3>
      <Invite tableId={view.id} />
      <p className="dialog-intro">
        Blinds {view.settings.smallBlind} / {view.settings.smallBlind * 2}, {chips(view.settings.startingChips)} chips to start, {view.settings.turnSeconds} seconds per move.
      </p>
    </Dialog>
  );
}
