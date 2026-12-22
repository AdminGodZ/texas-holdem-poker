import { memo } from 'react';
import { seeded } from './sky.ts';

const f = (n: number): string => n.toFixed(1);

/** Flat-topped hills along the horizon. */
function mesas(seed: number, count: number, low: number, high: number): string {
  const random = seeded(seed);
  let path = 'M0 200';
  let x = -20;
  path += `L0 ${f(200 - low * 0.25)}`;
  for (let i = 0; i < count; i++) {
    const gap = 30 + random() * (1500 / count) * 0.6;
    const wide = 60 + random() * (1500 / count) * 0.9;
    const tall = low + random() * (high - low);
    const slope = 12 + random() * 16;
    x += gap;
    path += `L${f(x)} ${f(200 - low * 0.2)}L${f(x + slope)} ${f(200 - tall * 0.62)}L${f(x + slope + 5)} ${f(200 - tall)}`;
    path += `L${f(x + slope + wide * 0.5)} ${f(200 - tall - 2)}L${f(x + slope + wide)} ${f(200 - tall + 1)}`;
    path += `L${f(x + slope + wide + 6)} ${f(200 - tall * 0.6)}L${f(x + slope * 2 + wide + 14)} ${f(200 - low * 0.2)}`;
    x += slope * 2 + wide + 14;
  }
  return `${path}L1620 ${f(200 - low * 0.2)}L1620 200Z`;
}

const FAR_MESAS = mesas(8, 6, 26, 92);
const NEAR_MESAS = mesas(41, 5, 14, 44);

/** One strip of grass blades, 1600 wide and 120 high, standing on its lower edge. */
function grass(seed: number, blades: number, height: number): string {
  const random = seeded(seed);
  let path = '';
  for (let i = 0; i < blades; i++) {
    const x = random() * 1620 - 10;
    const tall = height * (0.45 + random() * 0.55);
    const lean = (random() - 0.35) * tall * 0.55;
    const half = 0.9 + random() * 1.5;
    path += `M${f(x - half)} 121Q${f(x + lean * 0.25)} ${f(120 - tall * 0.6)} ${f(x + lean)} ${f(120 - tall)}Q${f(x + lean * 0.3 + half)} ${f(120 - tall * 0.5)} ${f(x + half)} 121Z`;
  }
  return path;
}

const GRASS = [grass(3, 620, 46), grass(5, 480, 72), grass(7, 380, 104)] as const;

const cloud = (seed: number, puffs: number): string => {
  const random = seeded(seed);
  let path = 'M0 60';
  for (let i = 0; i < puffs; i++) {
    const from = (i / puffs) * 600;
    const to = ((i + 1) / puffs) * 600;
    const middle = Math.sin(((i + 0.5) / puffs) * Math.PI);
    path += `Q${f((from + to) / 2)} ${f(52 - middle * (22 + random() * 26))} ${f(to)} ${f(60 - Math.sin(((i + 1) / puffs) * Math.PI) * 12)}`;
  }
  return `${path}Q300 74 0 60Z`;
};

/** The thunderhead that climbs over the horizon when someone goes all in. */
function stormBank(seed: number, base: number, bumps: number): string {
  const random = seeded(seed);
  let path = `M0 400L0 ${f(400 - base)}`;
  const step = 1600 / bumps;
  for (let i = 0; i < bumps; i++) {
    const middle = Math.sin(((i + 0.5) / bumps) * Math.PI) ** 0.6;
    const rise = base * (0.25 + middle * 0.7) * (0.7 + random() * 0.6);
    const y = 400 - base * (0.55 + middle * 0.6) - random() * 24;
    // Three lobes per bump, leaning with the wind, so it billows like a thunderhead.
    const [a, b, c] = [i * step, (i + 0.36) * step, (i + 0.74) * step];
    path += `C${f(a - step * 0.04)} ${f(y - rise * 0.7)} ${f(b - step * 0.1)} ${f(y - rise * 0.95)} ${f(b)} ${f(y - rise * 0.62)}`;
    path += `C${f(b + step * 0.02)} ${f(y - rise * 1.45)} ${f(c + step * 0.02)} ${f(y - rise * 1.35)} ${f(c)} ${f(y - rise * 0.5)}`;
    path += `C${f(c + step * 0.12)} ${f(y - rise * 0.85)} ${f((i + 1) * step + step * 0.05)} ${f(y - rise * 0.5)} ${f((i + 1) * step)} ${f(y)}`;
  }
  return `${path}L1600 400Z`;
}

