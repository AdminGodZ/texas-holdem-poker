import type { Account, OpenTable } from '@poker/protocol';
import { COLLECTION, has, itemsOf, type Mask } from '@poker/protocol/collection';
import { problems } from '@poker/protocol/messages';
import { AnimatePresence, motion } from 'motion/react';
import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';
import { itemName } from '../i18n/collection.ts';
import { useText } from '../i18n/index.ts';
import { ApiError, login, pick, register } from '../lib/api.ts';
import { audio } from '../lib/audio.ts';
import { ask } from '../lib/connection.ts';
import { navigate, readTableCode, tablePath } from '../lib/route.ts';
import { updateSettings, useSettings } from '../lib/settings.ts';
import { useDye } from '../scene/colours.ts';
import { SUIT_PATHS } from '../scene/suits.ts';
import { figurePicture, maskPicture } from '../scene/wardrobe.ts';
import { AccountDialog } from './AccountDialog.tsx';
import { Button, Field, Gold, IconButton, Problem } from './bits.tsx';
import { CollectionDialog } from './Collection.tsx';
import { RankingsDialog } from './Rankings.tsx';
import { LanguageSwitch, SettingsDialog } from './Settings.tsx';
import { Part, Stage, Word } from './Stage.tsx';
import { TableSetup } from './TableSetup.tsx';
import { useForm } from './useForm.ts';
import { useWear } from './useWear.ts';

type Page = 'menu' | 'register' | 'login' | 'look' | 'bots' | 'friends';
type View = Exclude<Page, 'menu'> | 'guest' | 'home' | 'offline' | 'away';

const MASKS = itemsOf('mask');
const FREE = MASKS.filter((mask) => COLLECTION.mask[mask] === 'free');
const DEFAULT_FACE: Mask = 'wolf';
/** Seconds before the words, and then what belongs to them, come in. */
const waits = (opening: boolean) => (opening ? { word: 0.3, part: 0.6 } : { word: 0, part: 0.1 });

interface Props {
  /** Undefined while the session is still being checked. */
  account: Account | null | undefined;
  onAccount: (account: Account | null) => void;
  /** Set when someone followed an invite link. */
  invited: boolean;
  /** On the way to a table: only the figure stays until the table is there. */
  connecting: boolean;
  notice: string | null;
  onRetry: (() => void) | null;
}

/** Which part of the page someone sees. */
function viewOf({ account, connecting, onRetry }: Props, page: Page): View {
  if (connecting) return 'away';
  if (account === undefined) return onRetry ? 'offline' : 'away';
  if (account) return page === 'look' || page === 'bots' || page === 'friends' ? page : 'home';
  return page === 'register' || page === 'login' ? page : 'guest';
}

