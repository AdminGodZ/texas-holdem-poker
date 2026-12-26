import type { Account, OpenTable } from '@poker/protocol';
import { problems } from '@poker/protocol/messages';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, type SubmitEvent, useEffect, useState } from 'react';
import { useText } from '../i18n/index.ts';
import { ApiError, changePassword, login, logout, register } from '../lib/api.ts';
import { audio } from '../lib/audio.ts';
import { ask, closeSocket } from '../lib/connection.ts';
import { navigate, readTableCode, tablePath } from '../lib/route.ts';
import { updateSettings, useSettings } from '../lib/settings.ts';
import { Portrait } from '../scene/Portrait.tsx';
import { Button, Field, Gold, Icon, IconButton, type IconName, messageOf, Problem } from './bits.tsx';
import { CollectionDialog } from './Collection.tsx';
import { RankingsDialog } from './Rankings.tsx';
import { LanguageSwitch, SettingsDialog } from './Settings.tsx';
import { TableSetup } from './TableSetup.tsx';
import { Wordmark } from './Wordmark.tsx';

type Page = 'menu' | 'register' | 'login' | 'bots' | 'friends' | 'join' | 'account';

interface Props {
  /** Undefined while the session is still being checked. */
  account: Account | null | undefined;
  onAccount: (account: Account | null) => void;
  /** Set when someone followed an invite link. */
  invited: boolean;
  notice: string | null;
  onRetry: (() => void) | null;
}

export function Home({ account, onAccount, invited, notice, onRetry }: Props) {
  const t = useText();
  const { muted } = useSettings();
  const [page, setPage] = useState<Page>('menu');
  const [dialog, setDialog] = useState<'settings' | 'rankings' | 'collection' | null>(null);
  const go = (next: Page) => {
    audio.play('ui-open');
    setPage(next);
  };
  const back = () => setPage('menu');
  const signedIn = (next: Account) => {
    onAccount(next);
    setPage('menu');
  };

  let content: ReactNode;
  if (account === undefined) content = onRetry ? <Unreachable onRetry={onRetry} /> : null;
  else if (account === null) {
    if (page === 'register' || page === 'login') content = <SignIn key={page} mode={page} onDone={signedIn} onSwitch={go} onBack={back} />;
    else {
      content = (
        <Menu intro={invited ? t.invited : t.intro}>
          <MenuItem title={t.create} icon="addUser" onClick={() => go('register')} />
          <MenuItem title={t.login} icon="login" onClick={() => go('login')} />
        </Menu>
      );
    }
  } else if (page === 'bots' || page === 'friends') content = <TableSetup key={page} friends={page === 'friends'} onBack={back} />;
  else if (page === 'join') content = <JoinTable onBack={back} />;
  else if (page === 'account') content = <AccountPanel account={account} onAccount={onAccount} onBack={back} onCollection={() => setDialog('collection')} />;
  else content = <MainMenu account={account} go={go} />;

  return (
    <motion.main className="home" exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
      <div className="home-corner">
        <LanguageSwitch compact />
        <IconButton icon={muted ? 'muted' : 'sound'} label={muted ? t.soundOn : t.soundOff} onClick={() => updateSettings({ muted: !muted })} />
        <IconButton icon="cards" label={t.rankings} onClick={() => setDialog('rankings')} />
        <IconButton icon="settings" label={t.settings} onClick={() => setDialog('settings')} />
      </div>
      {/* Keep the logo, actions and their layout together until the outgoing screen is invisible. */}
      <AnimatePresence mode="wait" initial={false}>
        {content && (
          <motion.div
            key={account ? page : `${String(account)}-${page}`}
            className="home-page"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.2, ease: 'easeOut' } }}
            exit={{ opacity: 0, transition: { duration: 0.12, ease: 'easeIn' } }}
          >
            {account && page === 'menu' && (
              <div className="home-you">
                <button type="button" aria-label={`${t.account}, ${account.username}`} className="profile" onClick={() => go('account')}>
                  <Portrait mask={account.look.mask} /><span>{account.username}</span><Icon name="back" />
                </button>
                <button type="button" aria-label={`${t.collection}, ${t.goldAmount(account.gold)}`} className="profile purse" onClick={() => setDialog('collection')}>
                  <span>{t.collection}</span><Gold amount={account.gold} />
                </button>
              </div>
            )}
            <div className="home-column" data-page={page}>
              <Wordmark />
              {notice && <p className="home-notice" role="status">{t.error(notice)}</p>}
              {content}
            </div>
            {page === 'menu' && <div className="play-money"><span aria-hidden>♠</span> {t.playMoney} <span aria-hidden>♠</span></div>}
          </motion.div>
        )}
      </AnimatePresence>
      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}
      {dialog === 'collection' && account && <CollectionDialog account={account} onAccount={onAccount} onClose={() => setDialog(null)} />}
      {dialog === 'rankings' && <RankingsDialog onClose={() => setDialog(null)} />}
    </motion.main>
  );
}

function Menu({ intro, children }: { intro: string; children: ReactNode }) {
  return (
    <>
      <p className="home-intro">{intro}</p>
      <nav className="menu"><ul>{children}</ul></nav>
    </>
  );
}

function MenuItem({ title, detail, icon, onClick }: {
  title: string;
  detail?: string;
  icon: IconName;
  onClick: () => void;
}) {
  return (
    <li>
      <button type="button" onClick={onClick}>
        <Icon name={icon} />
        <span><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
        <Icon name="back" />
      </button>
    </li>
  );
}

