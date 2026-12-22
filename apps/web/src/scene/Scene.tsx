import type { TableView } from '@poker/protocol';
import { type CSSProperties, memo, type ReactNode, useCallback, useEffect, useMemo, useRef } from 'react';
import { CardDefs } from './Card.tsx';
import { CardsLayer } from './CardsLayer.tsx';
import { ChipTable } from './chips.ts';
import { Figure, FigureDefs } from './Figure.tsx';
import { Fireflies } from './Fireflies.tsx';
import { Landscape, StringLights } from './Landscape.tsx';
import { type Layout, relativeSeat } from './layout.ts';
import { nightProgress, skyVariables } from './sky.ts';
import { SkyCanvas } from './SkyCanvas.tsx';
import { TableTop } from './TableTop.tsx';

export type Shot = 'home' | 'table';
export type SceneSound = (kind: 'deal' | 'flip' | 'fold' | 'bet' | 'raise' | 'allIn' | 'collect' | 'win' | 'thunder', delay: number) => void;

interface Props {
  view: TableView;
  layout: Layout;
  shot: Shot;
  /** Someone is all in: the storm comes up and the picture moves in. */
  storm: boolean;
  /** The last cards are coming with everyone all in: black bars close in from above and below. */
  cinema: boolean;
  /** Stops drifting, swaying, flashing and camera moves. */
  still: boolean;
  sound: SceneSound;
  /** Draws name tags and buttons on top of the table, in the same coordinates. */
  children?: ReactNode;
}

/** The whole picture: sky, plains, table, players, cards and chips, stacked in layers with depth. */
export const Scene = memo(function Scene({ view, layout, shot, storm, cinema, still, sound, children }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const { hand, you } = view;

  const sky = useMemo(() => skyVariables(nightProgress(hand?.number ?? 0)), [hand?.number]);
  const winners = useMemo(() => new Set(hand?.result?.payouts.map((p) => p.seat)), [hand?.result]);

  // The layers shift a little with the mouse, which gives the flat picture depth.
  useEffect(() => {
    if (still) return;
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      root.current?.style.setProperty('--px', String(0.5 - event.clientX / window.innerWidth));
      root.current?.style.setProperty('--py', String(0.5 - event.clientY / window.innerHeight));
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [still]);

  const strike = useCallback(() => {
    flash.current?.animate([{ opacity: 0.5 }, { opacity: 0.08, offset: 0.12 }, { opacity: 0.36, offset: 0.2 }, { opacity: 0 }], { duration: 760, easing: 'ease-out' });
    sound('thunder', 0.5 + Math.random() * 1.2);
  }, [sound]);

  const places = view.seats.flatMap((seat) => {
    const at = seat ? relativeSeat(seat.seat, you.seat) : -1;
    const place = layout.places[at];
    if (!seat || !place || (at === 0 && you.seat !== null)) return [];
    return [{ seat, place, behind: Math.abs(place.figure.x - layout.table.x) < layout.table.rx * 0.8 && place.figure.y < layout.table.y }];
  });
  const figures = (behind: boolean) =>
    places
      .filter((entry) => entry.behind === behind)
      .map(({ seat, place }) => (
        <div
          key={`${seat.seat}-${seat.name}`}
          className="figure-place"
          style={{ left: place.figure.x, top: place.figure.y, width: layout.figure.width, height: layout.figure.height }}
        >
          <Figure seat={seat} acting={hand?.toAct === seat.seat} winner={winners.has(seat.seat)} />
        </div>
      ));

  const winner = view.seats.find((s) => s && winners.has(s.seat));
  const winnerPlace = winner ? layout.places[relativeSeat(winner.seat, you.seat)] : undefined;
  const goal = winner && winnerPlace ? (winner.seat === you.seat ? winnerPlace.cards : { x: winnerPlace.figure.x, y: winnerPlace.figure.y - layout.figure.height * 0.6 }) : null;
  const button = hand ? layout.places[relativeSeat(hand.button, you.seat)]?.button : undefined;

  return (
    <div ref={root} className="scene" data-shot={shot} data-storm={storm || undefined} data-still={still || undefined} style={sky as CSSProperties}>
      <CardDefs />
      <FigureDefs />
      <div className="sky" />
      <SkyCanvas stars={Number(sky['--sky-stars'])} storm={storm} still={still} onThunder={strike} />
      <div className="outdoors"><Landscape /></div>
      <StringLights />
      <div className="table-group"><div className="lamp" style={{ left: layout.table.x, top: layout.table.y }} /></div>
      {/* The bars close behind the table, so the players and cards stand out in front of them. */}
      <div className="letterbox" data-on={cinema || undefined} />
      <div className="table-group">
        <div className="table-zoom">
          {figures(true)}
          <TableTop layout={layout} />
          {figures(false)}
          <Chips view={view} layout={layout} still={still} sound={sound} />
          {button && (
            <div className="dealer-button" style={{ transform: `translate(${button.x}px, ${button.y}px) translate(-50%, -50%)`, fontSize: layout.portrait ? 9 * layout.unit : 12.5 * layout.unit }}>
              Dealer
            </div>
          )}
          <CardsLayer view={view} layout={layout} still={still} sound={sound} />
          {children}
        </div>
      </div>
      {!still && <Fireflies goal={goal} storm={storm} horizon={shot === 'home' ? 0.6 : 0.3} />}
      <div ref={flash} className="flash" />
      <div className="vignette" />
      <div className="grain" />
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
