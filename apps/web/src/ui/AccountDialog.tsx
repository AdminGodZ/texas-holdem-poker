import type { Account } from '@poker/protocol';
import { useState } from 'react';
import { useText } from '../i18n/index.ts';
import { changePassword, logout } from '../lib/api.ts';
import { closeSocket } from '../lib/connection.ts';
import { Portrait } from '../scene/Portrait.tsx';
import { Button, Dialog, Field, Gold, messageOf, Problem } from './bits.tsx';
import { useForm } from './useForm.ts';

/** Your results, your face and gold, your password, and the way out. */
export function AccountDialog({ account, onAccount, onLook, onCollection, onClose }: {
  account: Account;
  onAccount: (account: Account | null) => void;
  onLook: () => void;
  onCollection: () => void;
  onClose: () => void;
}) {
  const t = useText();
  const [changing, setChanging] = useState(false);
  const [changed, setChanged] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const { busy, problem, submit } = useForm(async ({ current, next }) => {
    onAccount(await changePassword(current ?? '', next ?? ''));
    closeSocket();
    setChanging(false);
    setChanged(true);
  });
  const signOut = async () => {
    try {
      await logout();
      closeSocket();
      onAccount(null);
      onClose();
    } catch (error) {
      setLeaving(messageOf(error));
    }
  };
  const { stats } = account;
  const share = stats.handsPlayed ? ` (${Math.round((stats.handsWon / stats.handsPlayed) * 100)}%)` : '';

  return (
    <Dialog title={t.account} onClose={onClose}>
      <div className="account-head">
        <Portrait mask={account.look.mask} />
        <div>
          <h3>{account.username}</h3>
          <Gold amount={account.gold} />
        </div>
      </div>
      <div className="actions">
        <Button look="line" onClick={onLook}>{t.changeFace}</Button>
        <Button look="line" onClick={onCollection}>{t.collection}</Button>
      </div>
      <dl className="stats">
        <div><dt>{t.handsPlayed}</dt><dd>{t.chips(stats.handsPlayed)}</dd></div>
        <div><dt>{t.handsWon}</dt><dd>{t.chips(stats.handsWon)}{share}</dd></div>
        <div><dt>{t.biggestPot}</dt><dd>{t.chips(stats.biggestPot)}</dd></div>
        <div><dt>{t.netChips}</dt><dd>{stats.netChips > 0 ? '+' : ''}{t.chips(stats.netChips)}</dd></div>
      </dl>
      {changing ? (
        <form onSubmit={submit}>
          <Field label={t.currentPassword} name="current" type="password" autoComplete="current-password" autoFocus />
          <Field label={t.newPassword} name="next" type="password" autoComplete="new-password" hint={t.minimumPassword} />
          <Problem>{problem}</Problem>
          <div className="actions">
            <Button look="ember" type="submit" disabled={busy}>{t.savePassword}</Button>
            <Button look="quiet" onClick={() => setChanging(false)}>{t.cancel}</Button>
          </div>
        </form>
      ) : (
        <>
          {changed && <p className="dialog-intro" role="status">{t.changed}</p>}
          <Problem>{leaving}</Problem>
          <div className="actions">
            <Button look="quiet" onClick={() => setChanging(true)}>{t.changePassword}</Button>
            <Button look="quiet" onClick={() => void signOut()}>{t.logout}</Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
