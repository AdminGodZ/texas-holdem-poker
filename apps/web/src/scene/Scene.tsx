import type { TableView } from '@poker/protocol';
import { memo, type ReactNode, useCallback, useEffect, useRef } from 'react';
import { useText } from '../i18n/index.ts';
import { CardDefs } from './Card.tsx';
import { CardsLayer } from './CardsLayer.tsx';
import { ChipTable } from './chips.ts';
import { Fireflies } from './Fireflies.tsx';
import { type Layout, relativeSeat } from './layout.ts';
import { SkyCanvas } from './SkyCanvas.tsx';
import { TableTop } from './TableTop.tsx';

export type SceneSound = (kind: 'deal' | 'flip' | 'fold' | 'bet' | 'raise' | 'allIn' | 'collect' | 'win' | 'thunder', delay: number) => void;

interface Props {
  view: TableView;
  layout: Layout;
  /** Someone is all in: the storm comes up and the picture moves in. */
  storm: boolean;
  /** The last cards are coming with everyone all in: black bars close in from above and below. */
  cinema: boolean;
  /** Stops particles, flashes and camera moves. */
  still: boolean;
  sound: SceneSound;
  /** Draws name tags and buttons on top of the table, in the same coordinates. */
  children?: ReactNode;
}

/** The title screen has no running table, hidden players or dealing animations. */
export function Saloon({ still }: { still: boolean }) {
  return (
    <div className="scene saloon" data-still={still || undefined} aria-hidden>
      <div className="key-art" />
      {!still && <Fireflies goal={null} horizon={0} />}
    </div>
  );
}

export const Scene = memo(function Scene({ view, layout, storm, cinema, still, sound, children }: Props) {
  const t = useText();
  const flash = useRef<HTMLDivElement>(null);
  const { hand, you } = view;

  const strike = useCallback(() => {
    flash.current?.animate([{ opacity: 0.5 }, { opacity: 0.08, offset: 0.12 }, { opacity: 0.36, offset: 0.2 }, { opacity: 0 }], { duration: 760, easing: 'ease-out' });
    sound('thunder', 0.5 + Math.random() * 1.2);
  }, [sound]);

  const winner = hand?.result?.payouts[0];
  const winnerPlace = winner && layout.places[relativeSeat(winner.seat, you.seat)];
  const goal = winnerPlace ? (winner.seat === you.seat ? winnerPlace.cards : winnerPlace.tag) : null;
  const button = hand ? layout.places[relativeSeat(hand.button, you.seat)]?.button : undefined;

  return (
    <div className="scene" data-storm={storm || undefined} data-turn={you.legal !== null || undefined} data-still={still || undefined}>
      <CardDefs />
      <div className="room" />
      {!still && <SkyCanvas storm={storm} onThunder={strike} />}
      <div ref={flash} className="flash" />
      <div className="letterbox" data-on={cinema || undefined} />
      <div className="table-zoom">
        <TableTop layout={layout} lobby={view.phase === 'lobby'} />
        <Chips view={view} layout={layout} still={still} sound={sound} />
        {button && (
          <div className="dealer-button" title={t.dealer} style={{ left: button.x, top: button.y, fontSize: 15 * layout.unit }}>
            D
          </div>
        )}
        <CardsLayer view={view} layout={layout} still={still} sound={sound} />
        {children}
      </div>
      {!still && goal && <Fireflies goal={goal} horizon={0.3} />}
    </div>
  );
});

function Chips({ view, layout, still, sound }: { view: TableView; layout: Layout; still: boolean; sound: SceneSound }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const table = useRef<ChipTable | null>(null);
  const lastTable = useRef<string | null>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const chips = new ChipTable(canvas.current);
    table.current = chips;
    lastTable.current = null;
    return () => chips.destroy();
  }, []);

  useEffect(() => {
    // Joining a hand that is already going shows it as it is.
    const instant = still || lastTable.current !== view.id;
    lastTable.current = view.id;
    table.current?.sync(view, layout, sound, instant);
  }, [view, layout, still, sound]);

  return <canvas ref={canvas} className="chips" style={{ width: layout.width, height: layout.height }} aria-hidden />;
}
