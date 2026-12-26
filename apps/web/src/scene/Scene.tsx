import type { Suit } from '@poker/engine';
import type { TableView, Venue } from '@poker/protocol';
import { PACE } from '@poker/protocol/pace';
import { type CSSProperties, memo, type ReactNode, type RefObject, useCallback, useEffect, useRef } from 'react';
import { useText } from '../i18n/index.ts';
import { championOf, isBetweenGames } from '../lib/story.ts';
import { Backdrop } from './Backdrop.tsx';
import { Blast } from './blast.ts';
import { CardDefs } from './Card.tsx';
import { type CardSound, CardsLayer } from './CardsLayer.tsx';
import { type ChipSound, ChipTable } from './chips.ts';
import { perform } from './drama.ts';
import { fireflies, type Honour, HONOURS } from './honours.ts';
import { type Layout, type Point, relativeSeat } from './layout.ts';
import { Painting } from './Painting.tsx';
import { type Drama, useLater } from './rhythm.ts';
import { TableTop } from './TableTop.tsx';
import { GATHER_SECONDS, useVenue } from './useVenue.ts';
import { LOOKS } from './venues.ts';

export type SceneSound = (kind: Parameters<CardSound>[0] | Parameters<ChipSound>[0] | 'thunder' | 'gatherLight' | 'arrive', delay: number, from?: number) => void;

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
      {!still && <Painting className="honour" painter={fireflies} state={NOBODY} sharp={1.5} />}
    </div>
  );
}

const NOBODY: Honour = { goal: null };

/** Remounted for every place, because each celebrates in its own way. */
const Celebration = ({ venue, goal }: { venue: Venue; goal: Point }) => <Painting className="honour" painter={HONOURS[venue]} state={{ goal }} sharp={1.5} />;

export function Scene({ view, layout, storm, cinema, still, sound, children }: Props) {
  const t = useText();
  const root = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const chips = useRef<ChipTable>(null);
  const blast = useRef<Blast>(null);
  const ground = useRef<HTMLCanvasElement>(null);
  const air = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ground.current || !air.current) return;
    const effects = new Blast(ground.current, air.current);
    blast.current = effects;
    return () => {
      effects.destroy();
      blast.current = null;
    };
  }, []);
  const { hand, you } = view;
  const changeSound = useCallback(() => {
    sound('gatherLight', 0);
    sound('arrive', GATHER_SECONDS);
  }, [sound]);
  const { layers, worn, gathering, covered } = useVenue(view.venue, still, changeSound);
  useEffect(() => {
    blast.current?.dress(LOOKS[worn].light);
  }, [worn]);

  const strike = useCallback(() => {
    flash.current?.animate([{ opacity: 0.5 }, { opacity: 0.08, offset: 0.12 }, { opacity: 0.36, offset: 0.2 }, { opacity: 0 }], { duration: 760, easing: 'ease-out' });
    sound('thunder', 0.5 + Math.random() * 1.2);
  }, [sound]);

  const showDrama = useCallback((drama: Drama, suit: Suit, runout: boolean) => {
    if (root.current) perform(drama, suit, { scene: root.current, chips: chips.current, blast: blast.current }, layout, runout);
  }, [layout]);

  // Neither the light nor the fireflies give away who won before the winner is called.
  const first = hand?.result?.payouts[0]?.seat;
  const winner = useLater(first, first === undefined ? 0 : hand?.result?.shown.length ? PACE.callWinner - 0.4 : 0.2);
  const honoured = winner ?? championOf(view)?.seat;
  const winnerPlace = honoured === undefined ? null : layout.places[relativeSeat(honoured, you.seat)];
  const goal = winnerPlace ? (honoured === you.seat ? winnerPlace.cards : winnerPlace.tag) : null;
  const button = hand ? layout.places[relativeSeat(hand.button, you.seat)]?.button : undefined;

  const size = { width: layout.width, height: layout.height };
  return (
    <div
      ref={root} className="scene" data-storm={storm || undefined} data-turn={you.legal !== null || undefined} data-still={still || undefined}
      style={{ '--new': LOOKS[view.venue].light.dust, '--table-x': `${layout.table.x}px`, '--table-y': `${layout.table.y}px`, '--table-rx': `${layout.table.rx}px` } as CSSProperties}
    >
      <CardDefs venue={worn} />
      {layers.map(({ id, venue, waiting }) => (
        <Backdrop
          key={id} venue={venue} storm={storm} still={still} onThunder={strike}
          stage={waiting ? 'waiting' : id > 0 && !still ? 'entering' : 'there'} leaving={gathering || id < layers.at(-1)!.id} onCovered={() => covered(id)}
        />
      ))}
      <div ref={flash} className="flash" />
      <div className="letterbox" data-on={cinema || undefined} />
      <div className="table-zoom">
        {layers.map(({ id, venue, waiting }) => (
          <div key={id} className="table-dress" data-stage={waiting ? 'waiting' : id > 0 && !still ? 'entering' : 'there'}>
            <TableTop venue={venue} cloth={view.cloth} layout={layout} empty={isBetweenGames(view)} still={still} />
          </div>
        ))}
        {gathering && <div className="gathering" />}
        {layers.length > 1 && !gathering && <div key={layers.at(-1)!.id} className="arrival" />}
        <Lamp seat={honoured ?? hand?.toAct ?? null} mySeat={you.seat} layout={layout} />
        <canvas ref={ground} className="blast" width={0} style={size} aria-hidden />
        <Chips tableRef={chips} view={view} layout={layout} still={still} sound={sound} />
        {button && (
          <div className="dealer-button" title={t.dealer} style={{ left: button.x, top: button.y, fontSize: 15 * layout.unit }}>
            D
          </div>
        )}
        <CardsLayer view={view} layout={layout} still={still} sound={sound} onDrama={showDrama} />
        {children}
        <canvas ref={air} className="blast blast-air" width={0} style={size} aria-hidden />
      </div>
      <div className="impact-flash" />
      {!still && goal && <Celebration key={worn} venue={worn} goal={goal} />}
    </div>
  );
}

