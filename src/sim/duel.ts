// A dare (design.md §12): two doodles on a scrap of ground with nothing on either side. The
// challenger is waiting there; the player draws somebody, a bell, and they run at each other
// until one is over the edge. Meanwhile the Eraser nibbles at both ends of the scrap.
// Pure and deterministic, on the same ground and bodies as the Long Walk.
import * as F from './fmath';
import { BODY, DUEL, WALK, WORLD } from '../tuning';
import { CT } from './store';
import { Land, LAND_STEP } from './land';
import { startProps } from './props';
import { startDamage } from './damage';
import { hashNoise } from './rng';
import { setMood, spawnGuy, thinkGuy } from './littleguy';
import { blankRun, grounded, hopRange, leap } from './walk';
import type { Creature } from './creature';
import type { World } from './world';
import type { Pt } from './geom';

type Move = 'stalk' | 'windup' | 'charge' | 'back';

interface Fighter {
  move: Move;
  until: number;
  /** charges so far (seeds the next choice) */
  n: number;
}

export interface DuelRun {
  phase: 'wait' | 'ready' | 'fight' | 'over';
  /** when this phase began */
  at: number;
  /** the scrap they stand on */
  x0: number;
  x1: number;
  foe: number;
  /** team that is still standing, once it is over */
  winner: 0 | 1 | -1;
  fighters: Map<number, Fighter>;
  bonkAt: number;
  bonks: number;
  nextCrumb: number;
  gear: Gear | null;
}

export type GearKind = 'sword' | 'hat' | 'rock';
/** Something scribbled in the middle of the fight, for the player's own. */
export interface Gear {
  kind: GearKind;
  /** the lines themselves: a sword points along +x from its grip at 0,0; a hat stands on 0,0; a rock is centred */
  strokes: Pt[][];
  /** sword: its length; hat: its width; rock: its radius */
  size: number;
  owner: number;
  at: number;
  /** knocks it is still good for */
  uses: number;
  /** a rock in the air, or lying about */
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  /** a rock that has come to rest */
  down: boolean;
}

export interface Challenger {
  name: string;
  strokes: { x: number; y: number }[][];
  color: number;
}

export function startDuel(w: World, o: { seed: number; foe: Challenger }) {
  const D = DUEL;
  w.land = new Land();
  w.terrain = [];
  w.x0 = -1e9;
  w.x1 = 1e9;
  const R = blankRun({ seed: o.seed });
  w.walk = R;
  w.props = startProps(w, []);
  w.props.dmg = startDamage(w, []);
  const span = (x0: number, x1: number) => {
    const n = Math.round((x1 - x0) / LAND_STEP);
    const ys: number[] = [];
    for (let k = 0; k <= n; k++) ys.push(WALK.startY + 2.5 * hashNoise(k, Math.round(x0), 5));
    w.land!.spans.push({ x0, x1: x0 + n * LAND_STEP, ys });
  };
  const e = D.half + D.gap;
  span(-e - 1400, -e);
  span(-D.half, D.half);
  span(e, e + 1400);
  R.genX = e + 1400;
  R.genY = WALK.startY;
  w.gridX = -1000;
  w.guy = spawnGuy(w, -e - 34, WALK.startY);
  w.guy.facing = 1;
  w.duel = { phase: 'wait', at: 0, x0: -D.half, x1: D.half, foe: -1, winner: -1, fighters: new Map(), bonkAt: -9, bonks: 0, nextCrumb: 0, gear: null };
  const y = w.land.y(D.foeX);
  const cr = w.addStrokes(o.foe.strokes.map((s) => s.map((p, k) => ({ x: D.foeX + p.x, y: y - 7 + p.y, t: k * 0.01 }))), 1, o.foe.color, true)[0];
  if (!cr) return;
  cr.name = cr.firstName = o.foe.name;
  cr.team = 1;
  cr.bornAt = -20;
  for (const q of cr.rooms) q.bornAt = -20;
  w.duel.foe = cr.id;
}

const side = (w: World, cr: Creature) => (w.duel!.foe === cr.id || cr.team === 1 ? 1 : 0);
const alive = (w: World, team: number) => w.creatures.filter((c) => c.alive && !c.isPiece && side(w, c) === team);

