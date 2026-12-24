// src/native/forecast.ts
// A forecast kept on the phone, for when there is no signal: good while it was made less than twelve
// hours ago and still has a working day ahead in it.

interface Series { properties: { meta?: { updated_at?: string }; timeseries: { time: string }[] } }

/** The forecast without the hours that have passed, or null when it is not one or is too old to go by. */
export function trim(d: unknown, now: number): Series | null {
  const s = d as Series | null; if (!Array.isArray(s?.properties?.timeseries)) return null;
  const made = Date.parse(s.properties.meta?.updated_at ?? ''); if (Number.isFinite(made) && now - made > 12 * 3600e3) return null;
  const left = s.properties.timeseries.filter((t) => Date.parse(t.time) > now - 3600e3); if (left.length < 8) return null;
  return { ...s, properties: { ...s.properties, timeseries: left } };
}
