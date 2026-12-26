import { type Card, suitOf } from '@poker/engine';
import type { Venue } from '@poker/protocol';
import type { Back } from '@poker/protocol/collection';
import { memo } from 'react';
import { cardText } from '../i18n/cards.ts';
import { useText } from '../i18n/index.ts';
import { EMBLEMS } from './emblems.ts';
import { SUIT_PATHS } from './suits.ts';
import { LOOKS } from './venues.ts';
import { backPicture } from './wardrobe.ts';

/** Beams from the middle of a card to its frame. */
const RAYS = Array.from({ length: 32 }, (_, i) => {
  const [across, down] = [Math.cos((i / 32) * Math.PI * 2), Math.sin((i / 32) * Math.PI * 2)];
  const reach = Math.min(41 / Math.max(Math.abs(across), 1e-6), 61 / Math.max(Math.abs(down), 1e-6));
  return `M50 70L${(50 + across * reach).toFixed(1)} ${(70 + down * reach).toFixed(1)}`;
}).join('');

/** The printed side. Big corner index and one big suit, so it reads at any size. */
export const CardFace = memo(function CardFace({ card }: { card: Card }) {
  const suit = suitOf(card);
  const { label, name } = cardText(card, useText().lang);
  return (
    <svg className={`card-face suit-${suit}`} viewBox="0 0 100 140" role="img" aria-label={name}>
      <text x={label === '10' ? 30 : 27} y="49" textAnchor="middle" className="card-rank" textLength={label === '10' ? 46 : undefined} lengthAdjust="spacingAndGlyphs">
        {label}
      </text>
      <path d={SUIT_PATHS[suit]} transform="translate(13.5 56) scale(.27)" />
      <path d={SUIT_PATHS[suit]} transform="translate(37 75) scale(.57)" />
    </svg>
  );
});

/** The printed back of the place, see `CardDefs`, or a painted one that somebody brought along. */
export const CardBack = memo(function CardBack({ back = 'scene' }: { back?: Back }) {
  return back !== 'scene' ? <img className="card-painted" src={backPicture(back)} alt="" draggable={false} /> : (
    <svg className="card-back" viewBox="0 0 100 140" aria-hidden>
      <use href="#card-back" />
    </svg>
  );
});

const PATTERNS = {
  lozenges: { width: 16, height: 20, lines: 'M0 10L8 0L16 10L8 20Z' },
  scales: { width: 16, height: 16, lines: 'M0 8a8 8 0 0 0 16 0M-8 0a8 8 0 0 0 16 0a8 8 0 0 0 16 0M-8 16a8 8 0 0 0 16 0a8 8 0 0 0 16 0' },
  stars: { width: 18, height: 24, lines: 'M9 3v6M6 6h6M0 15v6M-3 18h6M18 15v6M15 18h6' },
} as const;

/** Every place has its own deck. All of its backs on the table are copies of this one, so they change together. */
export function CardDefs({ venue }: { venue: Venue }) {
  const { from, to, through, line, medallion, pattern } = LOOKS[venue].back;
  const tile = pattern === 'rays' ? null : PATTERNS[pattern];
  const round = venue !== 'saloon';
  return (
    <svg className="defs" aria-hidden>
      <defs>
        <linearGradient id="back-ink" x2=".3" y2="1">
          <stop stopColor={from} />
          {through && <stop offset=".5" stopColor={through} />}
          <stop offset="1" stopColor={to} />
        </linearGradient>
        {tile && (
          <pattern id="back-pattern" width={tile.width} height={tile.height} patternUnits="userSpaceOnUse">
            <path d={tile.lines} fill="none" stroke={line} strokeOpacity=".42" strokeWidth="1.4" />
          </pattern>
        )}
        <g id="card-back">
          <rect x="4" y="4" width="92" height="132" rx="6" fill="url(#back-ink)" />
          {!tile && <path d={RAYS} stroke={line} strokeOpacity=".5" strokeWidth="1.5" />}
          <rect x="9" y="9" width="82" height="122" rx="4" stroke={line} strokeWidth="2" fill={tile ? 'url(#back-pattern)' : 'none'} />
          {round ? (
            <>
              <circle cx="50" cy="70" r="31" fill={medallion} stroke={line} strokeWidth="2" />
              <circle cx="50" cy="70" r="26.5" fill="none" stroke={line} strokeOpacity=".55" strokeWidth="1" />
              <path d={EMBLEMS[venue]} fill={line} transform="translate(28.5 48.5) scale(.43)" />
              {[[17, 17], [83, 17], [17, 123], [83, 123]].map(([x, y]) => <circle key={`${x} ${y}`} cx={x} cy={y} r="3.4" fill={line} />)}
            </>
          ) : (
            <>
              <path d="M50 18Q60 42 87 70Q60 98 50 122Q40 98 13 70Q40 42 50 18Z" fill={medallion} stroke="#f9c068" strokeWidth="2" />
              <path d={EMBLEMS[venue]} fill="#ffcd70" transform="translate(21 40) scale(.58)" />
              <path d="M50 56L53 66L63 69L53 72L50 82L47 72L37 69L47 66Z" fill="#920f1c" />
            </>
          )}
        </g>
      </defs>
    </svg>
  );
}

/** A small flat card for lists and tags. */
export function MiniCard({ card }: { card: Card }) {
  const suit = suitOf(card);
  const { label, name } = cardText(card, useText().lang);
  return (
    <span className={`mini-card suit-${suit}`} role="img" aria-label={name}>
      <b>{label}</b>
      <svg viewBox="0 0 100 100" aria-hidden><path d={SUIT_PATHS[suit]} /></svg>
    </span>
  );
}
