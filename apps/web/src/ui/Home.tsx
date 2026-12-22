import type { Account, OpenTable } from '@poker/protocol';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, type SubmitEvent, useEffect, useState } from 'react';
import { ApiError, changePassword, login, logout, register } from '../lib/api.ts';
import { audio } from '../lib/audio.ts';
import { ask, closeSocket } from '../lib/connection.ts';
import { navigate, readTableCode, tablePath } from '../lib/route.ts';
import { chips } from '../lib/story.ts';
import { updateSettings, useSettings } from '../lib/settings.ts';
import { Portrait } from '../scene/Portrait.tsx';
import { Wordmark } from './Wordmark.tsx';
import { Button, Field, Icon, IconButton, messageOf, Problem } from './bits.tsx';
import { RankingsDialog } from './Rankings.tsx';
import { SettingsDialog } from './Settings.tsx';
import { TableSetup } from './TableSetup.tsx';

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
  const { muted } = useSettings();
  const [page, setPage] = useState<Page>('menu');
  const [window, setWindow] = useState<'settings' | 'rankings' | null>(null);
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
        <Menu intro={invited ? 'You are invited to a table. Sign in or create an account to join.' : 'Play with friends, bots, or both.'}>
          <MenuItem title="Create an account" icon="addUser" onClick={() => go('register')} />
          <MenuItem title="Sign in" icon="login" onClick={() => go('login')} />
        </Menu>
      );
    }
  } else if (page === 'bots' || page === 'friends') content = <TableSetup key={page} friends={page === 'friends'} onBack={back} />;
  else if (page === 'join') content = <JoinTable onBack={back} />;
  else if (page === 'account') content = <AccountPanel account={account} onAccount={onAccount} onBack={back} />;
  else content = <MainMenu account={account} go={go} />;

  return (
    <motion.main className="home" exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
      {account && page === 'menu' && (
        <button type="button" aria-label={`Your account, ${account.username}`} className="profile" onClick={() => go('account')}>
          <Portrait seat={0} />{account.username}<Icon name="back" />
        </button>
      )}
      <div className="home-corner">
        <IconButton icon={muted ? 'muted' : 'sound'} label={muted ? 'Turn sound on' : 'Turn sound off'} onClick={() => updateSettings({ muted: !muted })} />
        <IconButton icon="cards" label="Which hand wins" onClick={() => setWindow('rankings')} />
        <IconButton icon="settings" label="Settings" onClick={() => setWindow('settings')} />
      </div>
      <div className="home-column" data-page={page}>
        <Wordmark />
        {notice && <p className="home-notice" role="status">{notice}</p>}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={account ? page : `${String(account)}-${page}`}
            initial={{ opacity: 0, x: -18 }}
            animate={{ opacity: 1, x: 0, transition: { duration: 0.4, ease: [0.2, 0.7, 0.2, 1] } }}
            exit={{ opacity: 0, x: -14, transition: { duration: 0.14 } }}
          >
            {content}
          </motion.div>
        </AnimatePresence>
      </div>
      {page === 'menu' && <div className="play-money"><span aria-hidden>♠</span> Play money only <span aria-hidden>♠</span></div>}
      {window === 'settings' && <SettingsDialog onClose={() => setWindow(null)} />}
      {window === 'rankings' && <RankingsDialog onClose={() => setWindow(null)} />}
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
  icon: Parameters<typeof Icon>[0]['name'];
  onClick: () => void;
}) {
  return (
    <li>
      <button type="button" onClick={onClick}>
        <Icon name={icon} />
        <span><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
      </button>
    </li>
  );
}

function MainMenu({ account, go }: { account: Account; go: (page: Page) => void }) {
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
    <Menu intro={`Good to see you, ${account.username}.`}>
      {open.map((table) => (
        <MenuItem
          key={table.id}
          icon="cards" title="Back to your table"
          detail={`${table.hostName === account.username ? 'Your' : `${table.hostName}'s`} table ${table.id}, ${table.players} ${table.players === 1 ? 'player' : 'players'}`}
          onClick={() => navigate(tablePath(table.id))}
        />
      ))}
      <MenuItem icon="bot" title="Play with bots" onClick={() => go('bots')} />
      <MenuItem icon="people" title="Play with friends" onClick={() => go('friends')} />
      <MenuItem icon="link" title="Join a table" onClick={() => go('join')} />
    </Menu>
  );
}

