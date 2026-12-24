// The ground of the Long Walk: an endless strip of solid spans with sampled tops, added ahead
// and dropped behind. Pits are the gaps between spans and cliffs the steps where they meet.
// Contact is found directly from x, so the length of the walk costs nothing.
import * as F from './fmath';

export interface Span {
  x0: number;
  x1: number;
  /** surface heights, one every LAND_STEP px from x0, the last at x1 */
  ys: number[];
}

export const LAND_STEP = 20;
/** px below a back within which a foot is still lifted onto it */
const DECK_CATCH = 22;

export interface Hit {
  nx: number;
  ny: number;
  depth: number;
  fr: number;
}

/** A creature lying across a gap or up a cliff: others walk on its back (one-way, from above). */
export interface Deck {
  owner: number;
  x0: number;
  step: number;
  ys: Float64Array;
}

export class Land {
  spans: Span[] = [];
  decks: Deck[] = [];
  /** some creatures stand on a surface of their own: the hill behind, a roof (home.ts) */
  own = new Map<number, (x: number) => number>();
  private at = 0;

  /** The span holding x, or null over a pit. */
  span(x: number): Span | null {
    const S = this.spans;
    const n = S.length;
    if (!n) return null;
    let k = Math.min(this.at, n - 1);
    while (k > 0 && x < S[k].x0) k--;
    while (k < n - 1 && x >= S[k].x1) k++;
    this.at = k;
    return x >= S[k].x0 && x < S[k].x1 ? S[k] : null;
  }

  static top(s: Span, x: number): number {
    const u = Math.max(0, Math.min(s.x1 - s.x0, x - s.x0)) / LAND_STEP;
    const i = Math.min(s.ys.length - 2, Math.floor(u));
    if (i < 0) return s.ys[0];
    return s.ys[i] + (s.ys[i + 1] - s.ys[i]) * Math.min(1, u - i);
  }

  /** Top of a deck at x (not one's own), Infinity where there is none. */
  deckY(x: number, not = -9): number {
    let best = Infinity;
    for (const d of this.decks) {
      if (d.owner === not) continue;
      const u = (x - d.x0) / d.step;
      const i = Math.floor(u);
      if (i < 0 || i >= d.ys.length - 1) continue;
      const y = d.ys[i] + (d.ys[i + 1] - d.ys[i]) * (u - i);
      if (y < best) best = y;
    }
    return best;
  }

  /** What someone would stand on at x: ground or a back, whichever is higher. */
  floor(x: number, not = -9): number {
    const own = this.own.size ? this.own.get(not) : undefined;
    if (own) return own(x);
    return Math.min(this.y(x), this.deckY(x, not));
  }

  /** Surface height at x, Infinity over a pit. */
  y(x: number): number {
    const s = this.span(x);
    return s ? Land.top(s, x) : Infinity;
  }

  hit(x: number, y: number, r: number, owner = -9): Hit | null {
    const own = this.own.size ? this.own.get(owner) : undefined;
    if (own) {
      const m = (own(x + 6) - own(x - 6)) / 12;
      const L = Math.sqrt(1 + m * m);
      const depth = r - (own(x) - y) / L;
      return depth > 0 ? { nx: m / L, ny: -1 / L, depth, fr: 1 } : null;
    }
    if (this.decks.length) {
      const t = this.deckY(x, owner);
      if (y + r > t && y < t + DECK_CATCH) {
        const m = (Math.min(1e5, this.deckY(x + 6, owner)) - Math.min(1e5, this.deckY(x - 6, owner))) / 12;
        const k = Math.abs(m) < 3 ? m : 0;
        const L = Math.sqrt(1 + k * k);
        return { nx: k / L, ny: -1 / L, depth: r + (y - t) / L, fr: 1 };
      }
    }
    const s = this.span(x);
    if (s) {
      const t = Land.top(s, x);
      if (y + r <= t - 1e-9 && t - y > r) return null;
      const m = (Land.top(s, Math.min(s.x1 - 0.01, x + 6)) - Land.top(s, Math.max(s.x0, x - 6))) / 12;
      const L = Math.sqrt(1 + m * m);
      const depth = r - (t - y) / L;
      if (depth <= 0) return this.side(x, y, r);
      // deep inside, near an open side: out through the side
      if (y - t > 6) {
        const left = x - s.x0 + r,
          right = s.x1 - x + r;
        if (left < depth && left < 90 && this.y(s.x0 - 2) > y - r) return { nx: -1, ny: 0, depth: left, fr: 1 };
        if (right < depth && right < 90 && this.y(s.x1 + 2) > y - r) return { nx: 1, ny: 0, depth: right, fr: 1 };
      }
      return { nx: m / L, ny: -1 / L, depth, fr: 1 };
    }
    return this.side(x, y, r);
  }

  /** Touching the face of a cliff or the side of a pit from outside. */
  private side(x: number, y: number, r: number): Hit | null {
    for (const dir of [1, -1]) {
      const q = this.span(x + dir * r);
      if (!q) continue;
      const ex = dir > 0 ? q.x0 : q.x1;
      if (dir > 0 ? ex <= x : ex >= x) continue; // same span: not an edge
      const t = Land.top(q, dir > 0 ? q.x0 : q.x1 - 0.01);
      if (y + r <= t) continue;
      const cy = Math.max(y, t);
      const dx = x - ex,
        dy = y - cy;
      const d = F.hypot(dx, dy);
      if (d >= r) continue;
      if (d < 1e-6) return { nx: -dir, ny: 0, depth: r, fr: 1 };
      return { nx: dx / d, ny: dy / d, depth: r - d, fr: 1 };
    }
    return null;
  }

  /** Forget everything that ends left of x. */
  drop(x: number) {
    let k = 0;
    while (k < this.spans.length - 1 && this.spans[k].x1 < x) k++;
    if (k) {
      this.spans.splice(0, k);
      this.at = Math.max(0, this.at - k);
    }
  }
}