/** A lamp above the table that always shines on whoever matters right now. */
const Lamp = memo(function Lamp({ seat, mySeat, layout }: { seat: number | null; mySeat: number | null; layout: Layout }) {
  const { table, board, unit } = layout;
  const place = seat === null ? null : layout.places[relativeSeat(seat, mySeat)];
  // Leans towards the middle, so the light stays on the cloth.
  const at = place ? { x: place.cards.x + (table.x - place.cards.x) * 0.12, y: place.cards.y + (table.y - place.cards.y) * 0.12 } : board[2]!;
  const size = { width: 760 * unit, height: 480 * unit };
  return (
    <div className="lamp" style={{ clipPath: `ellipse(${table.rx}px ${table.ry}px at ${table.x}px ${table.y}px)` }} aria-hidden>
      <div data-wide={place ? undefined : true} style={{ ...size, transform: `translate(${at.x - size.width / 2}px, ${at.y - size.height / 2}px)` }} />
    </div>
  );
});

interface ChipsProps extends Pick<Props, 'view' | 'layout' | 'still' | 'sound'> {
  tableRef: RefObject<ChipTable | null>;
}

const Chips = memo(function Chips({ tableRef, view, layout, still, sound }: ChipsProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const lastTable = useRef<string | null>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const chips = new ChipTable(canvas.current);
    tableRef.current = chips;
    lastTable.current = null;
    return () => {
      chips.destroy();
      tableRef.current = null;
    };
  }, [tableRef]);

  useEffect(() => {
    // Joining a hand that is already going shows it as it is.
    const instant = still || lastTable.current !== view.id;
    lastTable.current = view.id;
    tableRef.current?.sync(view, layout, sound, instant);
  }, [tableRef, view, layout, still, sound]);

  return <canvas ref={canvas} className="chips" style={{ width: layout.width, height: layout.height }} aria-hidden />;
});
