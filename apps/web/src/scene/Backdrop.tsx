import type { Venue } from '@poker/protocol';
import { memo } from 'react';
import { Painting } from './Painting.tsx';
import { LOOKS } from './venues.ts';
import { WEATHER } from './weather.ts';

interface Props {
  venue: Venue;
  storm: boolean;
  /** No weather and nothing that moves. */
  still: boolean;
  onThunder: () => void;
  /** A new place is set up unseen, and then it spreads from the table over whatever was there before. */
  stage: 'waiting' | 'entering' | 'there';
  /** Something else is about to cover it. */
  leaving: boolean;
  /** Called once it covers the whole window. */
  onCovered: () => void;
}

/** The place around the table. Only the saloon has its view painted in, the others have real windows. */
export const Backdrop = memo(function Backdrop({ venue, storm, still, onThunder, stage, leaving, onCovered }: Props) {
  const { room, outside } = LOOKS[venue];
  // Even a calm picture of the north needs its lights. Everything else is only worth showing while it moves.
  const weather = (!still || venue === 'lodge') && (
    <Painting className="weather" painter={WEATHER[venue]} state={{ storm: storm && stage !== 'waiting', onThunder }} sharp={venue === 'saloon' ? 2 : 1.25} still={still} />
  );
  return (
    <div
      className="backdrop" data-venue={venue} data-stage={stage} data-leaving={leaving || undefined}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) onCovered();
      }}
    >
      <div className="frame">
        {outside.length > 0 && (
          <div className="outside">
            {outside.map(({ name, picture }) => <div key={name} className={`view-${name}`} style={{ backgroundImage: `url(${picture})` }} />)}
            {weather}
          </div>
        )}
        <div className="room" style={{ backgroundImage: `url(${room})` }} />
        {outside.length === 0 && weather}
        <div className="mood" />
      </div>
      <div className="floor" />
    </div>
  );
});