function SignIn({ mode, onDone, onSwitch, onBack }: { onBack: () => void; mode: 'register' | 'login'; onDone: (account: Account) => void; onSwitch: (page: Page) => void }) {
  const fresh = mode === 'register';
  const { busy, problem, submit } = useForm(async (values) => {
    onDone(await (fresh ? register : login)(values.username ?? '', values.password ?? ''));
  });
  return (
    <form className="panel" onSubmit={submit}>
      <IconButton icon="close" label="Back" onClick={onBack} />
      <h2>{fresh ? 'Create an account' : 'Sign in'}</h2>
      <Field label="Username" name="username" autoComplete="username" autoFocus maxLength={fresh ? 16 : 64} {...(fresh && { hint: '3–16 letters, numbers, hyphens or underscores.' })} />
      <Field
        label="Password" name="password" type="password" autoComplete={fresh ? 'new-password' : 'current-password'} maxLength={128}
        {...(fresh && { hint: 'Use at least 8 characters. Save your password, as there’s no email reset.' })}
      />
      <Problem>{problem}</Problem>
      <div className="panel-actions">
        <Button look="ember" type="submit" disabled={busy}>{fresh ? 'Create account' : 'Sign in'}</Button>
        <Button look="quiet" onClick={() => onSwitch(fresh ? 'login' : 'register')}>{fresh ? 'I have an account' : 'Create an account'}</Button>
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
  const { busy, problem, submit } = useForm(({ code }) => {
    const id = readTableCode(code ?? '');
    if (!id) return Promise.reject(new ApiError('That is not a table code. It has six letters and numbers.'));
    navigate(tablePath(id));
    return Promise.resolve();
  });
  return (
    <form className="panel" onSubmit={submit}>
      <h2>Join a table</h2>
      <Field label="Table code or link" name="code" autoComplete="off" autoFocus hint="Whoever opened the table can see it at the top of their screen." />
      <Problem>{problem}</Problem>
      <div className="panel-actions">
        <Button look="ember" type="submit" disabled={busy}>Take a seat</Button>
        <Button look="quiet" onClick={onBack}>Back</Button>
      </div>
    </form>
  );
}

function AccountPanel({ account, onAccount, onBack }: { account: Account; onAccount: (account: Account | null) => void; onBack: () => void }) {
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
      <h2>{account.username}</h2>
      <dl className="stats">
        <div><dt>Hands played</dt><dd>{chips(stats.handsPlayed)}</dd></div>
        <div><dt>Hands won</dt><dd>{chips(stats.handsWon)}{share}</dd></div>
        <div><dt>Biggest pot won</dt><dd>{chips(stats.biggestPot)}</dd></div>
        <div><dt>Chips won or lost</dt><dd>{stats.netChips > 0 ? '+' : ''}{chips(stats.netChips)}</dd></div>
      </dl>
      {changing ? (
        <form onSubmit={submit}>
          <Field label="Current password" name="current" type="password" autoComplete="current-password" autoFocus />
          <Field label="New password" name="next" type="password" autoComplete="new-password" hint="At least 8 characters." />
          <Problem>{problem}</Problem>
          <div className="panel-actions">
            <Button look="ember" type="submit" disabled={busy}>Save password</Button>
            <Button look="quiet" onClick={() => setChanging(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <>
          {changed && <p className="panel-intro" role="status">Your password is changed. Other devices are signed out.</p>}
          <Problem>{leaving}</Problem>
          <div className="panel-actions">
            <Button look="cream" onClick={onBack}>Back</Button>
            <Button look="quiet" onClick={() => setChanging(true)}>Change password</Button>
            <Button look="quiet" onClick={() => void signOut()}>Sign out</Button>
          </div>
        </>
      )}
    </div>
  );
}

function Unreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="panel">
      <h2>No connection</h2>
      <p className="panel-intro">The game server cannot be reached. Check your connection and try again.</p>
      <div className="panel-actions"><Button look="ember" onClick={onRetry}>Try again</Button></div>
    </div>
  );
}
