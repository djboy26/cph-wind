// src/lae/useDay.ts
// Which day the screen shows, the weather on it, and the moment the slider stands at.

import { useEffect, useMemo, useState } from 'react';
import type { ForecastStep } from '../api/weather';
import { useCurrentWind } from '../hooks/useCurrentWind';
import { exampleSteps, MAY } from './example';
import { momentAt, QUARTER, spanFor, type Moment, type Span } from './hours';
import { daylight } from './spots';

const HOUR = 3_600_000;
/** From now to dusk by the quarter: this very minute first, then 14:15, 14:30 and so on. */
const quarters = (from: number, to: number) => { const out = [from]; for (let t = (Math.floor(from / QUARTER) + 1) * QUARTER; t <= to; t += QUARTER) out.push(t); return out; };
/** The hours there are: the example day, the forecast, or made-up weather from `lostAt` when the forecast is away. */
const stepsOf = (may: boolean, forecast: ForecastStep[] | undefined, lostAt: number) => (may ? exampleSteps(MAY) : forecast?.length ? forecast : lostAt ? exampleSteps(lostAt) : []);
const dayOf = (steps: ForecastStep[], now: number) => { const last = steps.at(-1), span = last ? spanFor(now, Date.parse(last.time)) : null; return { steps, span, times: span ? quarters(span.from, span.to) : [] }; };
const middle = (t: number) => { const d = daylight(t); return (d.rise + d.set) / 2; };
const nearest = (l: number[], t: number) => l.reduce((b, q, i) => (Math.abs(q - t) < Math.abs(l[b] - t) ? i : b), 0);

export interface Day {
  /** The example day in May is showing, not today. */
  may: boolean; flip: (may: boolean) => void;
  /** The forecast is away, and made-up weather stands in for it. */
  lost: boolean;
  span: Span | null; times: number[]; /** Where in `times` the slider stands. */ k: number; at: number; moment: Moment | null; steps: ForecastStep[]; choose: (k: number) => void;
}

export function useDay(): Day {
  const { data, error } = useCurrentWind(55.6761, 12.5683), [may, setMay] = useState(() => location.hash === '#may'), [clock, setClock] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setClock(Date.now()), 60_000); return () => clearInterval(t); }, []);
  /** The time chosen on the slider; null follows the clock, or stands at the middle of the day when that has not begun. */
  const [chosen, setChosen] = useState<number | null>(null), lost = !data && !!error, now = may ? MAY : clock, lostAt = lost ? Math.floor(clock / HOUR) * HOUR : 0, forecast = data?.forecast;
  const { steps, span, times } = useMemo(() => dayOf(stepsOf(may, forecast, lostAt), now), [may, forecast, lostAt, now]);
  const k = nearest(times, chosen ?? (!span ? 0 : span.now ? span.from : middle(span.from))), at = times[k] ?? 0, moment = useMemo(() => (at ? momentAt(steps, at) : null), [steps, at]);
  return { may, lost, span, times, k, at, moment, steps, choose: (n) => setChosen(n === 0 && span?.now ? null : times[n]), flip: (on) => { setMay(on); setChosen(null); history.replaceState(null, '', on ? '#may' : location.pathname + location.search); } };
}
