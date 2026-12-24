// Home (design.md §15): the page where everyone the player ever drew lives. Same bodies and
// ground as the Long Walk, but nobody is going anywhere: they stroll, chase each other, nap,
// stare at the player, get picked up and thrown about, and line up to play in the band.
import * as F from './fmath';
import { HOME, WALK, WORLD } from '../tuning';
import { Land, LAND_STEP } from './land';
import { startProps } from './props';
import { startDamage } from './damage';
import { mulberry32, hashNoise } from './rng';
import { guyCentre, setMood, spawnGuy, thinkGuy } from './littleguy';
import { grounded, leap, blankRun } from './walk';
import { PF } from './store';
import type { Creature } from './creature';
import type { World } from './world';

export type Deed = 'stroll' | 'rest' | 'nap' | 'chase' | 'flee' | 'gaze' | 'visit';

export interface Doing {
  kind: Deed;
  until: number;
  x: number;
  /** who it chases, flees or visits */
  with: number;
}

export interface HomeRun {
  width: number;
  /** the finger has someone: which creature (-1 Little Guy), by which particle, and where to */
  hold: { cr: number; i: number; x: number; y: number } | null;
  /** after dark most of them sleep */
  night: boolean;
  doing: Map<number, Doing>;
  /** the band: where each player stands, by creature id */
  stage: Map<number, number> | null;
  guyNext: number;
  guyX: number;
  /** Little Guy's front door */
  doorX: number;
}

export function startHome(w: World, o: { seed: number; width: number; night: boolean }) {
  w.land = new Land();
  w.terrain = [];
  const R = blankRun({ seed: o.seed });
  w.walk = R;
  w.props = startProps(w, []);
  w.props.dmg = startDamage(w, []);
  // one gentle, rolling stretch, flat at the door and in the middle where the band plays
  const a = -HOME.margin,
    b = o.width + HOME.margin;
  const n = Math.round((b - a) / LAND_STEP);
  const r = mulberry32(91);
  const p1 = r() * 6,
    p2 = r() * 6;
  const ys: number[] = [];
  for (let k = 0; k <= n; k++) {
    const x = a + k * LAND_STEP;
    ys.push(WALK.startY + HOME.swell * (F.sin(x / 190 + p1) * 0.6 + F.sin(x / 83 + p2) * 0.4) * Math.min(1, Math.max(0, (x - 230) / 200)));
  }
  w.land.spans.push({ x0: a, x1: a + n * LAND_STEP, ys });
  R.genX = b;
  w.x0 = HOME.pad;
  w.x1 = o.width - HOME.pad;
  w.gridX = -400;
  w.home = { width: o.width, hold: null, night: o.night, doing: new Map(), stage: null, guyNext: 3, guyX: HOME.doorX + 50, doorX: HOME.doorX };
  w.guy = spawnGuy(w, HOME.doorX + 50, WALK.startY);
  w.guy.facing = 1;
}

const mind = (w: World, cr: Creature, slot: number) => 0.5 + 0.5 * hashNoise(cr.seed, slot + Math.floor(w.t * 60), 21);

