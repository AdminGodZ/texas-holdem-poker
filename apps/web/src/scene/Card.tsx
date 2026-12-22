import { type Card, suitOf } from '@poker/engine';
import { memo } from 'react';
import { cardText } from '../i18n/cards.ts';
import { useText } from '../i18n/index.ts';
import { SUIT_PATHS } from './suits.ts';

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

/** The same gilt spade and crimson linen as the deck in the saloon illustration. */
export const CardBack = memo(function CardBack() {
  return (
    <svg className="card-back" viewBox="0 0 100 140" aria-hidden>
      <rect x="4" y="4" width="92" height="132" rx="6" fill="url(#crimson)" />
      <rect x="9" y="9" width="82" height="122" rx="4" stroke="#ffd175" strokeWidth="2" fill="url(#brocade)" />
      <path d="M50 18Q60 42 87 70Q60 98 50 122Q40 98 13 70Q40 42 50 18Z" fill="#7a0b17" stroke="#f9c068" strokeWidth="2" />
      <path d={SUIT_PATHS.spades} fill="#ffcd70" transform="translate(21 40) scale(.58)" />
      <path d="M50 56L53 66L63 69L53 72L50 82L47 72L37 69L47 66Z" fill="#920f1c" />
    </svg>
  );
});

export function CardDefs() {
  return (
    <svg className="defs" aria-hidden>
      <defs>
        <linearGradient id="crimson" x2=".3" y2="1">
          <stop stopColor="#c72728" />
          <stop offset="1" stopColor="#570713" />
        </linearGradient>
        <pattern id="brocade" width="16" height="20" patternUnits="userSpaceOnUse">
          <path d="M0 10L8 0L16 10L8 20Z" fill="none" stroke="#ffd183" strokeOpacity=".42" strokeWidth="1.4" />
        </pattern>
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