export function planDuel(w: World, cr: Creature, c: { x: number; y: number }) {
  const D = w.duel!,
    b = cr.brain;
  b.halt = false;
  b.reachGuy = false;
  b.hasReach = false;
  b.targetBody = -1;
  b.plan = 'walk';
  if (w.t - cr.bornAt < 0.02) b.actAt = cr.bornAt + 0.3;
  const team = side(w, cr);
  const foes = alive(w, 1 - team);
  const foe = foes.length ? foes.reduce((a, o) => (Math.abs(w.centroid(o).x - c.x) < Math.abs(w.centroid(a).x - c.x) ? o : a)) : null;
  cr.push = 1.25;
  if (cr.isPiece) {
    // a lost leg hops about in the middle of it all
    b.targetX = c.x;
    return;
  }
  if (D.phase === 'wait' || D.phase === 'over' || !foe) {
    b.targetX = c.x;
    if (D.phase === 'wait') faceTo(cr, team ? -1 : 1);
    if (D.phase === 'over' && team === D.winner && grounded(w, cr) && w.t > cr.leapUntil + 0.25) {
      cr.face.happy = 1;
      leap(w, cr, 0, 46);
    }
    return;
  }
  const o = w.centroid(foe);
  const dir = o.x > c.x ? 1 : -1;
  const touch = (foe.stats.w + cr.stats.w) * 0.45;
  const gap = Math.abs(o.x - c.x) - touch;
  b.intentX = b.reachX = o.x;
  b.intentY = b.reachY = o.y;
  faceTo(cr, dir);
  if (D.phase === 'ready') {
    // walk to their marks
    const mark = team ? DUEL.foeX : -DUEL.foeX;
    b.targetX = Math.abs(mark - c.x) < 20 ? c.x : mark;
    return;
  }
  let f = D.fighters.get(cr.id);
  if (!f) D.fighters.set(cr.id, (f = { move: 'stalk', until: w.t + 0.1 + 0.25 * noise(w, cr, 0), n: 0 }));
  const ground = grounded(w, cr);
  const range = hopRange(cr) + 60;
  const other = D.fighters.get(foe.id);
  switch (f.move) {
    case 'stalk':
      b.targetX = gap > range * 0.8 ? o.x : gap < 40 ? c.x - dir * 120 : c.x;
      if (onEdge(D, c.x, cr) && dir * c.x < 0) b.targetX = c.x + dir * 200; // its back is to the drop
      if (w.t > f.until && ground && gap < range) {
        f.move = 'windup';
        f.until = w.t + DUEL.windup;
        cr.face.squash = 1;
        w.emit({ type: 'windup', cr: cr.id, x: c.x, y: c.y });
      } else if (other?.move === 'windup' && ground && gap < 260 && other.until - w.t < 0.08 && noise(w, cr, 3 + f.n + other.n * 7) < (cr.springs.length ? DUEL.dodgeSpring : DUEL.dodge)) {
        leap(w, cr, dir * 60, DUEL.dodgeUp); // straight up: let it run past
        f.until = w.t + 0.7;
      }
      break;
    case 'windup':
      b.targetX = c.x - dir * 30;
      if (w.t > f.until) {
        f.move = 'charge';
        f.n++;
        f.until = w.t + 0.75;
        const dx = Math.min(range * 1.1, Math.abs(o.x - c.x) + 60);
        leap(w, cr, dir * Math.max(170, dx), DUEL.chargeUp * (cr.springs.length ? 1.7 : 1), DUEL.chargeMax);
      }
      break;
    case 'charge':
      b.targetX = o.x + dir * 80;
      if (w.t > f.until) {
        f.move = 'back';
        f.until = w.t + 0.25;
      }
      break;
    case 'back':
      b.targetX = c.x;
      if (w.t > f.until) {
        f.move = 'stalk';
        const pace = cr.temper === 'jumpy' ? 0.55 : cr.temper === 'sleepy' ? 1.5 : 1;
        f.until = w.t + pace * (DUEL.restMin + DUEL.restVar * noise(w, cr, f.n));
      }
      break;
  }
}

const noise = (w: World, cr: Creature, k: number) => 0.5 + 0.5 * hashNoise(cr.seed + (w.walk!.def.seed % 9973), k, cr.team + 3);
const onEdge = (D: DuelRun, x: number, cr: Creature) => x - D.x0 < cr.stats.w * 0.7 || D.x1 - x < cr.stats.w * 0.7;
const faceTo = (cr: Creature, dir: number) => {
  cr.brain.dir = dir;
};

