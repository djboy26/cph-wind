import { describe, expect, it } from 'vitest';
import { covered, isTrips, readHash, remember, TRY, writeHash } from './places';
import { clock, compass, firstLang, hourOf, metres, num, spell, WORDS } from './i18n';

describe('places', () => {
  it('a shared link brings back the same trip', () => {
    expect(readHash(writeHash(TRY[0]) + '&play=1').play).toBe(true);
    const t = readHash(writeHash(TRY[0])); expect(t.start?.label).toBe('Nørrebro St.'); expect(t.end?.lon).toBeCloseTo(TRY[0].end.lon, 4);
  });
  it('ignores a link that is broken or points off the map', () => {
    expect(readHash('#s=abc&e=1,2,x')).toEqual({ start: undefined, end: undefined, play: false }); expect(readHash('')).toEqual({ start: undefined, end: undefined, play: false });
  });
  it('remembers the newest trip first and none twice', () => {
    let l = remember([], TRY[0]); l = remember(l, TRY[1]); l = remember(l, TRY[0]); expect(l).toEqual([TRY[0], TRY[1]]); expect(isTrips(l)).toBe(true); expect(isTrips([{ start: 1 }])).toBe(false);
  });
  it('every example trip lies on the map', () => { for (const t of TRY) { expect(covered(t.start)).toBe(true); expect(covered(t.end)).toBe(true); } });
});

describe('words', () => {
  it('both languages say the same things', () => { const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v).map((q) => `${k}.${q}`) : [k])); expect(keys(WORDS.en)).toEqual(keys(WORDS.da)); });
  it('writes numbers, distances and hours the local way', () => {
    expect(num(3.25, 1, 'da')).toBe('3,3'); expect(metres(8432, 'da')).toBe('8,4 km'); expect(metres(8432, 'en')).toBe('8.4 km'); expect(metres(234, 'da')).toBe('230 m'); expect(spell(-43)).toBe('45 s'); expect(spell(200)).toBe('3 min');
    const d = new Date('2026-12-23T14:05:00Z'); expect(clock(d, 'da')).toBe('15.05'); expect(clock(d, 'en')).toBe('15:05'); expect(hourOf(new Date('2026-07-01T22:30:00Z'))).toBe(0);
  });
  it('names the direction the wind comes from', () => { expect(compass(230, WORDS.da)).toBe('sydvest'); expect(compass(-10, WORDS.en)).toBe('north'); expect(compass(359, WORDS.da)).toBe('nord'); });
  it('starts in Danish for Scandinavians, in English for others, and keeps a choice', () => { expect(firstLang(null, ['da-DK', 'en'])).toBe('da'); expect(firstLang(null, ['en-IN'])).toBe('en'); expect(firstLang('en', ['da-DK'])).toBe('en'); });
});
