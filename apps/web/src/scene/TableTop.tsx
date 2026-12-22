import { memo } from 'react';
import { CARD_RATIO, type Layout } from './layout.ts';
import { SUIT_PATHS } from './suits.ts';

const inlays = Array.from({ length: 32 }, (_, i) => Math.PI * (i + .5) / 16);

/** The playing surface and the rail share the same ellipse as the seat layout. */
export const TableTop = memo(function TableTop({ layout, lobby }: { layout: Layout; lobby: boolean }) {
  const { width, height, unit, board } = layout;
  const { x, y, rx, ry, rail } = layout.table;
  const ring = (grow: number, down = 0) => ({ cx: x, cy: y + down, rx: rx + grow, ry: ry + grow });
  return (
    <svg className="table-top" width={width} height={height} aria-hidden>
      <defs>
        <radialGradient id="felt" cx=".5" cy=".42" r=".6">
          <stop stopColor="#228967" />
          <stop offset=".44" stopColor="#11684e" />
          <stop offset=".76" stopColor="#064638" />
          <stop offset=".89" stopColor="#022e28" />
          <stop offset="1" stopColor="#001917" />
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
      <ellipse {...ring(rail, rail * .56)} fill="#130905" stroke="#080808" strokeWidth={4 * unit} />
      <ellipse {...ring(rail, rail * .38)} fill="#402115" stroke="url(#brass)" strokeWidth={1.6 * unit} />
      <ellipse {...ring(rail, rail * .29)} fill="#190e0d" />
      <ellipse {...ring(rail)} fill="url(#leather)" stroke="url(#brass)" strokeWidth={2.2 * unit} />
      <ellipse {...ring(rail * .84)} stroke="#f4c285" strokeOpacity=".43" strokeDasharray={4 * unit} fill="none" />
      <ellipse {...ring(rail * .52)} fill="url(#wood)" stroke="#100b0a" strokeWidth={5 * unit} />
      <ellipse {...ring(rail * .5)} fill="none" stroke="url(#brass)" strokeWidth={1.4 * unit} />
      <ellipse {...ring(rail * .11)} fill="#1b0a06" />
      <ellipse {...ring(0)} fill="url(#felt)" stroke="url(#brass)" strokeWidth={3 * unit} />
      <ellipse {...ring(rail)} fill="url(#texture)" opacity=".36" style={{ mixBlendMode: 'soft-light' }} />
      {inlays.map((angle) => {
        const dx = Math.cos(angle) * (rx + rail * .31);
        const dy = Math.sin(angle) * (ry + rail * .31);
        const turn = Math.atan2(ry * Math.cos(angle), -rx * Math.sin(angle)) * 180 / Math.PI;
        return <path key={angle} d="M-8 0 0-3 8 0 0 3Z" fill="#ffe4a3" transform={`translate(${x + dx} ${y + dy}) rotate(${turn}) scale(${unit})`} />;
      })}
      <g fill="none" stroke="#ffe09f" opacity={lobby ? 0 : .35}>
        <ellipse cx={x} cy={y} rx={rx * .725} ry={ry * .66} strokeWidth={1.6 * unit} />
        <ellipse cx={x} cy={y} rx={rx * .725 + 5 * unit} ry={ry * .66 + 4 * unit} strokeDasharray={3 * unit} />
      </g>
      {!lobby && board.map((pos) => (
        <g key={pos.x} transform={`translate(${pos.x} ${pos.y}) scale(${pos.width / 100})`}>
          <rect x="-50" y={-50 * CARD_RATIO} width="100" height={100 * CARD_RATIO} rx="9" fill="#00271e" fillOpacity=".16" stroke="#ffeeab" strokeOpacity=".27" strokeWidth="1.6" />
          <path d={SUIT_PATHS.spades} transform="translate(-17 -17) scale(.34)" fill="#ffeda5" opacity=".13" />
        </g>
      ))}
    </svg>
  );
});