function motion(w: World, cr: Creature) {
  const P = w.P,
    h = WORLD.dt / WORLD.substeps;
  let vx = 0,
    vy = 0,
    m = 0;
  for (const i of cr.ids) {
    const k = P.im[i] > 0 ? 1 / P.im[i] : 0;
    vx += (P.x[i] - P.px[i]) * k;
    vy += (P.y[i] - P.py[i]) * k;
    m += k;
  }
  return { vx: vx / m / h, vy: vy / m / h, m };
}

/** What a quick scribble is good for: a stick is a sword, a ring is a hat, a knot is a rock. */
export function gearKind(strokes: Pt[][]): GearKind {
  let L = 0,
    x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const s of strokes)
    s.forEach((p, k) => {
      (x0 = Math.min(x0, p.x)), (x1 = Math.max(x1, p.x)), (y0 = Math.min(y0, p.y)), (y1 = Math.max(y1, p.y));
      if (k) L += F.hypot(p.x - s[k - 1].x, p.y - s[k - 1].y);
    });
  const d = Math.max(1, F.hypot(x1 - x0, y1 - y0));
  const long = strokes.reduce((a, s) => (s.length > a.length ? s : a));
  const ends = F.hypot(long[0].x - long[long.length - 1].x, long[0].y - long[long.length - 1].y);
  if (L > d * 4.2) return 'rock';
  if (L > d * 1.9 || (L > d * 1.5 && ends < d * 0.45)) return 'hat';
  return 'sword';
}

/** Hand the player's fighter what was just scribbled. */
export function arm(w: World, strokes: Pt[][]): GearKind | null {
  const D = w.duel!;
  const me = alive(w, 0)[0];
  if (!me || D.phase !== 'fight' || !strokes.some((s) => s.length > 1)) return null;
  const kind = gearKind(strokes);
  const all = strokes.flat();
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const p of all) (x0 = Math.min(x0, p.x)), (x1 = Math.max(x1, p.x)), (y0 = Math.min(y0, p.y)), (y1 = Math.max(y1, p.y));
  let map: (p: Pt) => Pt, size: number;
  if (kind === 'sword') {
    // the lower or nearer end is the grip
    const s = strokes.reduce((a, q) => (q.length > a.length ? q : a));
    let a = s[0],
      b = s[s.length - 1];
    if (a.y + a.x * -0.6 < b.y + b.x * -0.6) [a, b] = [b, a];
    const l = Math.max(1, F.hypot(b.x - a.x, b.y - a.y));
    size = Math.max(DUEL.swordMin, Math.min(DUEL.swordMax, l));
    const k = size / l,
      c = (b.x - a.x) / l,
      n = (b.y - a.y) / l;
    map = (p) => ({ x: ((p.x - a.x) * c + (p.y - a.y) * n) * k, y: (-(p.x - a.x) * n + (p.y - a.y) * c) * k });
  } else {
    const wide = Math.max(1, x1 - x0),
      tall = Math.max(1, y1 - y0);
    size = kind === 'hat' ? wide : Math.max(DUEL.rockMin, Math.min(DUEL.rockMax, Math.max(wide, tall) / 2));
    const k = kind === 'hat' ? 1 : size / (Math.max(wide, tall) / 2);
    const cx = (x0 + x1) / 2,
      cy = kind === 'hat' ? y1 : (y0 + y1) / 2;
    map = (p) => ({ x: (p.x - cx) * k, y: (p.y - cy) * k });
  }
  const c = w.centroid(me);
  const foe = alive(w, 1)[0];
  const to = foe ? w.centroid(foe) : { x: c.x + 200, y: c.y };
  // a rock leaves on a high arc that comes down on the other one
  const T = DUEL.rockT;
  const y = c.y - me.stats.h / 2 - 30;
  D.gear = {
    kind,
    size,
    strokes: strokes.map((s) => s.map(map)),
    owner: me.id,
    at: w.t,
    uses: DUEL.gearUses[kind],
    x: c.x,
    y,
    vx: (to.x - c.x) / T,
    vy: (to.y - y - 0.5 * w.gravity * T * T) / T,
    spin: 0,
    down: false,
  };
  me.face.happy = 1.5;
  // whoever just drew it goes first; the other one has to look at it for a moment
  D.fighters.set(me.id, { move: 'stalk', until: w.t + (kind === 'rock' ? DUEL.rockT + 0.25 : 0.1), n: D.fighters.get(me.id)?.n ?? 0 });
  if (foe) {
    D.fighters.set(foe.id, { move: 'back', until: w.t + DUEL.gawp, n: D.fighters.get(foe.id)?.n ?? 0 });
    foe.face.surprise = 1;
  }
  w.emit({ type: 'arm', text: kind, cr: me.id, x: c.x, y });
  return kind;
}