/** Your poker face stands in front of the words. Signed in, the words are the two ways to play. */
export function Home(props: Props) {
  const { account, onAccount, invited, connecting, notice, onRetry } = props;
  const t = useText();
  const { muted, motion: movement, face = DEFAULT_FACE } = useSettings();
  const still = movement === 'calm';
  const [page, setPage] = useState<Page>('menu');
  const [dialog, setDialog] = useState<'settings' | 'rankings' | 'collection' | 'account' | null>(null);
  // Everything comes in one after the other when the page opens, and at once from then on.
  const [opening, setOpening] = useState(true);
  const { worn, wear, problem } = useWear('mask', account, onAccount);
  const mask = worn ?? (account === undefined || FREE.includes(face) ? face : DEFAULT_FACE);
  useEffect(() => {
    if (account) updateSettings({ face: account.look.mask });
  }, [account]);
  // Whoever comes back from a table starts at the beginning.
  if (connecting && page !== 'menu') setPage('menu');

  const show = (next: Page) => {
    setOpening(false);
    setPage(next);
  };
  const go = (next: Page) => {
    audio.play('ui-open');
    show(next);
  };
  const back = () => show('menu');
  const choose = (next: Mask) => {
    audio.play('ui-tap');
    if (account) void wear(next);
    else updateSettings({ face: next });
  };
  const signedIn = (next: Account) => {
    show('menu');
    onAccount(next);
  };

  const view = viewOf(props, page);
  // On a phone the page scrolls. Every part of it starts at the top, or at the field to fill in.
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    if (view !== 'register' && view !== 'login') main.current?.scrollTo(0, 0);
  }, [view]);
  const act = view === 'away' ? null : view === 'home' || view === 'bots' || view === 'friends' ? 'play' : 'face';
  useDye(mask);
  const wait = waits(opening);

  const left = {
    guest: () => (
      <>
        <p className="lead">{invited ? t.invited : t.intro}</p>
        <div className="actions">
          <Button look="ember" onClick={() => go('register')}>{t.create}</Button>
          <Button look="line" onClick={() => go('login')}>{t.login}</Button>
        </div>
        <p className="fine">{t.noEmail}</p>
      </>
    ),
    register: () => <SignIn fresh face={mask} onDone={signedIn} onSwitch={() => go('login')} onBack={back} />,
    login: () => <SignIn onDone={signedIn} onSwitch={() => go('register')} onBack={back} />,
    look: () => (
      <>
        <p className="lead">{t.itemHint.mask}</p>
        <div className="actions"><Button look="ember" onClick={back}>{t.keepFace}</Button></div>
        <p className="fine"><button type="button" className="link" onClick={() => setDialog('collection')}>{t.moreLooks}</button></p>
      </>
    ),
    offline: () => (
      <>
        <h2>{t.noConnection}</h2>
        <p className="lead">{t.error(problems.unreachable)}</p>
        <div className="actions"><Button look="ember" onClick={onRetry ?? undefined}>{t.retry}</Button></div>
      </>
    ),
    home: () => (
      <>
        <p className="lead">{t.botsLead}</p>
        <div className="actions"><Button look="ember" onClick={() => go('bots')}>{t.pickBots}</Button></div>
      </>
    ),
    bots: () => <TableSetup onBack={back} />,
    friends: () => null,
    away: () => null,
  }[view]();

  const right = act === 'face' ? view !== 'offline' && (
    <>
      <p className="face-name">{itemName('mask', mask, t.lang)}</p>
      <p className="fine">{view === 'look' ? t.yourFace : t.moreFaces(FREE.length, MASKS.length - FREE.length)}</p>
      <Problem>{problem}</Problem>
    </>
  ) : view === 'friends' ? <TableSetup friends onBack={back} /> : view === 'home' && (
    <>
      <p className="lead">{t.friendsHint}</p>
      <div className="actions"><Button look="line" onClick={() => go('friends')}>{t.openTable}</Button></div>
      <JoinTable />
    </>
  );

  return (
    <motion.main
      ref={main} className="home" data-still={still || undefined} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
    >
      <Stage mask={mask} view={view} act={act} still={still}>
        <header className="masthead">
          <h1><span className="mark"><svg viewBox="0 0 100 100" aria-hidden><path d={SUIT_PATHS.spades} /></svg>Texas Hold’em<span className="sr-only"> Poker</span></span></h1>
          <div className="tools">
            {account && (
              <>
                <button type="button" aria-label={`${t.account}, ${account.username}`} className="profile" onClick={() => setDialog('account')}>
                  <img src={maskPicture(mask)} alt="" /><span>{account.username}</span>
                </button>
                <button type="button" aria-label={`${t.collection}, ${t.goldAmount(account.gold)}`} className="profile purse" onClick={() => setDialog('collection')}>
                  <Gold amount={account.gold} /><span>{t.collection}</span>
                </button>
              </>
            )}
            <LanguageSwitch compact />
            <IconButton icon={muted ? 'muted' : 'sound'} label={muted ? t.soundOn : t.soundOff} onClick={() => updateSettings({ muted: !muted })} />
            <IconButton icon="settings" label={t.settings} onClick={() => setDialog('settings')} />
          </div>
        </header>

        {/* The words leave behind the figure before the next ones come out. */}
        <AnimatePresence mode="wait">
          {act && (
            <div key={act} className="act" data-act={act} data-view={view}>
              <section className="side left">
                {act === 'face' ? <Word from="left" wait={wait.word}>Poker</Word>
                  : <Word from="left" wait={wait.word} label={t.bots} onClick={view === 'bots' ? undefined : () => go('bots')}>{t.words.bots}</Word>}
                {left && <Part key={view} wait={wait.part}>{left}</Part>}
              </section>
              <section className="side right">
                {act === 'face' ? <Word from="right" wait={wait.word}>face</Word>
                  : <Word from="right" wait={wait.word} label={t.friends} onClick={view === 'friends' ? undefined : () => go('friends')}>{t.words.friends}</Word>}
                {right && <Part key={act === 'face' ? act : view} wait={wait.part}>{right}</Part>}
              </section>
              {act === 'face' && view !== 'offline' && (
                <Hand masks={view === 'look' && account ? MASKS.filter((one) => has(account, 'mask', one)) : FREE} value={mask} opening={opening} onChange={choose} />
              )}
              {view === 'home' && account && <Below name={account.username} wait={wait.part} onLook={() => go('look')} />}
            </div>
          )}
        </AnimatePresence>

        <footer className="foot">
          <span>{t.playMoney}</span>
          <button type="button" className="link" onClick={() => setDialog('rankings')}>{t.rankings}</button>
        </footer>
        {connecting ? <p key="connecting" className="toast" data-late role="status">{t.connecting}</p> : notice && <p className="toast" role="status">{t.error(notice)}</p>}
      </Stage>

      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}
      {dialog === 'collection' && account && <CollectionDialog account={account} onAccount={onAccount} onClose={() => setDialog(null)} />}
      {dialog === 'rankings' && <RankingsDialog onClose={() => setDialog(null)} />}
      {dialog === 'account' && account && (
        <AccountDialog
          account={account} onAccount={onAccount} onClose={() => setDialog(null)} onCollection={() => setDialog('collection')}
          onLook={() => {
            setDialog(null);
            go('look');
          }}
        />
      )}
    </motion.main>
  );
}