/** What next? Temper and the time of day lean on the choice. */
function choose(w: World, cr: Creature, c: { x: number; y: number }): Doing {
  const H = w.home!;
  const r = mind(w, cr, 1),
    q = mind(w, cr, 2);
  const lo = w.x0 + cr.stats.w / 2 + 10,
    hi = w.x1 - cr.stats.w / 2 - 10;
  const at = (x: number) => Math.max(lo, Math.min(hi, x));
  const others = w.creatures.filter((o) => o.alive && o !== cr);
  const pal = others.length ? others[Math.floor(q * others.length) % others.length] : null;
  const sleepy = cr.temper === 'sleepy' ? 0.2 : 0;
  const lively = cr.temper === 'jumpy' ? 0.14 : 0;
  if (r < (H.night ? 0.62 : 0.06) + sleepy) return { kind: 'nap', until: w.t + 9 + 12 * q, x: c.x, with: -1 };
  if (pal && r > 0.88 - lively && !H.night) {
    const px = w.centroid(pal).x;
    if (Math.abs(px - c.x) < 420) {
      const until = w.t + 3.5 + 3 * q;
      H.doing.set(pal.id, { kind: 'flee', until, x: 0, with: cr.id });
      return { kind: 'chase', until, x: 0, with: pal.id };
    }
  }
  if (pal && r > 0.7) return { kind: 'visit', until: w.t + 6 + 4 * q, x: at(w.centroid(pal).x + (c.x < w.centroid(pal).x ? -1 : 1) * (pal.stats.w + cr.stats.w) * 0.55), with: pal.id };
  // nobody likes standing in somebody else: the roomiest of three spots
  const space = (x: number) => others.reduce((m, o) => Math.min(m, Math.abs(w.centroid(o).x - x) - (o.stats.w + cr.stats.w) * 0.4), 400);
  if (r > 0.42 || space(c.x) < 0) {
    const spots = [q - 0.5, 0.5 - mind(w, cr, 4), mind(w, cr, 5) - 0.5].map((u) => at(c.x + u * 760));
    return { kind: 'stroll', until: w.t + 9, x: spots.sort((a, b) => space(b) - space(a))[0], with: -1 };
  }
  if (r > 0.24) return { kind: 'gaze', until: w.t + 2.5 + 2 * q, x: c.x, with: -1 };
  return { kind: 'rest', until: w.t + 3 + 5 * q, x: c.x, with: -1 };
}

export function planHome(w: World, cr: Creature, c: { x: number; y: number }) {
  const H = w.home!,
    b = cr.brain;
  b.halt = false;
  b.reachGuy = false;
  b.hasReach = false;
  b.targetBody = -1;
  b.plan = 'walk';
  if (w.t - cr.bornAt < 0.02) b.actAt = cr.bornAt + 0.4;
  if (H.hold?.cr === cr.id) {
    b.targetX = null;
    cr.face.surprise = Math.max(cr.face.surprise, 0.5);
    H.doing.delete(cr.id);
    return;
  }
  const spot = H.stage?.get(cr.id);
  if (spot !== undefined) {
    cr.push = 1.3;
    b.targetX = Math.abs(spot - c.x) < 12 ? c.x : spot;
    return;
  }
  let d = H.doing.get(cr.id);
  if (!d || w.t > d.until) H.doing.set(cr.id, (d = choose(w, cr, c)));
  let tx = d.x;
  cr.push += ((d.kind === 'chase' || d.kind === 'flee' ? 1.25 : HOME.stroll) - cr.push) * 0.1;
  if (d.kind === 'chase' || d.kind === 'flee') {
    const o = w.creatures[d.with];
    if (!o?.alive) d.until = 0;
    else {
      const ox = w.centroid(o).x;
      if (d.kind === 'chase') tx = ox;
      else {
        // run from it; turn round at the edge of the page
        const dir = c.x > ox ? 1 : -1;
        tx = c.x + dir * 300;
        if ((dir > 0 && c.x > w.x1 - cr.stats.w - 40) || (dir < 0 && c.x < w.x0 + cr.stats.w + 40)) {
          tx = c.x;
          if (Math.abs(ox - c.x) < 120 && grounded(w, cr) && w.t > cr.leapUntil) leap(w, cr, -dir * 260, 110);
        }
        cr.face.happy = Math.max(cr.face.happy, 0.4);
      }
      if (d.kind === 'chase' && Math.abs(ox - c.x) < (o.stats.w + cr.stats.w) * 0.4 && grounded(w, cr)) {
        // caught: a hop, and then something else
        d.until = 0;
        leap(w, cr, 0, 50);
        cr.face.happy = 1;
        w.emit({ type: 'tag', cr: cr.id, x: c.x, y: c.y, v: o.id });
      }
    }
  }
  if (Math.abs(tx - c.x) < 14) tx = c.x;
  if (d.kind === 'visit' && tx === c.x) {
    d.kind = 'rest';
    d.until = w.t + 3;
    w.emit({ type: 'chat', cr: cr.id, v: d.with, x: c.x, y: c.y });
  }
  b.targetX = tx;
  // knocked over or caught on itself: a hop sorts it out
  const v = cr.lastX === undefined ? 0 : Math.abs(c.x - cr.lastX) / WORLD.dt;
  cr.lastX = c.x;
  cr.pace += (v - cr.pace) * WALK.paceEase;
  const going = Math.abs(tx - c.x) > 60;
  cr.stallT = going && cr.pace < 14 && w.t > b.actAt + 0.3 ? cr.stallT + WORLD.dt : 0;
  if (cr.stallT > 1 && grounded(w, cr) && w.t > cr.leapUntil) {
    cr.stallT = 0;
    leap(w, cr, Math.sign(tx - c.x) * 90, 46);
  }
}