/** The rock flies, lands on somebody, and lies there. */
function stepRock(w: World, D: DuelRun, G: Gear) {
  if (G.down) return;
  const h = WORLD.dt;
  G.vy += w.gravity * h;
  G.x += G.vx * h;
  G.y += G.vy * h;
  G.spin += (G.vx * h) / 40;
  const foe = alive(w, 1)[0];
  if (foe && G.uses) {
    const P = w.P;
    const near = foe.ids.find((i) => F.hypot(P.x[i] - G.x, P.y[i] - G.y) < G.size + BODY.radius * 2);
    if (near !== undefined) {
      const dir = foe && w.centroid(foe).x >= 0 ? 1 : -1;
      G.uses = 0;
      G.vx *= -0.25;
      G.vy = -330;
      const s = DUEL.rockHit * (0.7 + 0.3 * (G.size / DUEL.rockMax));
      shove(w, foe, dir * s, -s * 0.5);
      foe.leapUntil = w.t + 0.35;
      foe.face.dizzy = DUEL.rockDizzy;
      // it needs a moment to find out which way is up
      D.fighters.set(foe.id, { move: 'back', until: w.t + DUEL.rockDizzy, n: D.fighters.get(foe.id)?.n ?? 0 });
      foe.face.surprise = 1;
      D.bonks++;
      D.bonkAt = w.t;
      w.emit({ type: 'bonk', x: G.x, y: G.y, v: 950, cr: foe.id });
      return;
    }
  }
  if (G.y > w.land!.floor(G.x) - G.size && G.vy > 0) {
    G.uses = 0;
    G.down = true;
    w.emit({ type: 'thud', x: G.x, y: G.y });
  } else if (G.y > WALK.startY + 600) (G.uses = 0), (G.down = true);
}

/** Where two bodies touch, or null. */
function contact(w: World, a: Creature, b: Creature): { x: number; y: number } | null {
  const P = w.P;
  const r = BODY.radius * 2 * DUEL.reach;
  let best = r * r,
    x = NaN,
    y = 0;
  for (const i of a.ids)
    for (const j of b.ids) {
      const dx = P.x[i] - P.x[j],
        dy = P.y[i] - P.y[j];
      const d = dx * dx + dy * dy;
      if (d < best) (best = d), (x = (P.x[i] + P.x[j]) / 2), (y = (P.y[i] + P.y[j]) / 2);
    }
  if (isNaN(x)) {
    // the point of a sword reaches further than its owner
    const G = w.duel!.gear;
    if (G?.kind === 'sword' && G.uses && G.owner === a.id) {
      const c = w.centroid(a),
        dir = w.centroid(b).x > c.x ? 1 : -1;
      const tx = c.x + dir * (a.stats.w * 0.35 + G.size * 0.9);
      for (const j of b.ids) if ((P.x[j] - tx) * dir < 8 && Math.abs(P.y[j] - c.y) < 70) return { x: P.x[j], y: P.y[j] };
    }
    return null;
  }
  return { x, y };
}

function shove(w: World, cr: Creature, vx: number, vy: number) {
  const P = w.P,
    h = WORLD.dt / WORLD.substeps;
  for (const i of cr.ids) (P.px[i] -= vx * h), (P.py[i] -= vy * h);
}