/** The faces you can take, held like a hand of cards. */
function Hand({ masks, value, opening, onChange }: { masks: readonly Mask[]; value: Mask; opening: boolean; onChange: (mask: Mask) => void }) {
  const t = useText();
  const name = useId();
  const middle = (masks.length - 1) / 2;
  return (
    <Part wait={waits(opening).part} className="hand">
      <div role="radiogroup" aria-label={t.changeFace} data-dealt={opening || undefined} style={{ '--middle': middle, '--count': masks.length } as CSSProperties}>
        {masks.map((mask, i) => (
          <label
            key={mask} style={{ '--i': i, '--off': Math.abs(i - middle) } as CSSProperties} title={itemName('mask', mask, t.lang)}
            // The figure is a big picture. This gives it a head start.
            onPointerEnter={() => { new Image().src = figurePicture(mask); }}
          >
            <input type="radio" name={name} aria-label={itemName('mask', mask, t.lang)} checked={mask === value} onChange={() => onChange(mask)} />
            <span><img src={maskPicture(mask)} alt="" /></span>
          </label>
        ))}
      </div>
    </Part>
  );
}

/** What is in front of the figure once you are signed in: the tables you can go back to, or else your face to change. */
function Below({ name, wait, onLook }: { name: string; wait: number; onLook: () => void }) {
  const t = useText();
  const [tables, setTables] = useState<OpenTable[] | null>(null);
  useEffect(() => {
    let current = true;
    ask<{ tables: OpenTable[] }>((socket, ack) => socket.emit('tables:mine', ack)).then(
      (answer) => current && setTables(answer.tables),
      () => current && setTables([]), // Everything else works without this list.
    );
    return () => {
      current = false;
    };
  }, []);

  if (!tables) return null;
  if (!tables.length) return <Part wait={wait} className="below"><Button look="line" onClick={onLook}>{t.changeFace}</Button></Part>;
  return (
    <Part wait={wait} className="below running">
      <ul>
        {tables.map((table) => (
          <li key={table.id}>
            <p><strong>{t.stillOpen(table.hostName === name ? null : table.hostName)}</strong>{t.tableDetail(table.id, table.players)}</p>
            <Button look="stay" onClick={() => navigate(tablePath(table.id))}>{t.resume}</Button>
          </li>
        ))}
      </ul>
    </Part>
  );
}

/** Creates an account that comes with the face you picked, or opens the one you have. */
function SignIn({ fresh = false, face, onDone, onSwitch, onBack }: {
  fresh?: boolean;
  face?: Mask;
  onDone: (account: Account) => void;
  onSwitch: () => void;
  onBack: () => void;
}) {
  const t = useText();
  const { busy, problem, submit } = useForm(async ({ username = '', password = '' }) => {
    if (!fresh) onDone(await login(username, password));
    else {
      const account = await register(username, password);
      // The account is there either way. Without an answer it keeps the face it was given.
      onDone(face && face !== account.look.mask ? await pick('wear', 'mask', face).catch(() => account) : account);
    }
  });
  return (
    <form onSubmit={submit}>
      <header>
        <IconButton icon="back" label={t.back} onClick={onBack} />
        <h2>{fresh ? t.create : t.login}</h2>
      </header>
      <Field label={t.username} name="username" autoComplete="username" autoFocus maxLength={fresh ? 16 : 64} {...(fresh && { hint: t.usernameHint })} />
      <Field
        label={t.password} name="password" type="password" autoComplete={fresh ? 'new-password' : 'current-password'} maxLength={128}
        {...(fresh && { hint: t.passwordHint })}
      />
      <Problem>{problem}</Problem>
      <div className="actions">
        <Button look="ember" type="submit" disabled={busy}>{fresh ? t.register : t.login}</Button>
        <Button look="quiet" onClick={onSwitch}>{fresh ? t.existing : t.create}</Button>
      </div>
    </form>
  );
}

function JoinTable() {
  const t = useText();
  const id = useId();
  const { busy, problem, submit } = useForm(({ code }) => {
    const table = readTableCode(code ?? '');
    if (!table) return Promise.reject(new ApiError(problems.invalidCode));
    navigate(tablePath(table));
    return Promise.resolve();
  });
  return (
    <form className="join" aria-label={t.join} onSubmit={submit}>
      <label htmlFor={id}>{t.code}</label>
      <div>
        <input id={id} name="code" required autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <Button look="line" type="submit" disabled={busy}>{t.sit}</Button>
      </div>
      <Problem>{problem}</Problem>
    </form>
  );
}
