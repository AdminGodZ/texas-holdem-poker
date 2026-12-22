import { memo } from 'react';
import type { Layout } from './layout.ts';

export const TableTop = memo(function TableTop({ layout }: { layout: Layout }) {
  const { width, height, unit } = layout;
  const { x, y, rx, ry, rail } = layout.table;
  const ring = (grow: number, down = 0) => ({ cx: x, cy: y + down, rx: rx + grow, ry: ry + grow });
  return (
    <svg className="table-top" width={width} height={height} aria-hidden>
      <defs>
        <radialGradient id="felt" cx=".5" cy=".42" r=".62">
          <stop stopColor="#2f8f9b" />
          <stop offset=".45" stopColor="#1c6c80" />
          <stop offset="1" stopColor="#0c3350" />
        </radialGradient>
        <linearGradient id="leather" x1="0" y1="0" x2=".25" y2="1">
          <stop stopColor="#8d4035" />
          <stop offset=".4" stopColor="#5b2326" />
          <stop offset="1" stopColor="#33121d" />
        </linearGradient>
        <linearGradient id="leather-shine" x1="0" y1="0" x2=".5" y2="1">
          <stop stopColor="#ffd9a8" stopOpacity=".75" />
          <stop offset=".35" stopColor="#ffb27a" stopOpacity=".1" />
          <stop offset=".8" stopColor="#ffb27a" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="brass" x1="0" y1="0" x2="1" y2=".6">
          <stop stopColor="#ffe2a8" />
          <stop offset=".5" stopColor="#c98a43" />
          <stop offset="1" stopColor="#8a5628" />
        </linearGradient>
        <radialGradient id="felt-edge">
          <stop offset=".78" stopColor="#04101f" stopOpacity="0" />
          <stop offset="1" stopColor="#04101f" stopOpacity=".6" />
        </radialGradient>
        <radialGradient id="ground-shadow">
          <stop offset=".62" stopColor="#07031a" stopOpacity=".72" />
          <stop offset="1" stopColor="#07031a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse {...ring(rail * 3.4, rail * 2.4)} fill="url(#ground-shadow)" />
      <ellipse {...ring(rail * 0.96, rail * 0.86)} fill="#1d0a14" />
      <ellipse {...ring(rail * 0.98, rail * 0.62)} fill="#4a2119" />
      <ellipse {...ring(rail)} fill="url(#leather)" />
      <ellipse {...ring(rail * 0.66)} fill="none" stroke="url(#leather-shine)" strokeWidth={rail * 0.3} />
      <ellipse {...ring(rail * 0.18)} fill="none" stroke="#1a0812" strokeOpacity=".6" strokeWidth={rail * 0.26} />
      <ellipse {...ring(1.5 * unit)} fill="url(#brass)" />
      <ellipse {...ring(-1.5 * unit)} fill="url(#felt)" />
      <ellipse {...ring(-1.5 * unit)} fill="url(#felt-edge)" />
      <ellipse
        cx={x} cy={y} rx={rx * (layout.portrait ? 0.62 : 0.72)} ry={ry * (layout.portrait ? 0.7 : 0.62)}
        fill="none" stroke="#ffe0b0" strokeOpacity=".2" strokeWidth={2 * unit}
      />
    </svg>
  );
});