export function homeStep(w: World) {
  const H = w.home!,
    P = w.P,
    g = w.guy!;
  const h = WORLD.dt / WORLD.substeps;
  const hold = H.hold;
  if (hold) {
    const ids = hold.cr < 0 ? g.ids : w.creatures[hold.cr]?.alive ? w.creatures[hold.cr].ids : null;
    if (!ids) H.hold = null;
    else {
      const gx = P.x[hold.i],
        gy = P.y[hold.i];
      let vx = (hold.x - gx) * HOME.holdRate,
        vy = (hold.y - gy) * HOME.holdRate;
      const s = F.hypot(vx, vy);
      if (s > HOME.holdMax) (vx *= HOME.holdMax / s), (vy *= HOME.holdMax / s);
      for (const i of ids) {
        const d = F.hypot(P.x[i] - gx, P.y[i] - gy);
        const k = d < 30 ? 0.8 : 0.22;
        const cx = (P.x[i] - P.px[i]) / h,
          cy = (P.y[i] - P.py[i]) / h;
        P.px[i] = P.x[i] - (cx + (vx - cx) * k) * h;
        P.py[i] = P.y[i] - (cy + (vy - cy) * k) * h;
      }
      if (hold.cr >= 0) w.creatures[hold.cr].leapUntil = 0;
    }
  }
  // Little Guy potters about: to the door, to somebody, stands and looks
  if (g.alive) {
    const c = guyCentre(w, g);
    const ground = (P.flags[g.footL] | P.flags[g.footR]) & PF.GROUND;
    if (H.hold?.cr === -1) {
      g.walkTo = null;
      setMood(w, g, 'flail');
      H.guyNext = w.t + 2;
    } else if (w.t > H.guyNext && ground && !H.stage) {
      const r = 0.5 + 0.5 * hashNoise(7, Math.floor(w.t * 10), 31);
      const who = w.creatures.filter((q) => q.alive);
      H.guyNext = w.t + 5 + 5 * r;
      H.guyX = r < 0.35 || !who.length ? H.doorX + 40 + 30 * r : Math.max(H.doorX + 30, Math.min(w.x1 - 40, w.centroid(who[Math.floor(r * 97) % who.length]).x + (r < 0.7 ? -70 : 70)));
    }
    if (H.stage) H.guyX = H.doorX + 60;
    g.walkTo = ground && Math.abs(H.guyX - c.x) > 10 && H.hold?.cr !== -1 ? H.guyX : null;
    thinkGuy(w, g, null);
    if (c.y > WALK.startY + 400) for (const i of g.ids) P.py[i] = P.y[i] - 0; // (cannot fall: the ground has no holes)
  }
}

/** The band: a note makes its player hop. */
export function homeBeat(w: World, id: number, strength: number) {
  const cr = w.creatures[id];
  if (!cr?.alive) return;
  cr.face.squash = Math.max(cr.face.squash, 0.5 + 0.5 * strength);
  if (!grounded(w, cr) || w.home?.hold?.cr === id) return;
  const h = WORLD.dt / WORLD.substeps;
  const vy = HOME.beatVy * (0.55 + 0.75 * strength);
  for (const i of cr.ids) w.P.py[i] = w.P.y[i] + vy * h;
}
