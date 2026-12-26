import { BOT_LEVELS, type BotLevel } from '@poker/engine';
import type { TableView } from '@poker/protocol';
import { HANDS_PER_BLIND } from '@poker/protocol/options';
import { useRef, useState } from 'react';
import { useText } from '../i18n/index.ts';
import { Portrait } from '../scene/Portrait.tsx';
import { Button, Dialog, Icon, IconButton } from './bits.tsx';

export const inviteLink = (tableId: string): string => `${window.location.origin}/table/${tableId}`;

export interface HostActions {
  onAddBot: (level: BotLevel) => void;
  onRemove: (seat: number) => void;
}

/** Copies the link with one click. The field also works by hand. */
export function Invite({ tableId }: { tableId: string }) {
  const t = useText();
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
      <input ref={field} readOnly value={link} aria-label={t.inviteLink} onFocus={(event) => event.target.select()} />
      <Button look="cream" onClick={() => void share()}>
        <Icon name={copied ? 'check' : 'link'} />
        <span aria-live="polite">{copied ? t.copied : t.copy}</span>
      </Button>
    </div>
  );
}

export function AddBots({ view, onAddBot }: { view: TableView; onAddBot: HostActions['onAddBot'] }) {
  const t = useText();
  if (view.seats.every(Boolean)) return null;
  return (
    <div className="add-bots" role="group" aria-label={t.addBot}>
      <span>{t.addBot}</span>
      {BOT_LEVELS.map((level) => (
        <Button key={level} onClick={() => onAddBot(level)}>{t.levels[level]}</Button>
      ))}
    </div>
  );
}

export function PlayersDialog({ view, onClose, onAddBot, onRemove }: { view: TableView; onClose: () => void } & HostActions) {
  const t = useText();
  const { isHost } = view.you;
  return (
    <Dialog title={t.atTable} onClose={onClose}>
      <ul className="people">
        {view.seats.map((seat) => seat && (
          <li key={seat.seat}>
            <Portrait seat={seat.seat} />
            <span>
              <strong>{seat.name}{seat.seat === view.you.seat && ` (${t.you.toLowerCase()})`}</strong>
              <small>
                {[
                  seat.level ? t.botLevel[seat.level] : seat.isHost ? t.host : t.player,
                  seat.temper && t.tempers[seat.temper],
                  seat.connected ? (seat.away ? t.away.toLowerCase() : null) : t.disconnected.toLowerCase(),
                ].filter(Boolean).join(', ')}
              </small>
            </span>
            <b>{t.chips(seat.stack)}</b>
            {isHost && seat.seat !== view.you.seat && <IconButton icon="close" label={t.remove(seat.name)} onClick={() => onRemove(seat.seat)} />}
          </li>
        ))}
      </ul>
      {view.watching > 0 && <p className="dialog-intro">{t.waitingCount(view.watching)}</p>}
      {isHost && <AddBots view={view} onAddBot={onAddBot} />}
      <h3>{t.inviteFriends}</h3>
      <Invite tableId={view.id} />
      <p className="dialog-intro">
        {t.summary(t.blindPair(view.blinds.small), t.chips(view.settings.startingChips), view.settings.turnSeconds)}
        {view.blinds.upIn !== null && ` ${t.blindsRise(HANDS_PER_BLIND)}`}
      </p>
    </Dialog>
  );
}
