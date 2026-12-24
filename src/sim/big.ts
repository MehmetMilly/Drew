// The big surprises of a walk (design.md §12): once in a long while something happens to the
// whole page. Never a punishment: every one of them helps, or is only there to be stared at.
import * as F from './fmath';
import { WALK, WORLD } from '../tuning';
import { grounded, leap, type WalkRun } from './walk';
import type { Guy } from './littleguy';
import type { World } from './world';

export type BigKind = 'cat' | 'moon' | 'sneeze' | 'stampede' | 'rain';
export const BIGS: BigKind[] = ['cat', 'moon', 'sneeze', 'stampede', 'rain'];

export interface Big {
  kind: BigKind;
  /** when it began */
  at: number;
  /** where he was then */
  x: number;
  /** steps of it already done */
  did: number;
}

/** s each one lasts */
export const BIG_LIFE: Record<BigKind, number> = { cat: 2.6, moon: 9.5, sneeze: 3.4, stampede: 9, rain: 6 };

/** Solid level ground near x, with nothing nasty on it. */
function safe(w: World, x: number): boolean {
  const R = w.walk!,
    L = w.land!;
  for (let d = -110; d <= 150; d += 20) if (!isFinite(L.y(x + d))) return false;
  if (Math.abs(L.y(x - 60) - L.y(x + 60)) > 40) return false;
  return !R.hurdles.some((h) => ['spikes', 'pond', 'stamp', 'cage'].includes(h.kind) && x > h.x0 - 130 && x < h.x1 + 90);
}

/** Is this a calm enough moment for one? */
function calm(w: World, R: WalkRun, g: Guy, gx: number): boolean {
  const cr = w.creatures[g.ride];
  if (!cr || R.stuck || w.t < cr.leapUntil || !grounded(w, cr) || w.t - cr.bornAt < 2.5) return false;
  if (w.bodies.some((b) => b.alive && b.data.threat && (b.data.sleep ?? 0) < w.t && Math.abs(b.x - gx) < 700)) return false;
  return !R.hurdles.some((h) => !h.passed && h.x1 > gx && h.x0 - gx < 170);
}

export function stepBig(w: World, R: WalkRun, g: Guy, gx: number, m: number) {
  const B = R.big;
  if (!B) {
    const list = R.def.bigs;
    if (!list?.length || !g.alive || R.overAt >= 0 || m < R.bigNext || !calm(w, R, g, gx)) return;
    let kind = list[R.bigs % list.length];
    if (kind === 'cat' && R.eraser.awakeAt < 0) return;
    if (kind === 'sneeze' && landing(w, gx) < 0) return;
    R.bigs++;
    R.big = { kind, at: w.t, x: gx, did: 0 };
    w.emit({ type: 'big', text: kind, x: gx, y: w.land!.floor(gx) });
    return;
  }
  const u = w.t - B.at;
  if (B.kind === 'cat') {
    if (u > 0.95 && !B.did) {
      B.did = 1;
      R.eraser.x -= WALK.swatBack;
      R.eraser.v *= 0.3;
      R.awayUntil = w.t + WALK.swatT;
      w.emit({ type: 'swat', x: R.eraser.x, y: WALK.startY - 200 });
    }
  } else if (B.kind === 'moon') {
    w.gravity = WORLD.gravity * (u > 0.7 && u < BIG_LIFE.moon - 0.6 ? WALK.moonG : 1);
    // everybody bounces along in big slow arcs while the road is clear
    if (u > 0.9 && u < BIG_LIFE.moon - 2 && g.alive) {
      const clear = !R.hurdles.some((h) => !h.passed && h.x1 > gx - 60 && h.x0 - gx < 560);
      for (const cr of w.creatures) {
        if (!cr.alive || cr.bridge || cr.aboard || cr.isPiece || cr.brain.halt || w.t < cr.leapUntil + 0.12 || !grounded(w, cr)) continue;
        if (clear) leap(w, cr, 250 + (cr.id % 3) * 14, 120 + (cr.id % 4) * 26);
      }
    }
  } else if (B.kind === 'sneeze') {
    if (u > 1.75 && !B.did) {
      B.did = 1;
      const to = landing(w, gx);
      if (to > 0 && g.alive) {
        for (const cr of w.creatures) {
          if (!cr.alive || cr.bridge || cr.aboard) continue;
          const c = w.centroid(cr).x;
          const back = cr.id === g.ride ? 0 : Math.min(170, 40 + 45 * (cr.id % 4));
          cr.face.surprise = 1;
          leap(w, cr, to - back - c, 230, 1700);
        }
        w.emit({ type: 'choo', x: gx, y: w.land!.floor(gx), v: to - gx });
      }
    }
  } else if (B.kind === 'rain') {
    const n = Math.floor(u / 0.42);
    while (B.did <= n && B.did < WALK.rainDrops) {
      const k = B.did++;
      const x = gx + 150 + 105 * k + 40 * F.sin(k * 2.4);
      const y = w.land!.y(x);
      const kind = k % 3 === 2 ? 'crayon' : 'ink';
      if (!isFinite(y)) continue;
      R.pickups.push({ id: R.pickups.length, kind, x, y: y - 900, taken: -1, to: y - 56 - 26 * (k % 2) });
    }
  }
  if (u > BIG_LIFE[B.kind]) {
    if (B.kind === 'moon') w.gravity = WORLD.gravity;
    R.big = null;
    R.bigNext = m + WALK.bigEvery;
    w.emit({ type: 'bigEnd', text: B.kind });
  }
}

/** Where a sneeze would put him down, or -1. */
function landing(w: World, x: number): number {
  for (let d = 640; d >= 380; d -= 20) if (safe(w, x + d)) return x + d;
  return -1;
}
