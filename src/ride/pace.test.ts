import { describe, expect, it } from 'vitest';
import { cost, FINEST, LARGE, Pace, SMALL } from './pace';

/** A phone that needs `fixed` ms a picture and `per` ms more for each unit of drawing, shown on a 60 Hz screen. */
const phone = (p: Pace, per: number, seconds: number) => { let t = 0, changes = 0; while (t < seconds * 1000) { const need = per * cost(p.step), gap = Math.max(1, Math.ceil(need / 16.67)) * 16.67; t += gap; if (p.moved(gap)) changes++; } return { fps: 1000 / (Math.max(1, Math.ceil((per * cost(p.step)) / 16.67)) * 16.67), changes }; };
const fresh = (steps = SMALL, from = 2) => new Pace(steps, from, 1.75, 2.25);

describe('the pace of drawing', () => {
  it('has steps that only get lighter', () => { for (const S of [SMALL, LARGE, FINEST]) S.forEach((s, i) => { if (i) expect(cost(s)).toBeLessThan(cost(S[i - 1])); }); });
  it('finds the best a quick phone can do and stays there', () => { const p = fresh(); phone(p, 1.5, 12); expect(p.at).toBe(0); expect(phone(p, 1.5, 30).changes).toBe(0); });
  it('gets a slow phone moving within two seconds', () => { const p = fresh(); phone(p, 40, 2); expect(p.at).toBeGreaterThanOrEqual(4); });
  it('helps even when a picture takes half a second: that is when it is needed', () => { const p = fresh(); for (let i = 0; i < 6; i++) p.moved(500); expect(p.at).toBe(SMALL.length - 1); });
  it('does not swing to and fro between two steps', () => { for (const per of [6, 9, 12, 16, 22, 30]) { const p = fresh(); phone(p, per, 20); expect(phone(p, per, 60).changes).toBeLessThanOrEqual(1); } });
  it('takes a single hitch for what it is, and a pause for no measure at all', () => { const p = fresh(); for (let i = 0; i < 40; i++) p.moved(16.7); const at = p.at; p.moved(120); for (let i = 0; i < 10; i++) p.moved(16.7); p.moved(60000); expect(p.at).toBeLessThanOrEqual(at); });
  it('rests as sharply as there is time for', () => { const q = fresh(), s = fresh(); for (let i = 0; i < 4; i++) { q.rested(11, 11 * 17); s.rested(4, 4 * 160); } expect(q.rest).toBe(2.25); expect(s.rest).toBe(1.25); expect(new Pace(SMALL, 2, 1.75, 1).rest).toBe(1); });
  it('stays sharp for whoever asks for the best picture, however slow the phone', () => { const p = new Pace(FINEST, 0, 2.6, 2.6, 2.6); for (let i = 0; i < 200; i++) p.moved(300); for (let i = 0; i < 9; i++) p.rested(4, 4 * 400); expect(p.step.px).toBeGreaterThanOrEqual(1.25); expect(p.step.s).toBe(4); expect(p.rest).toBe(2.6); });
  it('says how many pictures a second there really were', () => { const p = fresh(); for (let i = 0; i < 200; i++) p.moved(40); expect(1000 / p.seen).toBeCloseTo(25, 0); });
});
