// src/app/wind.ts
// How the panels say and paint the wind along a way.

import { HEAD_AT } from '../ride/palette';
import { num, type Lang, type Words } from './i18n';

/** Blue for wind at the back, white for none, deepening red the harder it blows in the face: the scale of the line on the map. */
const STOPS: [number, [number, number, number]][] = [[HEAD_AT[0], [22, 119, 189]], [HEAD_AT[1], [96, 171, 218]], [HEAD_AT[2], [226, 227, 224]], [HEAD_AT[3], [232, 160, 168]], [HEAD_AT[4], [211, 48, 79]], [HEAD_AT[5], [122, 16, 48]]];
function colour(h: number) { if (h <= STOPS[0][0]) return STOPS[0][1]; for (let i = 1; i < STOPS.length; i++) if (h <= STOPS[i][0]) { const u = (h - STOPS[i - 1][0]) / (STOPS[i][0] - STOPS[i - 1][0]); return STOPS[i - 1][1].map((v, k) => v + (STOPS[i][1][k] - v) * u); } return STOPS[5][1]; }
export const windColour = (h: number) => `rgb(${colour(h).map(Math.round).join(' ')})`;

export const windWord = (h: number, w: Words, l: Lang) => (Math.abs(h) < 0.25 ? w.calm : `${h > 0 ? w.head : w.tail} ${num(Math.abs(h), 1, l)} m/s`);

export type From = 'against' | 'behind' | 'side' | 'still';
/**
 * The one number a rider wants from the wind in the street, both in m/s where the rider's body is: `head` along the way
 * (positive in the face) and `ms` its full strength. Within 70° of the way it is the part along the way; beyond that it blows
 * across, and the number is how hard.
 */
export function felt(head: number, ms: number): { ms: number; from: From } {
  const across = Math.sqrt(Math.max(0, ms * ms - head * head));
  if (Math.max(Math.abs(head), across) < 0.5) return { ms: Math.max(ms, Math.abs(head)), from: 'still' };
  return Math.abs(head) < across * 0.364 ? { ms: across, from: 'side' } : { ms: Math.abs(head), from: head > 0 ? 'against' : 'behind' };
}