const STORM = [stormBank(12, 190, 5), stormBank(19, 130, 7), stormBank(27, 70, 9)] as const;

const TOWER = (() => {
  const at = (side: number, y: number) => 60 + side * (34 - (y / 300) * 27);
  let path = `M${at(-1, 0)} 330L${at(-1, 300)} 30M${at(1, 0)} 330L${at(1, 300)} 30`;
  for (let n = 0; n < 6; n++) {
    const [a, b] = [n * 50, (n + 1) * 50];
    path += `M${f(at(-1, b))} ${330 - b}H${f(at(1, b))}M${f(at(-1, a))} ${330 - a}L${f(at(1, b))} ${330 - b}M${f(at(1, a))} ${330 - a}L${f(at(-1, b))} ${330 - b}`;
  }
  return path;
})();

const BLADES = Array.from({ length: 18 }, (_, i) => i * 20);

/** Telegraph poles shrinking towards the horizon, with sagging wires between them. */
const POLES = Array.from({ length: 7 }, (_, i) => {
  const scale = 0.62 ** i;
  return { x: 420 - 400 * scale, scale };
});

export const Landscape = memo(function Landscape() {
  return (
    <>
      <div className="moon" />
      <div className="sun" />
      <div className="clouds" aria-hidden>
        {[[2, 7, 8, 16, 46], [9, 6, 58, 30, 38], [14, 9, 32, 48, 60], [21, 5, 78, 60, 30]].map(([seed, puffs, left, top, wide]) => (
          <svg key={seed} viewBox="0 0 600 80" style={{ left: `${left}%`, top: `${top}%`, width: `${wide}%` }}>
            <path d={cloud(seed!, puffs!)} />
          </svg>
        ))}
      </div>
      <div className="storm" aria-hidden>
        {STORM.map((d, i) => (
          <svg key={d.length} className={`storm-${i}`} viewBox="0 0 1600 400" preserveAspectRatio="none"><path d={d} /></svg>
        ))}
      </div>
      <svg className="mesas mesas-far" viewBox="0 0 1600 200" preserveAspectRatio="none" aria-hidden><path d={FAR_MESAS} /></svg>
      <svg className="mesas mesas-near" viewBox="0 0 1600 200" preserveAspectRatio="none" aria-hidden><path d={NEAR_MESAS} /></svg>
      <svg className="poles" viewBox="0 0 440 330" aria-hidden>
        {POLES.map(({ x, scale }) => (
          <g key={x} transform={`translate(${f(x)} ${f(326 - 300 * scale)}) scale(${f(scale * 100)} ${f(scale * 100)}) scale(.01)`}>
            <path d="M-4 0H4L6 300H-6zM-46 18H46V26H-46zM-34 32H34V38H-34zM-42 8h5v10h-5zM-22 8h5v10h-5zM17 8h5v10h-5zM37 8h5v10h-5z" />
          </g>
        ))}
        {POLES.slice(1).flatMap(({ x, scale }, i) => {
          const last = POLES[i]!;
          return [-40, -20, 20, 40].map((offset) => {
            const from = [last.x + offset * last.scale, 326 - 292 * last.scale] as const;
            const to = [x + offset * scale, 326 - 292 * scale] as const;
            const sag = 34 * last.scale;
            return <path key={`${i}${offset}`} className="wire" d={`M${f(from[0])} ${f(from[1])}Q${f((from[0] + to[0]) / 2)} ${f((from[1] + to[1]) / 2 + sag)} ${f(to[0])} ${f(to[1])}`} />;
          });
        })}
      </svg>
      <svg className="house" viewBox="0 0 160 90" aria-hidden>
        <path d="M10 90V46L0 48 38 16l84 0 38 32-12-2v44zM112 18V4h12v18z" />
        <rect x="46" y="56" width="13" height="16" className="window" />
        <rect x="96" y="56" width="13" height="16" className="window" />
      </svg>
      <svg className="windmill" viewBox="-40 -60 200 392" aria-hidden>
        <path d={TOWER} className="lattice" />
        <path d="M62 28h58l10-18h22v36h-22l-10-14H62z" />
        <g transform="translate(60 30)">
          <g className="rotor">
            {BLADES.map((turn) => <path key={turn} d="M-3-14 L-10-70 Q0-76 10-70 L3-14z" transform={`rotate(${turn})`} />)}
            <circle r="46" className="ring" />
            <circle r="9" />
          </g>
        </g>
      </svg>
      <div className="field">
        {GRASS.map((d, i) => (
          <svg key={d.length} className={`grass grass-${i}`} viewBox="0 0 1600 120" preserveAspectRatio="xMidYMax slice" aria-hidden>
            <defs>
              <linearGradient id={`blade-${i}`} x1="0" y1="0" x2="0" y2="120" gradientUnits="userSpaceOnUse">
                <stop offset=".55" stopColor="var(--blade)" />
                <stop offset="1" stopColor="var(--blade)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={d} fill={`url(#blade-${i})`} />
          </svg>
        ))}
      </div>
    </>
  );
});

