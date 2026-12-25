import { floor, type Room } from './afford';

const WIDE = 15.6, HIGH = 10.8; // metres of ground the sheet shows, so every plan is drawn to the same scale
/** Furniture in true size: a bed is two metres long whatever the room. */
function Things({ r }: { r: Room }) {
  const o: React.ReactNode[] = [], bed = (x: number, y: number, w: number) => <g key={`b${x}`}><rect x={x} y={y} width={w} height={2} rx={0.06} /><rect x={x + 0.1} y={y + 0.1} width={w > 1.2 ? w / 2 - 0.15 : w - 0.2} height={0.4} rx={0.08} />{w > 1.2 && <rect x={x + w / 2 + 0.05} y={y + 0.1} width={w / 2 - 0.15} height={0.4} rx={0.08} />}<path d={`M${x} ${y + 0.72}h${w}`} /></g>;
  if (r.name === 'Bedroom' && r.w > 2 && r.h > 2.3) o.push(bed(r.x + (r.w - 1.6) / 2, r.y + 0.15, 1.6)); else if (r.name === 'Room' && r.w > 1.3 && r.h > 2.2) o.push(bed(r.x + 0.2, r.y + 0.15, 0.9)); else if (r.name.startsWith('Living, ') && r.w > 1.6 && r.h > 2.4) { o.push(bed(r.x + 0.2, r.y + 0.2, r.w * r.h > 18 ? 1.4 : 0.9)); o.push(<path key="k" d={`M${r.x + 0.15} ${r.y + r.h - 0.75}h${Math.min(2.4, r.w - 0.4)}v.6`} />); }
  if (r.name === 'Living room') { const s = Math.min(2.2, r.w - 0.8); if (s > 1.1 && r.h > 2) o.push(<g key="s"><rect x={r.x + 0.25} y={r.y + r.h - 1.1} width={s} height={0.85} rx={0.12} /><path d={`M${r.x + 0.25} ${r.y + r.h - 0.45}h${s}`} /></g>); if (r.w > 5 && r.h > 3) o.push(<g key="t"><rect x={r.x + r.w - 2.4} y={r.y + r.h / 2 - 0.45} width={1.6} height={0.9} rx={0.05} />{[0.2, 1].flatMap((dx) => [-0.55, 1.05].map((dy) => <rect key={`${dx}${dy}`} x={r.x + r.w - 2.4 + dx} y={r.y + r.h / 2 - 0.45 + dy} width={0.42} height={0.42} rx={0.08} />))}</g>); }
  if (r.name === 'Kitchen' && r.h > 1.5) o.push(<g key="c"><rect x={r.x + 0.12} y={r.y + r.h - 0.72} width={r.w - 0.24} height={0.6} />{r.w > 1.6 && <><circle cx={r.x + 0.5} cy={r.y + r.h - 0.42} r={0.16} /><circle cx={r.x + 0.95} cy={r.y + r.h - 0.42} r={0.16} /></>}</g>);
  if (r.name === 'Bath' && r.w > 1 && r.h > 1.2) o.push(<g key="w"><ellipse cx={r.x + r.w - 0.4} cy={r.y + 0.45} rx={0.19} ry={0.27} /><rect x={r.x + 0.12} y={r.y + 0.12} width={0.5} height={0.38} rx={0.08} /></g>);
  return <g className="things">{o}</g>;
}
export function Plan({ area, need }: { area: number; need: number }) {
  const { w, h, rooms } = floor(Math.min(area, 160)), x0 = 0.5, y0 = HIGH - h - 0.9, want = floor(need), short = area < need;
  return (
    <svg className="plan" preserveAspectRatio="xMinYMax" viewBox={`0 0 ${WIDE + 0.8} ${HIGH}`} role="img" aria-label={`Floor plan of ${Math.round(area)} square metres`}>
      {short && <g className="want"><rect x={x0} y={HIGH - 0.9 - want.h} width={want.w} height={want.h} /><text x={x0 + want.w - 0.25} y={HIGH - 0.9 - want.h + 0.6} textAnchor="end">The {need} m² you need</text></g>}
      <g transform={`translate(${x0} ${y0})`}>
        <rect className="floor" width={w} height={h} />
        {rooms.map((r) => <g key={r.name + r.x}><rect className="wall" x={r.x} y={r.y} width={r.w} height={r.h} /><Things r={r} />{r.w * r.h > 5.5 && r.w > 1.9 && <text x={r.x + r.w / 2} y={r.y + r.h * (r.name === 'Living room' ? 0.32 : r.name.startsWith('Liv') ? 0.68 : r.name === 'Kitchen' ? 0.45 : 0.9)} textAnchor="middle">{r.name === 'Living, sleeping, kitchen' ? 'One room' : r.name}</text>}</g>)}
        <rect className="outer" width={w} height={h} />
      </g>
      <g className="bar" transform={`translate(${x0} ${HIGH - 0.42})`}><path d="M0 -.12v.24M0 0h5M5 -.12v.24" /><text x={5.2} y={0.13}>5 metres</text></g>
    </svg>
  );
}
