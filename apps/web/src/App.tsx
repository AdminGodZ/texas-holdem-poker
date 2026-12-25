import type { Account } from '@poker/protocol';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchAccount } from './lib/api.ts';
import { audio } from './lib/audio.ts';
import { closeSocket, useTableConnection } from './lib/connection.ts';
import { useNotice } from './lib/notice.ts';
import { navigate, useTableId } from './lib/route.ts';
import { sceneSound } from './lib/score.ts';
import { texts } from './i18n/index.ts';
import { useSettings } from './lib/settings.ts';
import { Saloon, Scene } from './scene/Scene.tsx';
import { useLayout } from './scene/useLayout.ts';
import { Home } from './ui/Home.tsx';
import { TableScreen } from './ui/TableScreen.tsx';
import { Tags } from './ui/Tags.tsx';

const NOTICE_MS = 8000;

export function App() {
  const settings = useSettings();
  const t = texts[settings.language];
  const layout = useLayout();
  const tableId = useTableId();
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [unreachable, setUnreachable] = useState(false);
  const [notice, showNotice] = useNotice(NOTICE_MS);

  const load = useCallback(() => {
    fetchAccount().then(
      (found) => {
        setAccount(found);
        setUnreachable(false);
      },
      () => setUnreachable(true),
    );
  }, []);
  // The account carries the results, so it is read again on the way back from a table.
  useEffect(load, [tableId, load]);

  const signedOut = useCallback(() => {
    closeSocket();
    setAccount(null);
  }, []);
  const tableClosed = useCallback((message: string) => {
    navigate('/');
    showNotice(message);
  }, [showNotice]);
  const connection = useTableConnection(account ? tableId : null, { onSignedOut: signedOut, onClosed: tableClosed });
  const { view } = connection;

  const { hand } = view ?? {};
  const storm = Boolean(hand && !hand.result && view?.seats.some((seat) => seat?.hand?.allIn && !seat.hand.folded));
  const quiet = !view || view.phase === 'lobby';
  useBackground(quiet, storm, settings.muted);

  useEffect(() => {
    document.documentElement.dataset.deck = settings.deck;
  }, [settings.deck]);

  useEffect(() => {
    document.documentElement.lang = t.lang;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.description);
  }, [t]);

  const still = settings.motion === 'calm';
  return (
    <MotionConfig reducedMotion={still ? 'always' : 'never'}>
      {view ? (
        <Scene view={view} layout={layout} still={still} sound={sceneSound} storm={storm} cinema={Boolean(hand?.runout && !hand.result)}>
          <Tags view={view} layout={layout} reactions={connection.reactions} />
        </Scene>
      ) : <Saloon still={still} />}
      <AnimatePresence>
        {view ? (
          <TableScreen key="table" view={view} layout={layout} connection={connection} />
        ) : (
          (!tableId || !account) && (
            <Home
              key="home" account={account} onAccount={setAccount} invited={tableId !== null} notice={notice}
              onRetry={unreachable ? load : null}
            />
          )
        )}
      </AnimatePresence>
      {tableId && account && !view && <p className="notice connecting" role="status">{t.connecting}</p>}
    </MotionConfig>
  );
}

/** Music on the way in, the night around you while playing, and wind when it gets serious. */
function useBackground(quiet: boolean, storm: boolean, muted: boolean): void {
  const started = useRef(false);
  const wasMuted = useRef(false);
  useEffect(() => {
    // Nothing is downloaded or decoded for people who keep the sound off.
    if (muted) {
      wasMuted.current = true;
      return;
    }
    const start = () => {
      const first = !started.current;
      started.current = true;
      void audio.unlock().then(() => {
        if (first && window.location.pathname === '/') audio.play('title', 0, 1, 2);
      });
    };
    // Browsers wait for a first click before they allow sound. Turning the sound on already was one.
    if (wasMuted.current) start();
    window.addEventListener('pointerdown', start);
    window.addEventListener('keydown', start);
    return () => {
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
    };
  }, [muted]);
  useEffect(() => audio.bed('music-dusk', quiet, quiet ? 6 : 4), [quiet]);
  useEffect(() => audio.bed('night-ambience', !storm, 3), [storm]);
  useEffect(() => audio.bed('wind-storm', storm, storm ? 2.5 : 5), [storm]);
}
