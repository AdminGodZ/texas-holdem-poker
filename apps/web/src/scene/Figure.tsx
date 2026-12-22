import type { SeatView } from '@poker/protocol';
import { memo } from 'react';

/** Scarf and hatband colours, so every player can be told apart. */
export const PLAYER_COLORS = ['#ffb45e', '#5fc9b8', '#ff6f6a', '#c79bff', '#ffe08a', '#7fb4ff', '#ff9ccf', '#a6d86e'] as const;

const SHAPES = {
  body: 'M12 232C12 188 32 170 70 159c14-4 17-11 17-24h26c0 13 3 20 17 24 38 11 58 29 58 73z',
  head: 'M72 86c0 34 12 57 28 57s28-23 28-57c0-15-56-15-56 0z',
  hair: 'M68 88C54 128 58 168 72 190c10-6 16-22 16-40l-6-52zM132 88c14 40 10 80-4 102-10-6-16-22-16-40l6-52z',
  braids: 'M66 100c-8 18-6 34-2 46-6 12-4 26 2 36 8-8 12-22 8-34 4-14 4-30 0-48zM134 100c8 18 6 34 2 46 6 12 4 26-2 36-8-8-12-22-8-34-4-14-4-30 0-48z',
} as const;

interface Hat {
  brim: string;
  crown: string;
  band: string;
  extra?: 'hair' | 'braids';
}

const HATS: Hat[] = [
  {
    brim: 'M16 73c14-7 34 12 84 16 50-4 70-23 84-16-6 27-42 36-84 36S22 100 16 73z',
    crown: 'M61 93c-5-36 0-63 19-65 10-1 14 8 20 8s10-9 20-8c19 2 24 29 19 65-20 6-58 6-78 0z',
    band: 'M60 77c20 8 60 8 80 0l-1 14c-20 6-58 6-78 0z',
  },
  {
    brim: 'M20 91c0-9 40-11 80-11s80 2 80 11c0 10-40 15-80 15s-80-5-80-15z',
    crown: 'M64 92c-3-26-1-45 4-50 16-6 48-6 64 0 5 5 7 24 4 50z',
    band: 'M63 75c20 6 54 6 74 0l-1 14c-20 6-52 6-72 0z',
  },
  {
    brim: 'M6 64c20-4 42 23 94 27 52-4 74-31 94-27-4 34-46 49-94 49S10 98 6 64z',
    crown: 'M59 96C50 50 56 13 78 9c12-2 16 9 22 9s10-11 22-9c22 4 28 41 19 87-20 6-62 6-82 0z',
    band: 'M57 80c22 8 64 8 86 0l-2 14c-20 6-62 6-82 0z',
  },
  {
    brim: 'M32 87c8-8 28 4 68 4s60-12 68-4c-2 15-36 20-68 20s-66-5-68-20z',
    crown: 'M61 93c-2-40 14-58 39-58s41 18 39 58c-20 6-58 6-78 0z',
    band: 'M61 78c20 7 58 7 78 0v13c-20 6-58 6-78 0z',
  },
  {
    brim: 'M0 98c18-22 60-26 100-26s82 4 100 26c-20 10-60 9-100 9S20 108 0 98z',
    crown: 'M65 90c0-31 12-46 35-46s35 15 35 46z',
    band: 'M65 76c20 6 50 6 70 0v13c-20 5-50 5-70 0z',
    extra: 'hair',
  },
  {
    brim: 'M18 80c14-8 34 6 82 9 48-3 68-17 82-9-6 22-42 30-82 30S24 102 18 80z',
    crown: 'M62 93c-4-34 6-55 24-55 8 0 10 5 14 5s6-5 14-5c18 0 28 21 24 55-20 6-56 6-76 0z',
    band: 'M61 78c20 7 58 7 78 0l-1 14c-20 6-56 6-76 0z',
    extra: 'braids',
  },
];

const SCARF = 'M64 153c14 13 58 13 72 0 5 14-3 26-17 32l-19 25-19-25c-14-6-22-18-17-32z';
const SCARF_FOLD = 'M81 185l19 25 19-25c-10 4-28 4-38 0z';

/** Clip shapes for the light along the edges. Rendered once per page. */
export function FigureDefs() {
  const all: [string, string][] = [
    ...Object.entries(SHAPES),
    ...HATS.flatMap((hat, i): [string, string][] => [[`brim-${i}`, hat.brim], [`crown-${i}`, hat.crown]]),
  ];
  return (
    <svg className="defs" aria-hidden>
      <defs>
        {all.map(([name, d]) => <clipPath key={name} id={`figure-${name}`}><path d={d} /></clipPath>)}
      </defs>
    </svg>
  );
}

/** A dark shape with a thin line of sky light along its upper left edge, like a printed poster. */
function Lit({ name, d, tone = 'body' }: { name: string; d: string; tone?: 'body' | 'hat' }) {
  return (
    <g clipPath={`url(#figure-${name})`}>
      <path d={d} className="figure-rim" />
      <path d={d} className={`figure-${tone}`} transform="translate(3.4 4.2)" />
    </g>
  );
}

/** The same name always gets the same hat. */
const hatFor = (name: string): number => Array.from(name).reduce((sum, letter) => (sum * 31 + (letter.codePointAt(0) ?? 0)) >>> 0, 11) % HATS.length;

export interface FigureProps {
  seat: SeatView;
  acting: boolean;
  winner: boolean;
}

/** A player as a silhouette in a hat. The face stays in the shadow of the brim, and bots have glowing eyes. */
export const Figure = memo(function Figure({ seat, acting, winner }: FigureProps) {
  const at = hatFor(seat.name);
  const hat = HATS[at]!;
  const color = PLAYER_COLORS[seat.seat % PLAYER_COLORS.length] as string;
  const out = seat.hand?.folded === true || seat.away || !seat.connected;
  return (
    <svg
      className="figure"
      viewBox="0 0 200 232"
      data-state={winner ? 'winner' : acting ? 'acting' : out ? 'out' : 'idle'}
      style={{ '--accent': color, color, animationDelay: `${-seat.seat * 0.9}s` } as React.CSSProperties}
      aria-hidden
    >
      <g className="figure-breath">
        {hat.extra && <Lit name={hat.extra} d={SHAPES[hat.extra]} tone="hat" />}
        <Lit name="body" d={SHAPES.body} />
        <Lit name="head" d={SHAPES.head} />
        <path d={SCARF} fill="var(--accent)" />
        <path d={SCARF_FOLD} fill="var(--sky-ink)" opacity=".28" />
        {seat.kind === 'bot' && (
          <g className="figure-eyes">
            {[87.5, 112.5].map((x) => (
              <g key={x}>
                <circle cx={x} cy="118" r="10" opacity=".2" />
                <circle cx={x} cy="118" r="6.4" opacity=".45" />
                <ellipse cx={x} cy="118" rx="3.6" ry="4.2" className="figure-pupil" />
              </g>
            ))}
          </g>
        )}
        <g className="figure-hat">
          <Lit name={`brim-${at}`} d={hat.brim} tone="hat" />
          <Lit name={`crown-${at}`} d={hat.crown} tone="hat" />
          <path d={hat.band} fill="var(--accent)" />
        </g>
      </g>
    </svg>
  );
});
