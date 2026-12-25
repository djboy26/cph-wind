export interface Place { name: string; flat: number | null; house: number | null; at: [number, number]; shape: [number, number][][][] }
/** Average monthly pay in Denmark, 2025, with employer pension, all sectors and ages. */
export const JOBS: [name: string, monthly: number][] = [['Care worker', 42477], ['Cook', 36405], ['Electrician', 48682], ['Engineer', 70280], ['Lawyer', 80926], ['Nurse', 51754], ['Office worker', 46196], ['Pedagogue', 42895], ['Police officer', 48125], ['School teacher', 51799], ['Service and sales', 37552], ['Software developer', 69686], ['Transport worker', 45591]];
export const PENSION = 1.15, TIMES = 4, OWN = 0.05;
/** Pay before tax without the pension part, which a bank does not count as income you can spend. */
export const pay = (withPension: number) => Math.round(withPension / PENSION / 100) * 100;
/** The dearest home two limits allow: debt of at most four times a year's pay, and at least 5 % of the price saved up. */
export function budget(monthly: number, savings: number) { const debt = TIMES * 12 * monthly + savings, down = savings / OWN; return { price: Math.min(debt, down), held: down < debt ? ('savings' as const) : ('pay' as const) }; }
export const metres = (price: number, perMetre: number | null) => (perMetre ? price / perMetre : null);

export interface Room { name: string; x: number; y: number; w: number; h: number }
/** A plain floor plan of exactly `area` square metres, bathroom and walls included. Rooms appear as the home grows. */
export function floor(area: number): { w: number; h: number; rooms: Room[] } {
  const beds = area < 34 ? 0 : area < 58 ? 1 : area < 84 ? 2 : area < 112 ? 3 : 4, w = Math.sqrt(area * (beds > 1 ? 1.5 : 1.25)), h = area / w, rooms: Room[] = [];
  if (!beds) { const b = Math.min(3.6, area * 0.2), side = Math.sqrt(b * 0.8); if (area < 9) return { w, h, rooms: [{ name: 'Room', x: 0, y: 0, w, h }] }; return { w, h, rooms: [{ name: 'Living, sleeping, kitchen', x: 0, y: 0, w: w - side, h }, { name: 'Bath', x: w - side, y: 0, w: side, h: b / side }, { name: 'Hall', x: w - side, y: b / side, w: side, h: h - b / side }] }; }
  const bath = Math.min(8, 3.2 + area * 0.025), hall = area * 0.09, sleep = [0, 11.5, 21, 30, 39][beds] * (0.72 + area * 0.0032), top = (bath + sleep) / w; let x = 0;
  const share = beds === 1 ? [1] : [1.35, ...Array<number>(beds - 1).fill(1)], sum = share.reduce((a, b) => a + b, 0);
  share.forEach((s, i) => { const rw = (sleep * s) / sum / top; rooms.push({ name: i ? 'Room' : 'Bedroom', x, y: 0, w: rw, h: top }); x += rw; }); rooms.push({ name: 'Bath', x, y: 0, w: w - x, h: top });
  const low = h - top, hw = hall / low, kw = Math.min(16, 5 + area * 0.09) / low; rooms.push({ name: 'Living room', x: 0, y: top, w: w - hw - kw, h: low }, { name: 'Kitchen', x: w - hw - kw, y: top, w: kw, h: low }, { name: 'Hall', x: w - hw, y: top, w: hw, h: low });
  return { w, h, rooms };
}
