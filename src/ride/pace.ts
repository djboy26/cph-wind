// src/ride/pace.ts
// Fits the drawing to the phone it runs on. Everything here is measured, nothing is guessed from
// the phone's name: how long pictures take while the view moves, and how long the finer pictures
// take that replace them once it rests.

export interface Step { /** Pixels per screen point while the view moves. */ px: number; /** Samples per pixel along edges. */ s: number }

/** From best to lightest. The last ones are soft, but only while something moves. */
export const SMALL: Step[] = [{ px: 2, s: 4 }, { px: 1.5, s: 4 }, { px: 1.25, s: 4 }, { px: 1, s: 2 }, { px: 0.85, s: 0 }, { px: 0.7, s: 0 }, { px: 0.58, s: 0 }];
export const LARGE: Step[] = [{ px: 1.75, s: 4 }, { px: 1.5, s: 4 }, { px: 1.25, s: 4 }, { px: 1, s: 4 }, { px: 0.86, s: 2 }, { px: 0.75, s: 0 }];
/** For somebody who asked for the best picture: never soft, even if that means fewer pictures a second. */
export const FINEST: Step[] = [{ px: 2.25, s: 4 }, { px: 1.75, s: 4 }, { px: 1.4, s: 4 }];
/** What a picture costs, roughly: a fixed part for the houses themselves, the rest by the pixel. */
export const cost = ({ px, s }: Step) => 0.3 + px * px * (1 + s * 0.12);

const LATE_MS = 24, EARLY_MS = 17.4, AWAY_MS = 1500, REST_MIN = 1.25;

export class Pace {
  at: number; /** Pixels per screen point once the view rests. */ rest: number;
  /** Time between pictures while the view moves, ms: quick to follow, for steering, and slow, to tell people. */
  avg = 17; seen = 0;
  private hold = 0; private best = 0; readonly steps: Step[]; private readonly most: number; private readonly least: number;
  constructor(steps: Step[], from: number, rest: number, most: number, least = REST_MIN) { this.steps = steps; this.least = Math.min(least, most); this.at = Math.max(0, Math.min(steps.length - 1, Math.round(from))); this.most = most; this.rest = Math.max(this.least, Math.min(most, rest)); }
  get step() { return this.steps[this.at]; }
  /** Drawing is hard work here: spare the phone wherever it does not show. */
  get slow() { return this.at >= 3; }

  /** One more picture of a moving view, `gap` ms after the last. True when the step has changed. */
  moved(gap: number): boolean {
    if (gap > AWAY_MS) return false; const g = Math.min(gap, this.avg * 3 + 20); this.avg += (g - this.avg) * 0.15; this.seen += (gap - (this.seen || gap)) * 0.08 + (this.seen ? 0 : gap);
    if ((this.hold -= gap) > 0) return false;
    if (this.avg > LATE_MS && this.at < this.steps.length - 1) {
      // As many steps at once as the lateness asks for: nobody waits through ten seconds of stutter.
      const want = (cost(this.step) * 20) / this.avg; let k = this.at + 1; while (k < this.steps.length - 1 && cost(this.steps[k]) > want) k++;
      this.best = Math.max(this.best, this.at + 1); this.set(k, 700); return true;
    }
    if (this.avg < EARLY_MS && this.at > this.best) { this.set(this.at - 1, 2500); return true; }
    return false;
  }
  private set(k: number, hold: number) { this.at = k; this.hold = hold; this.avg = 18; }

  /** `n` of the finer pictures of a resting view took `ms` together. */
  rested(n: number, ms: number) { const one = ms / Math.max(1, n); if (one > 70) this.rest = Math.max(this.least, this.rest * 0.8); else if (one < 26) this.rest = Math.min(this.most, this.rest * 1.15); }
}