function MainMenu({ account, go }: { account: Account; go: (page: Page) => void }) {
  const t = useText();
  const [open, setOpen] = useState<OpenTable[]>([]);
  useEffect(() => {
    let current = true;
    ask<{ tables: OpenTable[] }>((socket, ack) => socket.emit('tables:mine', ack)).then(
      ({ tables }) => current && setOpen(tables),
      () => undefined, // The rest of the menu works without this list.
    );
    return () => {
      current = false;
    };
  }, []);

  return (
    <Menu intro={t.welcome(account.username)}>
      {open.map((table) => (
        <MenuItem
          key={table.id}
          icon="cards" title={t.resume}
          detail={t.resumeDetail(table.hostName === account.username ? null : table.hostName, table.id, table.players)}
          onClick={() => navigate(tablePath(table.id))}
        />
      ))}
      <MenuItem icon="bot" title={t.bots} onClick={() => go('bots')} />
      <MenuItem icon="people" title={t.friends} onClick={() => go('friends')} />
      <MenuItem icon="link" title={t.join} onClick={() => go('join')} />
    </Menu>
  );
}

function SignIn({ mode, onDone, onSwitch, onBack }: { onBack: () => void; mode: 'register' | 'login'; onDone: (account: Account) => void; onSwitch: (page: Page) => void }) {
  const t = useText();
  const fresh = mode === 'register';
  const { busy, problem, submit } = useForm(async (values) => {
    onDone(await (fresh ? register : login)(values.username ?? '', values.password ?? ''));
  });
  return (
    <form className="panel" onSubmit={submit}>
      <IconButton icon="close" label={t.back} onClick={onBack} />
      <h2>{fresh ? t.create : t.login}</h2>
      <Field label={t.username} name="username" autoComplete="username" autoFocus maxLength={fresh ? 16 : 64} {...(fresh && { hint: t.usernameHint })} />
      <Field
        label={t.password} name="password" type="password" autoComplete={fresh ? 'new-password' : 'current-password'} maxLength={128}
        {...(fresh && { hint: t.passwordHint })}
      />
      <Problem>{problem}</Problem>
      <div className="panel-actions">
        <Button look="ember" type="submit" disabled={busy}>{fresh ? t.register : t.login}</Button>
        <Button look="quiet" onClick={() => onSwitch(fresh ? 'login' : 'register')}>{fresh ? t.existing : t.create}</Button>
      </div>
    </form>
  );
}

/** Reads a form, shows that it is being sent, and keeps the error if it fails. */
function useForm(send: (values: Partial<Record<string, string>>) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, typeof value === 'string' ? value : '']));
    setBusy(true);
    setProblem(null);
    send(values)
      .catch((error: unknown) => {
        audio.play('ui-error');
        setProblem(messageOf(error));
      })
      .finally(() => setBusy(false));
  };
  return { busy, problem, submit };
}

function JoinTable({ onBack }: { onBack: () => void }) {
  const t = useText();
  const { busy, problem, submit } = useForm(({ code }) => {
    const id = readTableCode(code ?? '');
    if (!id) return Promise.reject(new ApiError(problems.invalidCode));
    navigate(tablePath(id));
    return Promise.resolve();
  });
  return (
    <form className="panel" onSubmit={submit}>
      <h2>{t.join}</h2>
      <Field label={t.code} name="code" autoComplete="off" autoFocus hint={t.codeHint} />
      <Problem>{problem}</Problem>
      <div className="panel-actions">
        <Button look="ember" type="submit" disabled={busy}>{t.sit}</Button>
        <Button look="quiet" onClick={onBack}>{t.back}</Button>
      </div>
    </form>
  );
}

function AccountPanel({ account, onAccount, onBack, onCollection }: {
  account: Account;
  onAccount: (account: Account | null) => void;
  onBack: () => void;
  onCollection: () => void;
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
      onBack();
    } catch (error) {
      setLeaving(messageOf(error));
    }
  };
  const { stats } = account;
  const share = stats.handsPlayed ? ` (${Math.round((stats.handsWon / stats.handsPlayed) * 100)}%)` : '';

  return (
    <div className="panel">
      <div className="account-head">
        <Portrait mask={account.look.mask} />
        <div>
          <h2>{account.username}</h2>
          <div className="account-gold"><Gold amount={account.gold} /><Button look="line" onClick={onCollection}>{t.collection}</Button></div>
        </div>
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
          <div className="panel-actions">
            <Button look="ember" type="submit" disabled={busy}>{t.savePassword}</Button>
            <Button look="quiet" onClick={() => setChanging(false)}>{t.cancel}</Button>
          </div>
        </form>
      ) : (
        <>
          {changed && <p className="panel-intro" role="status">{t.changed}</p>}
          <Problem>{leaving}</Problem>
          <div className="panel-actions">
            <Button look="cream" onClick={onBack}>{t.back}</Button>
            <Button look="quiet" onClick={() => setChanging(true)}>{t.changePassword}</Button>
            <Button look="quiet" onClick={() => void signOut()}>{t.logout}</Button>
          </div>
        </>
      )}
    </div>
  );
}

function Unreachable({ onRetry }: { onRetry: () => void }) {
  const t = useText();
  return (
    <div className="panel">
      <h2>{t.noConnection}</h2>
      <p className="panel-intro">{t.error(problems.unreachable)}</p>
      <div className="panel-actions"><Button look="ember" onClick={onRetry}>{t.retry}</Button></div>
    </div>
  );
}
