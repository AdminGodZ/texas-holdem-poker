import { memo } from 'react';
import { CARD_RATIO, type Layout } from './layout.ts';
import { SUIT_PATHS } from './suits.ts';

/** The playing surface and the rail share the same ellipse as the seat layout. */
export const TableTop = memo(function TableTop({ layout, lobby }: { layout: Layout; lobby: boolean }) {
  const { width, height, unit, board } = layout;
  const { x, y, rx, ry, rail } = layout.table;
  const ring = (grow: number, down = 0) => ({ cx: x, cy: y + down, rx: rx + grow, ry: ry + grow });
  // Gold thread, sewn into the cloth.
  const thread = { fill: 'none', stroke: '#e9b765', strokeWidth: 1.3 * unit, strokeLinecap: 'round' } as const;
  return (
    <svg className="table-top" width={width} height={height} aria-hidden>
      <defs>
        <radialGradient id="felt" cx=".5" cy=".44" r=".58">
          <stop stopColor="#135441" />
          <stop offset=".4" stopColor="#0c4335" />
          <stop offset=".74" stopColor="#062b24" />
          <stop offset="1" stopColor="#021512" />
        </radialGradient>
        <linearGradient id="leather" x2="0.1" y2="1">
          <stop stopColor="#5a2d20" />
          <stop offset=".05" stopColor="#301610" />
          <stop offset=".34" stopColor="#22100d" />
          <stop offset=".78" stopColor="#100a0a" />
          <stop offset=".93" stopColor="#2f1811" />
          <stop offset="1" stopColor="#1c0f0d" />
        </linearGradient>
        <linearGradient id="wood" x2=".08" y2="1">
          <stop stopColor="#b9733b" />
          <stop offset=".1" stopColor="#6d2f1a" />
          <stop offset=".4" stopColor="#34130d" />
          <stop offset=".75" stopColor="#4d2216" />
          <stop offset="1" stopColor="#954824" />
        </linearGradient>
        <linearGradient id="brass" x2="1" y2=".3">
          <stop stopColor="#6c3b13" />
          <stop offset=".11" stopColor="#ffda85" />
          <stop offset=".27" stopColor="#955727" />
          <stop offset=".49" stopColor="#ffdc8e" />
          <stop offset=".7" stopColor="#995725" />
          <stop offset=".9" stopColor="#ffdd8b" />
          <stop offset="1" stopColor="#995725" />
        </linearGradient>
        <filter id="nap">
          <feTurbulence type="fractalNoise" baseFrequency=".66" numOctaves="3" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <pattern id="texture" width="156" height="156" patternUnits="userSpaceOnUse">
          <rect width="156" height="156" filter="url(#nap)" />
        </pattern>
        <radialGradient id="ground-shadow">
          <stop offset=".76" stopColor="#000" stopOpacity=".94" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        {/* The rail stands higher than the cloth and throws a shadow on it. */}
        <radialGradient id="rail-shadow">
          <stop offset=".86" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".5" />
        </radialGradient>
      </defs>
      <ellipse {...ring(rail * 3, rail * 1.2)} fill="url(#ground-shadow)" />
      <ellipse {...ring(rail, rail * .42)} fill="#0d0706" />
      <ellipse {...ring(rail)} fill="url(#leather)" stroke="url(#brass)" strokeOpacity=".5" strokeWidth={1.4 * unit} />
      <ellipse {...ring(rail * .4)} fill="url(#wood)" stroke="#100b0a" strokeWidth={4 * unit} />
      <ellipse {...ring(rail * .1)} fill="#150805" />
      <ellipse {...ring(0)} fill="url(#felt)" stroke="url(#brass)" strokeOpacity=".7" strokeWidth={1.8 * unit} />
      <ellipse {...ring(rail)} fill="url(#texture)" opacity=".34" style={{ mixBlendMode: 'soft-light' }} />
      <ellipse {...ring(0)} fill="url(#rail-shadow)" />
      <ellipse cx={x} cy={y} rx={rx * .735} ry={ry * .67} {...thread} strokeDasharray={`${5 * unit} ${4 * unit}`} opacity={lobby ? 0 : .3} />
      {!lobby && board.map((pos) => (
        <g key={pos.x} opacity=".34">
          <rect
            x={pos.x - pos.width / 2 + 2 * unit} y={pos.y - (pos.width * CARD_RATIO) / 2 + 2 * unit}
            width={pos.width - 4 * unit} height={pos.width * CARD_RATIO - 4 * unit} rx={pos.width * .08}
            {...thread} strokeDasharray={`${5 * unit} ${4 * unit}`}
          />
          <path d={SUIT_PATHS.spades} fill="#e9b765" opacity=".5" transform={`translate(${pos.x - pos.width * .13} ${pos.y - pos.width * .13}) scale(${pos.width * .0026})`} />
        </g>
      ))}
    </svg>
  );
});
