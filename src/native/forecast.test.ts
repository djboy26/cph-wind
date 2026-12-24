import { describe, expect, it } from 'vitest';
import { trim } from './forecast';

const at = Date.parse('2026-12-23T12:20:00Z'), h = 3600e3;
const made = (updated: number, hours = 48) => ({ properties: { meta: { updated_at: new Date(updated).toISOString() }, timeseries: Array.from({ length: hours }, (_, i) => ({ time: new Date(Date.parse('2026-12-23T06:00:00Z') + i * h).toISOString() })) } });

describe('a forecast kept on the phone', () => {
  it('drops the hours that have passed and keeps the running one', () => { expect(trim(made(at - 6 * h), at)!.properties.timeseries[0].time).toBe('2026-12-23T12:00:00.000Z'); });
  it('is not used after twelve hours', () => { expect(trim(made(at - 13 * h), at)).toBeNull(); });
  it('is not used when little of it is left', () => { expect(trim(made(at - 6 * h, 10), at)).toBeNull(); });
  it('turns down anything else', () => { for (const q of [null, {}, { properties: {} }, 'x']) expect(trim(q, at)).toBeNull(); });
});
