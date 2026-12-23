import { memo } from 'react';
import { CARD_RATIO, type Layout } from './layout.ts';

/** The playing surface and the rail share the same ellipse as the seat layout. */
export const TableTop = memo(function TableTop({ layout, lobby }: { layout: Layout; lobby: boolean }) {
  const { width, height, unit, board } = layout;
  const { x, y, rx, ry, rail } = layout.table;
  const ring = (grow: number, down = 0) => ({ cx: x, cy: y + down, rx: rx + grow, ry: ry + grow });
  return (
    <svg className="table-top" width={width} height={height} aria-hidden>
      <defs>
        <radialGradient id="felt" cx=".5" cy=".42" r=".6">
          <stop stopColor="#1c7a5c" />
          <stop offset=".34" stopColor="#115c47" />
          <stop offset=".68" stopColor="#063c31" />
          <stop offset=".88" stopColor="#032822" />
          <stop offset="1" stopColor="#011714" />
        </radialGradient>
        <linearGradient id="leather" x2="0.1" y2="1">
          <stop stopColor="#693322" />
          <stop offset=".05" stopColor="#371811" />
          <stop offset=".34" stopColor="#28110f" />
          <stop offset=".78" stopColor="#120b0c" />
          <stop offset=".93" stopColor="#371b14" />
          <stop offset="1" stopColor="#20100e" />
        </linearGradient>
        <linearGradient id="wood" x2=".08" y2="1">
          <stop stopColor="#ca8144" />
          <stop offset=".1" stopColor="#7c351d" />
          <stop offset=".4" stopColor="#3a150e" />
          <stop offset=".75" stopColor="#562619" />
          <stop offset="1" stopColor="#aa5328" />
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
      </defs>
      <ellipse {...ring(rail * 3, rail * 1.2)} fill="url(#ground-shadow)" />
      <ellipse {...ring(rail, rail * .42)} fill="#0d0706" />
      <ellipse {...ring(rail)} fill="url(#leather)" stroke="url(#brass)" strokeOpacity=".5" strokeWidth={1.4 * unit} />
      <ellipse {...ring(rail * .4)} fill="url(#wood)" stroke="#100b0a" strokeWidth={4 * unit} />
      <ellipse {...ring(rail * .1)} fill="#150805" />
      <ellipse {...ring(0)} fill="url(#felt)" stroke="url(#brass)" strokeOpacity=".7" strokeWidth={1.8 * unit} />
      <ellipse {...ring(rail)} fill="url(#texture)" opacity=".3" style={{ mixBlendMode: 'soft-light' }} />
      <ellipse cx={x} cy={y} rx={rx * .725} ry={ry * .66} fill="none" stroke="#ffe09f" strokeWidth={1.4 * unit} opacity={lobby ? 0 : .13} />
      {!lobby && board.map((pos) => (
        <rect
          key={pos.x} x={pos.x - pos.width / 2} y={pos.y - (pos.width * CARD_RATIO) / 2} width={pos.width} height={pos.width * CARD_RATIO} rx={pos.width * .09}
          fill="#00271e" fillOpacity=".22" stroke="#ffeeab" strokeOpacity=".13" strokeWidth={1.4 * unit}
        />
      ))}
    </svg>
  );
});