interface Cable {
  from: [number, number];
  to: [number, number];
  sag: number;
  bulbs: number;
}

const CABLES: Cable[] = [
  { from: [-20, 60], to: [860, 10], sag: 150, bulbs: 10 },
  { from: [740, 10], to: [1620, 70], sag: 150, bulbs: 10 },
  { from: [-20, 10], to: [1620, 14], sag: 88, bulbs: 15 },
];

const along = ({ from, to, sag }: Cable, t: number): [number, number] => [
  from[0] + (to[0] - from[0]) * t,
  from[1] + (to[1] - from[1]) * t + sag * 4 * t * (1 - t) * 0.5,
];

/** Warm bulbs strung over the table. */
export const StringLights = memo(function StringLights() {
  return (
    <svg className="bulbs" viewBox="0 0 1600 240" preserveAspectRatio="xMidYMin slice" aria-hidden>
      <defs>
        <radialGradient id="bulb-glow">
          <stop stopColor="#fff3d6" />
          <stop offset=".16" stopColor="#ffd48a" />
          <stop offset=".3" stopColor="#ffb45e" stopOpacity=".42" />
          <stop offset="1" stopColor="#ff9a3e" stopOpacity="0" />
        </radialGradient>
      </defs>
      {CABLES.map((cable, i) => (
        <g key={cable.sag + cable.from[1]} className="cable" style={{ animationDelay: `${-i * 2.3}s` }}>
          <path d={`M${cable.from.join()}Q${(cable.from[0] + cable.to[0]) / 2} ${(cable.from[1] + cable.to[1]) / 2 + cable.sag} ${cable.to.join()}`} />
          {Array.from({ length: cable.bulbs }, (_, n) => {
            const [x, y] = along(cable, (n + 0.5) / cable.bulbs);
            return <circle key={n} cx={x} cy={y + 8} r={i === 2 ? 23 : 31} fill="url(#bulb-glow)" style={{ animationDelay: `${-(n * 1.7 + i)}s` }} />;
          })}
        </g>
      ))}
    </svg>
  );
});