export function duelStep(w: World) {
  const D = w.duel!,
    g = w.guy!,
    R = w.walk!;
  const phase = (p: DuelRun['phase']) => ((D.phase = p), (D.at = w.t));
  const mine = alive(w, 0),
    theirs = alive(w, 1);
  if (g.alive) {
    g.walkTo = null;
    thinkGuy(w, g, null);
    if (D.phase === 'fight') setMood(w, g, 'happy');
  }
  if (D.phase === 'wait' && mine.length) phase('ready');
  if (D.phase === 'ready' && w.t - D.at > DUEL.ready) {
    phase('fight');
    D.nextCrumb = w.t + DUEL.crumbAfter;
    w.emit({ type: 'bell', x: g.alive ? w.P.x[g.ids[0]] : 0, y: WALK.startY - 60 });
  }
  if (D.phase === 'fight') {
    const power = 1 + DUEL.heat * (w.t - D.at);
    for (const a of mine)
      for (const b of theirs) {
        const at = contact(w, a, b);
        if (!at) continue;
        const A = motion(w, a),
          B = motion(w, b);
        const dir = w.centroid(b).x > w.centroid(a).x ? 1 : -1;
        const closing = (A.vx - B.vx) * dir;
        if (closing > DUEL.bonkMin && w.t - D.bonkAt > DUEL.bonkEvery) {
          D.bonkAt = w.t;
          D.bonks++;
          const s = Math.min(DUEL.bonkMax, closing) * DUEL.bounce * power;
          let da = (s * B.m) / (A.m + B.m),
            db = (s * A.m) / (A.m + B.m);
          const G = D.gear;
          if (G?.uses && G.owner === a.id && G.kind !== 'rock') {
            if (G.kind === 'sword') (db *= DUEL.swordHit), (da *= DUEL.swordParry);
            else (da *= DUEL.hatSaves), (db *= DUEL.hatHit);
            if (!--G.uses) w.emit({ type: 'gearOver', text: G.kind, x: at.x, y: at.y });
          }
          shove(w, a, -dir * da, -DUEL.lift * da);
          shove(w, b, dir * db, -DUEL.lift * db);
          for (const [c, k] of [[a, da], [b, db]] as const) {
            c.leapUntil = w.t + 0.3;
            c.face.squash = 1;
            c.face.surprise = 1;
            if (k > 300) c.face.dizzy = Math.max(c.face.dizzy, 0.7);
          }
          // the one that took it worse may lose something
          const hurt = da > db ? a : b;
          if (Math.max(da, db) > DUEL.snapAt) snap(w, hurt, at);
          w.emit({ type: 'bonk', x: at.x, y: at.y, v: s, cr: hurt.id });
        }
        // nobody stands inside anybody
        const inside = (a.stats.w + b.stats.w) * 0.3 - Math.abs(w.centroid(a).x - w.centroid(b).x);
        if (inside > 0) {
          const u = Math.min(1, inside / 40) * DUEL.part;
          shove(w, a, (-dir * u * B.m) / (A.m + B.m), 0);
          shove(w, b, (dir * u * A.m) / (A.m + B.m), 0);
        }
      }
    if (D.gear?.kind === 'rock') stepRock(w, D, D.gear);
    // the ends of the scrap are rubbed out, a bit at a time
    if (w.t > D.nextCrumb && D.x1 - D.x0 > DUEL.minWidth) {
      D.nextCrumb = w.t + DUEL.crumbEvery;
      const s = w.land!.spans.find((q) => q.x0 <= 0 && q.x1 > 0);
      if (s && s.ys.length > 4) {
        s.ys.shift();
        s.ys.pop();
        s.x0 += LAND_STEP;
        s.x1 -= LAND_STEP;
        D.x0 = s.x0;
        D.x1 = s.x1;
        w.emit({ type: 'crumble', x: s.x0, y: WALK.startY });
        w.emit({ type: 'crumble', x: s.x1, y: WALK.startY });
      }
    }
    for (const cr of [...mine, ...theirs]) {
      const c = w.centroid(cr);
      if (c.y < WALK.startY + DUEL.outDepth) continue;
      w.emit({ type: 'out', cr: cr.id, x: c.x, y: c.y });
      cr.isPiece = true; // out of it
    }
    const a = alive(w, 0).length,
      b = alive(w, 1).length;
    if (!a || !b) {
      D.winner = a || !b ? 0 : 1; // both at once: the player had the nerve to draw it
      phase('over');
      R.overAt = w.t;
      R.cause = 'out';
      w.emit({ type: 'duelOver', v: D.winner });
      if (g.alive) setMood(w, g, 'happy');
    }
  }
}

/** A hard knock breaks the weakest join near it. */
function snap(w: World, cr: Creature, at: { x: number; y: number }) {
  const P = w.P,
    C = w.C;
  let best = -1,
    bd = DUEL.snapNear;
  for (const l of cr.limbs) {
    const i = l.root;
    const d = F.hypot(P.x[i] - at.x, P.y[i] - at.y);
    if (d < bd) (bd = d), (best = i);
  }
  if (best < 0) return;
  for (const c of cr.cons) if (!C.dead[c] && (C.type[c] === CT.LINK || C.type[c] === CT.WELD) && (C.a[c] === best || C.b[c] === best)) return w.cut(c, 'bonk');
}
