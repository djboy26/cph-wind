// src/lae/Horizon.tsx
// What decides everything on one spot, drawn to scale: the roofs as they stand round it, and the sun's path today.

import type { sunPath } from './spots';
import { clock, type Lang } from './words';

const W = 320, H = 78, FOOT = 15, FROM = 40, STEP = 2;

export function Horizon({ skyline, path, at, lang, label }: { skyline: number[]; path: ReturnType<typeof sunPath>; at: number; lang: Lang; label: string }) {
  if (path.length < 3) return null;
  const a0 = Math.max(FROM, path[0].azimuthDeg - 6), a1 = Math.min(FROM + STEP * (skyline.length - 1), path[path.length - 1].azimuthDeg + 6), top = Math.max(42, ...path.map((p) => p.altitudeDeg + 9));
  const x = (az: number) => ((az - a0) / (a1 - a0)) * W, y = (alt: number) => H - (Math.max(0, alt) / top) * H, roof = (az: number) => skyline[Math.min(skyline.length - 1, Math.max(0, Math.round((az - FROM) / STEP)))];
  let wall = `M0 ${H}`; for (let k = 0; k < skyline.length; k++) { const az = FROM + k * STEP; if (az < a0 - STEP || az > a1 + STEP) continue; const h = y(Math.min(top + 2, skyline[k])).toFixed(1); wall += `L${x(az - STEP / 2).toFixed(1)} ${h}L${x(az + STEP / 2).toFixed(1)} ${h}`; } wall += `L${W} ${H}Z`;
  const seen = (p: { azimuthDeg: number; altitudeDeg: number }) => p.altitudeDeg > 1 && p.altitudeDeg > roof(p.azimuthDeg), line = (on: boolean) => { let d = '', pen = false; for (const p of path) { if (p.altitudeDeg < 0 || seen(p) !== on) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${x(p.azimuthDeg).toFixed(1)} ${y(p.altitudeDeg).toFixed(1)}`; pen = true; } return d; };
  const here = path.reduce((a, b) => (Math.abs(b.at - at) < Math.abs(a.at - at) ? b : a)), on = seen(here), gap = (path[path.length - 1].at - path[0].at) / 3_600_000 > 11 ? 3 : 2;
  const ticks = path.filter((p) => { const [h, m] = clock(p.at, 'en').split(':').map(Number); return m < 5 && h % gap === 0 && x(p.azimuthDeg) > 14 && x(p.azimuthDeg) < W - 14; });
  return (
    <svg className="horizon" viewBox={`0 0 ${W} ${H + FOOT}`} role="img" aria-label={label}>
      <rect width={W} height={H} className="sky" /><path d={wall} className="wall" />
      <path d={line(false)} className="behind" /><path d={line(true)} className="clear" />
      {here.altitudeDeg > 0 && <circle cx={x(here.azimuthDeg)} cy={y(here.altitudeDeg)} r={5.5} className={on ? 'sun on' : 'sun'} />}
      {ticks.map((p) => <text key={p.at} x={x(p.azimuthDeg)} y={H + 12} textAnchor="middle">{clock(p.at, lang).slice(0, 2)}</text>)}
    </svg>
  );
}
