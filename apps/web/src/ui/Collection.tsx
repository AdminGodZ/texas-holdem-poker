import type { Account } from '@poker/protocol';
import { type Back, type Cloth, COLLECTION, type Feat, FEATS, has, HUNDRED, type Kind, KINDS, type Mask, prizeOf, wayTo } from '@poker/protocol/collection';
import { type ReactNode, useRef, useState } from 'react';
import { featText, itemName } from '../i18n/collection.ts';
import { useText } from '../i18n/index.ts';
import { pick } from '../lib/api.ts';
import { audio } from '../lib/audio.ts';
import { CardBack, CardDefs } from '../scene/Card.tsx';
import { Portrait } from '../scene/Portrait.tsx';
import { dressed } from '../scene/wardrobe.ts';
import { Button, Dialog, Gold, Icon, messageOf, Problem } from './bits.tsx';

type Tab = Kind | 'feats';
const TABS: readonly Tab[] = [...KINDS, 'feats'];

interface Props {
  account: Account;
  onAccount: (account: Account) => void;
  onClose: () => void;
}

/** Everything that changes how you look at a table, what it costs, and what you have done to earn it. */
export function CollectionDialog({ account, onAccount, onClose }: Props) {
  const t = useText();
  const [tab, setTab] = useState<Tab>('mask');
  return (
    <Dialog wide="gallery" title={t.collection} aside={<Gold amount={account.gold} />} onClose={onClose}>
      {/* On the home screen there is no table yet that brings the printed backs along. */}
      {!document.documentElement.dataset.venue && <CardDefs venue="saloon" />}
      <div className="tabs" role="tablist" aria-label={t.collection}>
        {TABS.map((name) => (
          <button
            key={name} type="button" role="tab" aria-selected={name === tab}
            onClick={() => {
              audio.play('ui-tap');
              setTab(name);
            }}
          >
            {t.tabs[name]}
          </button>
        ))}
      </div>
      {tab === 'feats' ? <Feats account={account} /> : <Gallery key={tab} kind={tab} account={account} onAccount={onAccount} />}
    </Dialog>
  );
}

/** One thing out of the collection, as large as the space it gets. */
function Piece({ kind, item, large = false }: { kind: Kind; item: string; large?: boolean }): ReactNode {
  if (kind === 'mask') return <Portrait mask={item as Mask} large={large} />;
  if (kind === 'back') return <span className="piece-card"><CardBack back={item as Back} /></span>;
  const { cloth, thread } = dressed('saloon', item as Cloth);
  return (
    <span className="piece-table">
      <span style={{ background: `radial-gradient(closest-side, ${cloth[0]}, ${cloth[1]} 45%, ${cloth[2]} 80%, ${cloth[3]})` }}><img src={thread} alt="" /></span>
    </span>
  );
}

function Gallery({ kind, account, onAccount }: Omit<Props, 'onClose'> & { kind: Kind }) {
  const t = useText();
  const [shown, setShown] = useState<string>(account.look[kind]);
  // What was just put on shows at once. If the server says no, it goes back.
  const [trying, setTrying] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef(0);
  const worn = trying ?? account.look[kind];
  const way = wayTo(kind, shown);
  const mine = has(account, kind, shown);
  const missing = typeof way === 'number' ? way - account.gold : 0;

  const wear = async (item: string) => {
    const turn = ++latest.current;
    setTrying(item);
    setProblem(null);
    try {
      const next = await pick('wear', kind, item);
      if (turn === latest.current) onAccount(next);
    } catch (error) {
      if (turn === latest.current) setProblem(messageOf(error));
    } finally {
      if (turn === latest.current) setTrying(null);
    }
  };
  const buy = async () => {
    setBusy(true);
    setProblem(null);
    try {
      onAccount(await pick('buy', kind, shown));
      audio.play('chips-win');
    } catch (error) {
      audio.play('ui-error');
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  const choose = (item: string) => {
    audio.play('ui-tap');
    setShown(item);
    setProblem(null);
    if (item !== worn && has(account, kind, item)) void wear(item);
  };

  return (
    <div className="gallery" data-kind={kind} role="tabpanel" aria-label={t.tabs[kind]}>
      <section className="showpiece" aria-live="polite">
        <div key={shown} className="showpiece-picture"><Piece kind={kind} item={shown} large /></div>
        <div className="showpiece-text">
          <h3>{itemName(kind, shown, t.lang)}</h3>
          <p>{typeof way === 'string' && way !== 'free' && !mine ? featText(way, t.lang).how : t.itemHint[kind]}</p>
          {mine ? (
            shown === worn
              ? <span className="in-use"><Icon name="check" />{t.inUse}</span>
              : <Button look="ember" onClick={() => void wear(shown)}>{t.use}</Button>
          ) : typeof way === 'number' ? (
            <>
              <Button look="ember" disabled={busy || missing > 0} onClick={() => void buy()}>{t.buy(t.goldAmount(way))}</Button>
              {missing > 0 && <small>{t.tooPoor(t.goldAmount(missing))}</small>}
            </>
          ) : (
            <span className="in-use" data-locked><Icon name="lock" />{t.comesWith(featText(way as Feat, t.lang).name)}</span>
          )}
          <Problem>{problem}</Problem>
        </div>
      </section>
      <ul className="pieces">
        {Object.entries(COLLECTION[kind]).map(([item, price]) => {
          const owned = has(account, kind, item);
          const name = itemName(kind, item, t.lang);
          return (
            <li key={item}>
              <button
                type="button" title={name} aria-pressed={item === shown} onClick={() => choose(item)}
                aria-label={[name, item === worn ? t.inUse : owned ? null : typeof price === 'number' ? t.goldAmount(price) : t.locked].filter(Boolean).join(', ')}
              >
                <Piece kind={kind} item={item} />
                {item === worn ? <Icon name="check" /> : !owned && (
                  <span className="price" aria-hidden>{typeof price === 'number' ? <><i className="coin" />{t.chips(price)}</> : <Icon name="lock" />}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Feats({ account }: { account: Account }) {
  const t = useText();
  const wins = Math.min(account.stats.handsWon, HUNDRED);
  return (
    <div role="tabpanel" aria-label={t.tabs.feats}>
      <p className="dialog-intro">{t.collectionHint}</p>
      <ul className="feats">
        {(Object.keys(FEATS) as Feat[]).map((feat) => {
          const { name, how } = featText(feat, t.lang);
          const done = account.feats.includes(feat);
          return (
            <li key={feat} data-done={done || undefined}>
              <Trophy feat={feat} />
              <span>
                <strong>{name}</strong>
                <small>{how}{feat === 'hundred' && !done && ` ${t.progress(wins, HUNDRED)}`}</small>
              </span>
              {done ? <span className="feat-done" role="img" aria-label={t.done}><Icon name="check" /></span> : <Gold plus amount={FEATS[feat]} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** What a feat adds to the collection, or else a coin. */
export function Trophy({ feat }: { feat: Feat }) {
  const t = useText();
  const prize = prizeOf(feat);
  return (
    <span className="trophy" title={prize ? itemName(prize.kind, prize.item, t.lang) : undefined}>
      {prize ? <Piece kind={prize.kind} item={prize.item} /> : <i className="coin" />}
    </span>
  );
}
