import { type Card, cardName, rankLabel, suitOf } from '@poker/engine';
import { memo } from 'react';
import { SUIT_PATHS } from './suits.ts';

const STAR = Array.from({ length: 10 }, (_, i) => {
  const radius = i % 2 ? 10.5 : 26;
  const angle = -Math.PI / 2 + (i * Math.PI) / 5;
  return `${(50 + Math.cos(angle) * radius).toFixed(2)},${(70 + Math.sin(angle) * radius).toFixed(2)}`;
}).join(' ');

const RAYS = Array.from({ length: 20 }, (_, i) => {
  const angle = (i / 20) * Math.PI * 2;
  const at = (offset: number) => `${(50 + Math.cos(angle + offset) * 120).toFixed(1)},${(70 + Math.sin(angle + offset) * 120).toFixed(1)}`;
  return `50,70 ${at(-0.07)} ${at(0.07)}`;
});

/** The printed side. Big corner index and one big suit, so it reads at any size. */
export const CardFace = memo(function CardFace({ card }: { card: Card }) {
  const suit = suitOf(card);
  const label = rankLabel(card);
  return (
    <svg className={`card-face suit-${suit}`} viewBox="0 0 100 140" role="img" aria-label={cardName(card)}>
      <text x={label === '10' ? 30 : 27} y="49" textAnchor="middle" className="card-rank" textLength={label === '10' ? 46 : undefined} lengthAdjust="spacingAndGlyphs">
        {label}
      </text>
      <path d={SUIT_PATHS[suit]} transform="translate(13.5 56) scale(.27)" />
      <path d={SUIT_PATHS[suit]} transform="translate(37 75) scale(.57)" />
    </svg>
  );
});

/** The back: a lone star with the sun coming up behind it. */
export const CardBack = memo(function CardBack() {
  return (
    <svg className="card-back" viewBox="0 0 100 140" aria-hidden>
      <g clipPath="url(#card-back-clip)">
        <rect width="100" height="140" fill="url(#card-back-sky)" />
        {RAYS.map((points) => <polygon key={points} points={points} fill="#ffe8c8" opacity=".14" />)}
      </g>
      <rect x="9.5" y="9.5" width="81" height="121" rx="3.5" fill="none" stroke="#fdf0dc" strokeOpacity=".7" strokeWidth="1.2" />
      <polygon points={STAR} fill="#fdf0dc" />
    </svg>
  );
});

/** Shared colours for all card backs. Rendered once per page. */
export function CardDefs() {
  return (
    <svg className="defs" aria-hidden>
      <defs>
        <linearGradient id="card-back-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2b1f63" />
          <stop offset=".55" stopColor="#93376f" />
          <stop offset="1" stopColor="#ff8f4f" />
        </linearGradient>
        <clipPath id="card-back-clip"><rect x="5.5" y="5.5" width="89" height="129" rx="5.5" /></clipPath>
      </defs>
    </svg>
  );
}

/** A small flat card for lists and tags. */
export function MiniCard({ card }: { card: Card }) {
  const suit = suitOf(card);
  return (
    <span className={`mini-card suit-${suit}`} role="img" aria-label={cardName(card)}>
      <b>{rankLabel(card)}</b>
      <svg viewBox="0 0 100 100" aria-hidden><path d={SUIT_PATHS[suit]} /></svg>
    </span>
  );
}
