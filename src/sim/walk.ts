// The Long Walk (design.md §12): Little Guy goes home across one endless page. Whatever the
// player draws carries him; the ground is laid ahead in beats (a gap, a bomb, a caged doodle)
// and the Eraser rubs the world out behind. Pure and deterministic: the same seed is the same
// walk for everyone, and a run replays from its strokes.
import * as F from './fmath';
import { ACT, BODY, BRAIN, GUY, HAZ, LEVEL, WALK, WATER, WORLD } from '../tuning';
import { CT, PF } from './store';
import { Land, LAND_STEP, type Deck } from './land';
import { mulberry32, type Rng } from './rng';
import { spawnEntity } from './hazards';
import { startProps } from './props';
import { startDamage } from './damage';
import { dismount, guyCentre, killGuy, setMood, spawnGuy, thinkGuy, type Guy } from './littleguy';
import { stepBig, type Big, type BigKind } from './big';
import { homeStep, planHome } from './home';
import { duelStep, planDuel } from './duel';
import type { Pt } from './geom';
import type { Creature } from './creature';
import type { Body, World } from './world';

export type HurdleKind = 'hole' | 'cliff' | 'spikes' | 'pond' | 'bombs' | 'boulder' | 'snips' | 'cage' | 'wind' | 'smudgers' | 'stamp' | 'drop';

export interface Hurdle {
  id: number;
  kind: HurdleKind;
  /** where it blocks the way (px); cliffs: x0 = x1 = the face */
  x0: number;
  x1: number;
  /** ground height before it, and after */
  y0: number;
  y1: number;
  /** when it went off (bombs dropped, boulder loose), -1 before */
  firedAt: number;
  /** first time a carrier had to stop at it */
  stopAt: number;
  passed: boolean;
  /** somebody lay down across it */
  bridged: boolean;
  /** he is on the far side */
  over: boolean;
}

export interface Pickup {
  id: number;
  kind: 'ink' | 'crayon';
  x: number;
  y: number;
  taken: number; // time, -1 not yet
  /** still coming down from the sky, to this height */
  to?: number;
  /** hung from a balloon, out of reach of anybody small */
  high?: boolean;
}

export interface Sign {
  x: number;
  y: number;
  kind: 'metres' | 'home' | 'best' | 'grave';
  text: string;
}

export interface Friend {
  name: string;
  strokes: { x: number; y: number }[][];
  color: number;
}

export interface WalkDef {
  seed: number;
  /** doodles that may be found in cages along the way */
  friends?: Friend[];
  /** the very first walk: gentle, scripted beats */
  first?: boolean;
  /** where earlier walks of today's page ended */
  graves?: { metres: number; text: string }[];
  best?: number;
  /** the first beats, in order (otherwise the usual opening) */
  opening?: HurdleKind[];
  /** the big surprises of this walk, in order (none: nothing big happens) */
  bigs?: BigKind[];
}

export interface Beat {
  kind: HurdleKind;
  /** hidden before this many metres */
  from: number;
  weight: number;
}

/** The pool the walk draws from (after the scripted opening). */
export const BEATS: Beat[] = [
  { kind: 'hole', from: 0, weight: 3 },
  { kind: 'cliff', from: 30, weight: 2.2 },
  { kind: 'drop', from: 30, weight: 1 },
  { kind: 'bombs', from: 30, weight: 2.4 },
  { kind: 'boulder', from: 60, weight: 2 },
  { kind: 'snips', from: 90, weight: 2.4 },
  { kind: 'spikes', from: 110, weight: 1.6 },
  { kind: 'pond', from: 70, weight: 1.8 },
  { kind: 'wind', from: 150, weight: 1.3 },
  { kind: 'smudgers', from: 130, weight: 1.5 },
  { kind: 'stamp', from: 170, weight: 1.6 },
  { kind: 'cage', from: 40, weight: 1.2 },
];
/** How later walks may begin, so that no two feel the same. */
export const OPENINGS: HurdleKind[][] = [['hole'], ['hole', 'cage'], ['drop', 'hole'], ['cliff', 'hole'], ['hole', 'bombs'], ['hole', 'cliff']];
const OPENING: HurdleKind[] = ['hole', 'cage', 'bombs', 'hole', 'cliff', 'boulder'];

export interface WalkRun {
  def: WalkDef;
  rng: Rng;
  startX: number;
  /** ground laid so far */
  genX: number;
  genY: number;
  beats: number;
  recent: HurdleKind[];
  hurdles: Hurdle[];
  pickups: Pickup[];
  signs: Sign[];
  nextSign: number;
  friendAt: number;
  eraser: { x: number; v: number; awakeAt: number };
  /** furthest he got, px */
  far: number;
  ink: number;
  /** the hurdle the party is stuck at right now */
  stuck: Hurdle | null;
  stuckT: number;
  carrier: number;
  /** creature ids of rescued doodles → index into def.friends */
  rescued: Map<number, number>;
  overAt: number;
  cause: string;
  /** the party is in a good mood and quicker for it until this time */
  boostUntil: number;
  /** things crossed in a row without even stopping */
  flow: number;
  /** last-second jumps so far */
  gasps: number;
  /** the one he just got off because there was too little of it left */
  spent: number;
  /** where he last had to dig out a spare stub: hurdle id, -2 for nobody left */
  stubAt: number;
  /** everybody jumps for joy (or sneezes) then, -1 never */
  hopAt: number;
  /** the big thing happening to the page right now */
  big: Big | null;
  bigs: number;
  /** metres before the next one */
  bigNext: number;
  /** the Eraser is out of the picture until then */
  awayUntil: number;
  /** he rode somebody a step ago; the Eraser is being kind until then */
  rode: boolean;
  mercyUntil: number;
  savedAt: number; // second wind: untouchable until shortly after this
  seen: number;
  log: { t: number; type: string; m: number; cr?: number; text?: string }[];
}

export const metres = (w: World) => Math.max(0, Math.floor((w.walk!.far - w.walk!.startX) / WALK.metre));

/** A run before anything is laid. */
export function blankRun(def: WalkDef): WalkRun {
  return {
    def,
    rng: mulberry32(def.seed >>> 0 || 1),
    startX: 0,
    genX: -900,
    genY: WALK.startY,
    beats: 0,
    recent: [],
    hurdles: [],
    pickups: [],
    signs: [],
    nextSign: 50,
    friendAt: 0,
    eraser: { x: -WALK.eraserStart, v: 0, awakeAt: -1 },
    far: 0,
    ink: WALK.inkStart,
    stuck: null,
    stuckT: 0,
    carrier: -1,
    rescued: new Map(),
    overAt: -1,
    cause: '',
    boostUntil: -9,
    flow: 0,
    gasps: 0,
    spent: -1,
    stubAt: -1,
    hopAt: -1,
    big: null,
    bigs: 0,
    bigNext: WALK.bigFirst + ((def.seed >>> 3) % 50),
    awayUntil: -9,
    rode: false,
    mercyUntil: -99,
    savedAt: -99,
    seen: 0,
    log: [],
  };
}

export function startWalk(w: World, def: WalkDef) {
  w.land = new Land();
  w.terrain = [];
  w.x0 = -1e9;
  w.x1 = 1e9;
  const R = blankRun(def);
  w.walk = R;
  w.props = startProps(w, []);
  w.props.dmg = startDamage(w, []);
  ground(w, 900 + 460, () => 0);
  w.guy = spawnGuy(w, 0, WALK.startY);
  w.guy.facing = 1;
  lay(w, 1600);
}

// ------------------------------------------------------------------- laying ground

/** Add a stretch of ground of (at least) this length; `dy(u)` is its height change at u = 0..1. */
function ground(w: World, len: number, dy: (u: number) => number) {
  const R = w.walk!;
  const n = Math.max(1, Math.round(len / LAND_STEP));
  const ys: number[] = [];
  for (let k = 0; k <= n; k++) ys.push(R.genY + dy(k / n));
  w.land!.spans.push({ x0: R.genX, x1: R.genX + n * LAND_STEP, ys });
  R.genX += n * LAND_STEP;
  R.genY = ys[n];
}

const smooth = (u: number) => u * u * (3 - 2 * u);

/** Easy going between two beats: a hill or a dip, sometimes with a bottle of ink over it. */
function rest(w: World, len: number, bottle: boolean) {
  const R = w.walk!;
  const r = R.rng;
  // drift back toward the starting height so the page never climbs away
  const drift = Math.max(-60, Math.min(60, (WALK.startY - R.genY) * 0.35));
  const swell = (r() - 0.5) * 70;
  const x0 = R.genX;
  ground(w, len, (u) => drift * smooth(u) + swell * F.sin(Math.PI * u));
  if (bottle) {
    const x = x0 + len * (0.35 + 0.3 * r());
    R.pickups.push({ id: R.pickups.length, kind: 'ink', x, y: w.land!.y(x) - 80 - r() * 70, taken: -1 });
  }
}

function hurdle(R: WalkRun, kind: HurdleKind, x0: number, x1: number, y0: number, y1: number): Hurdle {
  const h: Hurdle = { id: R.hurdles.length, kind, x0, x1, y0, y1, firedAt: -1, stopAt: -1, passed: false, bridged: false, over: false };
  R.hurdles.push(h);
  return h;
}

function pickBeat(R: WalkRun): HurdleKind {
  const first = R.def.opening ?? OPENING;
  if (R.beats < first.length) return first[R.beats];
  const m = R.genX / WALK.metre;
  const pool = BEATS.filter((b) => m >= b.from && !R.recent.includes(b.kind) && (b.kind !== 'cage' || !!R.def.friends?.length));
  if (!pool.length) return 'hole'; // close to the start there may be nothing else yet
  let sum = 0;
  for (const b of pool) sum += b.weight;
  let t = R.rng() * sum;
  for (const b of pool) if ((t -= b.weight) <= 0) return b.kind;
  return pool[pool.length - 1].kind;
}

/** Lay beats until the ground reaches x. */
export function lay(w: World, x: number) {
  const R = w.walk!;
  const r = R.rng;
  while (R.genX < x) {
    const m = R.genX / WALK.metre;
    const d = Math.min(1, m / 900); // difficulty
    let kind = pickBeat(R);
    if (kind === 'cage' && !R.def.friends?.length) kind = 'hole';
    R.recent.push(kind);
    if (R.recent.length > 3) R.recent.shift();
    const n = R.beats++;
    const x0 = R.genX,
      y0 = R.genY;
    if (kind === 'hole') {
      // the first one anyone can jump; the next needs someone to lie down across it
      const width = n === 0 ? 80 : n < 5 ? 200 : 130 + r() * (150 + 120 * d);
      const W20 = Math.round(width / LAND_STEP) * LAND_STEP;
      R.genX += W20;
      const y1 = y0 + (n < 5 ? 0 : (r() - 0.5) * 60);
      R.genY = y1;
      hurdle(R, 'hole', x0, x0 + W20, y0, y1);
      ground(w, 160, () => 0);
    } else if (kind === 'cliff') {
      const hgt = n < 6 ? 100 : 70 + r() * (90 + 90 * d);
      R.genY = y0 - hgt;
      hurdle(R, 'cliff', x0, x0, y0, y0 - hgt);
      ground(w, 200, () => 0);
    } else if (kind === 'drop') {
      const hgt = 80 + r() * 110;
      R.genY = y0 + hgt;
      hurdle(R, 'drop', x0, x0, y0, y0 + hgt);
      ground(w, 200, () => 0);
    } else if (kind === 'spikes') {
      const width = Math.round((70 + r() * (70 + 60 * d)) / LAND_STEP) * LAND_STEP;
      ground(w, width, () => 0);
      hurdle(R, 'spikes', x0, x0 + width, y0, y0);
      ground(w, 160, () => 0);
    } else if (kind === 'pond') {
      const width = 300 + r() * (160 + 160 * d),
        deep = 120 + r() * 70;
      ground(w, width, (u) => deep * Math.min(1, F.sin(Math.PI * u) * 1.7));
      R.genY = y0;
      hurdle(R, 'pond', x0, R.genX, y0, y0);
      w.props!.pools.push({ prop: { type: 'water', x0: x0 + 6, x1: R.genX - 6, y: y0 + 16 }, y: y0 + 16 });
      ground(w, 160, () => 0);
    } else if (kind === 'boulder') {
      const up = 90 + r() * 50;
      ground(w, 420, (u) => -up * smooth(u));
      ground(w, 120, () => 0);
      const h = hurdle(R, 'boulder', x0, R.genX, y0, R.genY);
      const rad = 32 + r() * (10 + 16 * d);
      const b = spawnEntity(w, { type: 'boulder', x: R.genX - 70, y: R.genY - rad - 1, r: rad, m: rad * 2, at: 1e9 })!;
      b.data.hurdle = h.id;
      ground(w, 160, (u) => up * 0.5 * smooth(u));
    } else if (kind === 'bombs' || kind === 'snips' || kind === 'smudgers') {
      ground(w, 420, (u) => 24 * F.sin(Math.PI * 2 * u));
      hurdle(R, kind, x0, R.genX, y0, R.genY);
    } else if (kind === 'wind') {
      ground(w, 640, (u) => -30 * F.sin(Math.PI * u));
      hurdle(R, 'wind', x0, R.genX, y0, R.genY);
      w.props!.defs.push({ type: 'wind', x0, y0: y0 - 900, x1: R.genX, y1: y0 + 200, force: -(520 + 700 * d + r() * 300), at: 0 });
    } else if (kind === 'stamp') {
      ground(w, 260, () => 0);
      const h = hurdle(R, 'stamp', x0 + 70, x0 + 190, y0, y0);
      w.addBody({ kind: 'stamp', x: x0 + 130, y: y0 - 330, r: 0, hw: 60, hh: 34, m: 1e6, data: { kin: 1, ghost: 1, top: y0 - 330, base: y0 - 34, hurdle: h.id, at: r() * WALK.stampEvery, down: 0 } });
      ground(w, 120, () => 0);
    } else if (kind === 'cage') {
      ground(w, 260, () => 0);
      const h = hurdle(R, 'cage', x0 + 130, x0 + 190, y0, y0);
      const f = R.friendAt++ % Math.max(1, R.def.friends?.length ?? 1);
      w.addBody({ kind: 'cage', x: x0 + 160, y: y0 - 46, r: 0, hw: 44, hh: 46, m: 1e6, data: { kin: 1, ghost: 1, hurdle: h.id, friend: f, at: 0 } });
    }
    const gap = (n < 6 ? 330 : 300 - 130 * d) + r() * 120;
    rest(w, gap, n % 3 === 1 || r() < 0.22);
    // a crayon to find, once in a while
    if (n > 2 && r() < WALK.highOdds) {
      const x = R.genX - gap * 0.5;
      const y = w.land!.y(x);
      if (isFinite(y)) R.pickups.push({ id: R.pickups.length, kind: 'crayon', x, y: y - WALK.highMin - r() * WALK.highVar, taken: -1, high: true });
    } else if (n > 6 && r() < 0.09) R.pickups.push({ id: R.pickups.length, kind: 'crayon', x: R.genX - 60, y: R.genY - 60, taken: -1 });
    while (R.genX - R.startX > R.nextSign * WALK.metre) {
      const sx = R.startX + R.nextSign * WALK.metre;
      const y = w.land!.y(sx);
      if (isFinite(y)) R.signs.push({ x: sx, y, kind: 'metres', text: `${R.nextSign}` });
      R.nextSign += 50;
    }
  }
}

// ----------------------------------------------------------------------- reading ahead

/** What stops a body of this creature's build in the next stretch, if anything. */
interface Ahead {
  kind: 'hole' | 'wall' | 'spikes' | 'pond';
  /** where it starts and ends */
  x0: number;
  x1: number;
  /** cliff height */
  h: number;
  hurdle: Hurdle | null;
}

const front = (w: World, cr: Creature) => {
  const P = w.P;
  const feet = cr.limbs.filter((l) => l.foot);
  let f = -Infinity,
    b = Infinity,
    low = -Infinity,
    top = Infinity;
  for (const i of cr.ids) {
    if (P.y[i] > low) low = P.y[i];
    if (P.y[i] < top) top = P.y[i];
  }
  const near = feet.length ? feet.map((l) => l.tip) : cr.ids.filter((i) => P.y[i] > low - 24);
  for (const i of near) (f = Math.max(f, P.x[i])), (b = Math.min(b, P.x[i]));
  return { f, b, low, top };
};

function lookAhead(w: World, cr: Creature, f: number, low: number, reach: number): Ahead | null {
  const L = w.land!,
    R = w.walk!;
  let y = Math.min(low, L.floor(f, cr.id));
  if (!isFinite(y) || Math.abs(y - low) > 80) y = low;
  for (let d = 4; d <= reach; d += 8) {
    const x = f + d;
    const deck = L.deckY(x, cr.id);
    const t = L.floor(x, cr.id);
    if (t > y + 70) {
      const h = R.hurdles.find((q) => q.kind === 'hole' && x > q.x0 - 30 && x < q.x1 + 10) ?? null;
      if (!h) {
        if (isFinite(t)) {
          y = t; // a drop: just go
          continue;
        }
        return { kind: 'hole', x0: x, x1: x + 100, h: 0, hurdle: null };
      }
      return { kind: 'hole', x0: h.x0, x1: h.x1, h: 0, hurdle: h };
    }
    if (t < y - 30) return { kind: 'wall', x0: x, x1: x, h: y - t, hurdle: R.hurdles.find((q) => q.kind === 'cliff' && Math.abs(q.x0 - x) < 24) ?? null };
    if (!isFinite(deck)) {
      const s = R.hurdles.find((q) => (q.kind === 'spikes' || q.kind === 'pond') && x > q.x0 && x < q.x1);
      if (s) return { kind: s.kind as 'spikes' | 'pond', x0: s.x0, x1: s.x1, h: 0, hurdle: s };
    }
    y = t;
  }
  // a head or a belly gets to a wall before the feet do
  const wall = R.hurdles.find((q) => q.kind === 'cliff' && q.x0 > f && q.x0 - f < 420);
  if (wall && !isFinite(L.deckY(wall.x0 - 6, cr.id)))
    for (const i of cr.ids) if (w.P.x[i] > wall.x0 - 14 && w.P.y[i] > wall.y1 + 4) return { kind: 'wall', x0: wall.x0, x1: wall.x0, h: Math.max(low, wall.y0) - wall.y1, hurdle: wall };
  return null;
}

const springy = (cr: Creature) => cr.springs.some((s) => s.leg);

/** The widest gap this body leaps, from its legs, size and springs. */
export function hopRange(cr: Creature): number {
  const s = cr.stats;
  let r = WALK.hopBase + WALK.hopLeg * Math.min(160, s.legLen) + WALK.hopSize * Math.min(400, s.size);
  if (cr.lumps.length) r *= WALK.hopHeavy;
  if (springy(cr)) r *= WALK.hopSpring;
  return Math.min(WALK.hopMax, r);
}

/** The tallest cliff it gets up by itself. */
export function hopHeight(cr: Creature): number {
  const s = cr.stats;
  let r = WALK.climbBase + WALK.climbLeg * Math.min(160, s.legLen) + WALK.climbSize * Math.min(400, s.h);
  if (springy(cr)) r *= WALK.climbSpring;
  return Math.min(WALK.climbMax, r);
}

const floats = (cr: Creature) => {
  let a = 0;
  for (const l of cr.loops) a += l.area;
  for (const r of cr.rooms) a = Math.max(a, r.area);
  return a > 26 * cr.stats.mass;
};

/** Launch the whole body (and whoever rides it) into a leap: `dx` px across, `up` px high. */
export function leap(w: World, cr: Creature, dx: number, up: number, cap = 900) {
  const P = w.P,
    g = w.guy;
  const h = WORLD.dt / WORLD.substeps;
  const vy = Math.sqrt(2 * w.gravity * Math.max(20, up));
  const T = (2 * vy) / w.gravity;
  const vx = Math.max(-cap, Math.min(cap, dx / T));
  const all = g?.alive && (g.ride === cr.id || g.heldBy === cr.id) ? [...cr.ids, ...g.ids] : cr.ids;
  for (const i of all) {
    P.px[i] = P.x[i] - vx * h;
    P.py[i] = P.y[i] + vy * h;
  }
  cr.leapUntil = w.t + T * 1.05;
  cr.leapVx = vx;
  cr.face.squash = 1;
  if (g?.alive && g.ride === cr.id) (g.rideAt = w.t), (g.climbFor = T + 0.35);
  w.emit({ type: 'leap', cr: cr.id, x: P.x[cr.head.ids[0]], y: P.y[cr.head.ids[0]], v: Math.abs(dx) });
}

// ------------------------------------------------------------------------- the brain

/** One creature's plan for this step of the walk. */
export function planWalk(w: World, cr: Creature, c: { x: number; y: number }) {
  if (w.home) return planHome(w, cr, c);
  if (w.duel) return planDuel(w, cr, c);
  const R = w.walk!,
    b = cr.brain,
    f = cr.face,
    g = w.guy!;
  const age = w.t - cr.bornAt;
  b.halt = false;
  b.reachGuy = false;
  b.hasReach = false;
  b.targetBody = -1;
  if (age < 0.02) b.actAt = cr.bornAt + (cr.isPiece ? 0.35 : 0.5);
  if (cr.bridge) return holdBridge(w, cr);
  if (!cr.isPiece && age < 0.5 && tryBridge(w, cr)) return;
  if (cr.aboard) {
    b.plan = 'ride';
    b.targetX = null;
    return;
  }
  const mine = g.alive && (g.ride === cr.id || g.heldBy === cr.id);
  const { f: fx, b: bx, low, top } = front(w, cr);
  b.plan = 'walk';
  let tx = c.x + 600;
  if (!g.alive || R.overAt >= 0) {
    // it is over: stop, look at where he was, and be sorry
    b.targetX = c.x;
    f.happy = 0;
    return;
  }
  const gc = guyCentre(w, g);
  if (!mine) {
    if (g.ride < 0 && g.heldBy < 0 && !cr.isPiece) {
      // nobody has him: the nearest one goes and fetches him
      const best = nearestCarrier(w, gc.x);
      if (best === cr.id) tx = gc.x + (gc.x > c.x ? 1 : -1) * 4;
      else tx = gc.x - WALK.follow * 2;
    } else {
      // the rest of the party trots along behind, in the order they joined
      const host = w.creatures[g.ride] ?? null;
      if (host && climbOn(w, cr, host, c)) return;
      let back = host ? Math.min(90, host.stats.w / 2) : 40;
      for (const o of w.creatures) if (o.alive && !o.bridge && !o.aboard && o.id < cr.id && o.id !== g.ride) back += Math.min(90, o.stats.w) * 0.7 + WALK.follow;
      tx = gc.x - Math.min(WALK.trail, back + WALK.follow + cr.stats.w / 2);
      // fallen behind: it runs
      const lost = tx - c.x;
      cr.hurry += ((lost > 60 ? WALK.catchUp : 1) - cr.hurry) * 0.1;
      if (lost > 260 && age > 1 && grounded(w, cr) && w.t > cr.leapUntil + 0.2) leap(w, cr, Math.min(420, lost), 110, 1100);
      if (tx < c.x && c.x - tx < 90) tx = c.x; // never trots backwards for tidiness
    }
  }
  // water is heavy going, most of all for whoever cannot float
  if (inPond(w, c.x, low, cr.id)) cr.hurry += ((floats(cr) ? 0.85 : 0.5) - cr.hurry) * 0.2;
  else if (mine) cr.hurry += ((w.t < R.boostUntil ? WALK.boost : 1) - cr.hurry) * 0.12;
  // ---- hands go for threats in reach, whoever they belong to
  const th = nearThreat(w, gc, c);
  if (th) {
    const d = F.hypot(th.x - c.x, th.y - c.y) - th.r;
    f.fear = Math.max(f.fear, Math.max(0, Math.min(1, 1.2 - d / 380)));
    if (d < 2 * cr.stats.size + BRAIN.senseBase && th.grabbable) {
      b.hasReach = true;
      b.targetBody = th.id;
      b.reachX = th.x + ((th.x - th.sx) / WORLD.dt) * BRAIN.lead;
      b.reachY = th.y + ((th.y - th.sy) / WORLD.dt) * BRAIN.lead;
    }
    // a bomb on the road ahead: wait for it, well back, unless a hand can throw it
    if (th.kind === 'bomb') {
      const ahead = th.x - c.x;
      const armed = cr.limbs.some((l) => !l.foot && l.len > 50);
      if (!armed && ahead > 0 && ahead < HAZ.blastRadius + 60 + cr.stats.w / 2) {
        tx = ahead < HAZ.blastRadius + cr.stats.w / 2 ? c.x - 120 : c.x;
        if (R.eraser.x > c.x - WALK.panic) tx = c.x + 600; // nowhere to back off to: run past it
      }
    }
    if (th.kind === 'boulder' && w.t < 1e8) {
      const ahead = th.x - th.r - fx;
      if (ahead > 0 && ahead < 120 && th.r * 2 + 12 < hopHeight(cr) + 26 && grounded(w, cr) && w.t > cr.leapUntil + 0.25) leap(w, cr, th.r * 2 + (fx - bx) + 110, th.r * 2 + 46);
    }
  }
  // ---- the stamp: go when it is on its way up
  for (const s of w.bodies) {
    if (!s.alive || s.kind !== 'stamp' || w.t < cr.leapUntil) continue;
    const x0 = s.x - s.hw!,
      x1 = s.x + s.hw!;
    const stop = cr.limbs.some((l) => l.foot) ? 70 : 170; // bouncers need room to stop
    let nose = -Infinity;
    for (const i of cr.ids) nose = Math.max(nose, w.P.x[i]);
    if (nose < x0 - stop || bx > x1 + 6) continue;
    const u = stampPhase(w, s);
    // it waits for the stamp to lift, then dashes under it in one go
    const clear = u > WALK.stampFall + WALK.stampHold && u < WALK.stampEvery * 0.6;
    const under = nose > x0 + 10;
    if (grounded(w, cr) && (clear || under)) leap(w, cr, x1 + 40 - bx, 60, 1150);
    else if (!under) (tx = Math.min(tx, c.x)), (f.fear = Math.max(f.fear, 0.6));
  }
  // ---- the road itself
  if (tx > c.x + 6 && grounded(w, cr) && w.t > cr.leapUntil) {
    const v = walkSpeed(cr);
    // somebody lay down as a ramp right over their heads: up onto it
    const roof = w.land!.deckY(c.x, cr.id);
    const under = roof < low - 26 && roof > low - 340;
    if (under) leap(w, cr, 50 + (low - roof) * 0.3, low - roof + 46);
    const a = under ? null : lookAhead(w, cr, fx, low, WALK.look + v * 0.1);
    if (a) {
      const span = Math.max(20, fx - bx);
      const panic = R.eraser.x > bx - WALK.panic || (mine && R.stuckT > WALK.waitMax) || (!mine && fx < gc.x - 40);
      let go = false;
      if (a.kind === 'hole' || a.kind === 'spikes') {
        const wide = a.x1 - a.x0;
        const can = hopRange(cr) * (w.gravity < WORLD.gravity ? 1.6 : 1);
        if (wide <= can || panic) {
          // those behind always follow; he only gets a miracle or two
          const sure = wide <= can || !mine || R.gasps < WALK.gasps;
          const reach = sure ? wide : can;
          leap(w, cr, sure ? a.x1 + 40 - bx : a.x0 - fx + can * 0.8, 62 + reach * 0.22, sure ? 1100 : 900);
          if (mine && wide > can) gasp(w, cr);
          go = true;
        }
      } else if (a.kind === 'wall') {
        const can = hopHeight(cr);
        if (a.h <= can || panic) {
          const sure = !mine || R.gasps < WALK.gasps;
          leap(w, cr, Math.max(span + 70, a.x0 + 40 - c.x), (sure ? a.h : Math.min(a.h, can)) + 44);
          if (mine && a.h > can) gasp(w, cr);
          go = true;
        }
      } else if (a.kind === 'pond') {
        const deep = 150; // wading: legs that keep him above water; floating: anything roomy
        const easy = floats(cr) || low - top > deep * 1.35;
        if (easy || panic) go = true;
        if (mine && !easy && panic) gasp(w, cr);
      }
      if (!go) {
        b.halt = true;
        tx = c.x;
        f.fear = Math.max(f.fear, 0.5);
        if (mine) {
          R.stuck = a.hurdle;
          R.stuckT += WORLD.dt;
          if (a.hurdle && a.hurdle.stopAt < 0) {
            a.hurdle.stopAt = w.t;
            w.emit({ type: 'stuck', cr: cr.id, text: a.kind, x: a.x0, y: low });
          }
        }
      }
    }
  }
  if (mine && !b.halt) (R.stuck = null), (R.stuckT = Math.max(0, R.stuckT - WORLD.dt * 0.5));
  b.targetX = tx;
  keepPace(w, cr, c, tx > c.x + 60 && w.t > b.actAt + 0.3);
}

/** Feet in the water, with nothing laid across it. */
function inPond(w: World, x: number, low: number, id: number): boolean {
  const h = w.walk!.hurdles.find((q) => q.kind === 'pond' && x > q.x0 + 20 && x < q.x1 - 10);
  return !!h && low > h.y0 + 24 && !isFinite(w.land!.deckY(x, id));
}

/** The Eraser is upon them and nothing was drawn: it jumps anyway, and leaves its tail behind. */
function gasp(w: World, cr: Creature) {
  const R = w.walk!,
    P = w.P,
    C = w.C;
  R.flow = 0;
  if (R.gasps++ >= WALK.gasps) return;
  const ids = cr.ids.slice().sort((a, b) => P.x[a] - P.x[b]);
  const gone = new Set(ids.slice(0, Math.floor(ids.length * WALK.gaspCost)));
  if (ids.length > 16) for (const c of cr.cons) if (!C.dead[c] && C.type[c] !== CT.GRAB && gone.has(C.a[c]) !== gone.has(C.b[c])) w.cut(c, 'erase');
  cr.face.hurt = 1;
  const i = ids[0];
  w.emit({ type: 'gasp', cr: cr.id, x: P.x[i], y: P.y[i] });
}

// ------------------------------------------------------------------------- riding along

/** The highest free spot on a body for somebody this wide, clear of him and of each other. */
function spotOn(w: World, host: Creature, wide: number): number {
  const P = w.P,
    g = w.guy!;
  const taken = w.creatures.filter((o) => o.alive && o.aboard?.on === host.id).map((o) => ({ x: P.x[o.aboard!.seat], r: o.stats.w / 2 }));
  if (g.alive) taken.push({ x: P.x[g.perch] ?? guyCentre(w, g).x, r: 20 });
  const limb = new Set<number>();
  for (const l of host.limbs) for (const i of l.chain) if (i !== l.root) limb.add(i);
  const c = w.centroid(host);
  let best = -1,
    bs = Infinity;
  for (const i of host.ids) {
    if (limb.has(i) || P.y[i] > c.y || taken.some((t) => Math.abs(t.x - P.x[i]) < t.r + wide * 0.36)) continue;
    const s = P.y[i] + (P.x[i] > (taken[taken.length - 1]?.x ?? 0) ? 30 : 0); // behind him rather than in front
    if (s < bs) (bs = s), (best = i);
  }
  return best;
}

/** Small ones ride on big ones. */
function climbOn(w: World, cr: Creature, host: Creature, c: { x: number; y: number }): boolean {
  if (cr.isPiece || w.t - cr.bornAt < 1.1 || host.bridge || w.t < cr.leapUntil || w.t < host.leapUntil) return false;
  if (cr.stats.size > WALK.rideMost || cr.stats.size > host.stats.size * WALK.rideSize) return false;
  if (Math.abs(w.centroid(host).x - c.x) > host.stats.w / 2 + 150) return false;
  if (w.creatures.filter((o) => o.alive && o.aboard).length >= WALK.ridersMax) return false;
  const seat = spotOn(w, host, cr.stats.w);
  if (seat < 0) return false;
  cr.aboard = { on: host.id, seat, since: w.t };
  cr.face.happy = 1.2;
  w.emit({ type: 'aboard', cr: cr.id, x: c.x, y: c.y });
  return true;
}

/** Per substep: a passenger stands where it stands, whatever its carrier does. */
function rideAlong(w: World, cr: Creature): boolean {
  const A = cr.aboard!,
    P = w.P;
  const host = w.creatures[A.on];
  if (!host?.alive || host.bridge || P.owner[A.seat] !== A.on || w.guy!.ride !== A.on) {
    cr.aboard = null;
    return false;
  }
  let low = -Infinity,
    cx = 0;
  for (const i of cr.ids) (low = Math.max(low, P.y[i])), (cx += P.x[i]);
  cx /= cr.ids.length;
  const u = Math.min(1, (w.t - A.since) / WALK.rideHop);
  const arc = 70 * F.sin(Math.PI * u);
  const dx = P.x[A.seat] - cx,
    dy = P.y[A.seat] - BODY.radius * 2 - arc - low;
  const k = u < 1 ? 0.12 + 0.4 * u : 0.55;
  const vx = P.x[A.seat] - P.px[A.seat],
    vy = P.y[A.seat] - P.py[A.seat];
  for (const i of cr.ids) {
    P.x[i] += dx * k;
    P.y[i] += dy * k;
    P.px[i] = P.x[i] - vx - (P.x[i] - dx * k - P.px[i] - vx) * 0.2;
    P.py[i] = P.y[i] - vy - (P.y[i] - dy * k - P.py[i] - vy) * 0.2;
  }
  return true;
}

/** Everyone keeps up a walking pace; the body still decides who is quick. */
export function walkSpeed(cr: Creature): number {
  return Math.max(WALK.speedMin, Math.min(WALK.speedMax, cr.stats.speed * WALK.speedMul)) * cr.hurry;
}

export function grounded(w: World, cr: Creature): boolean {
  const P = w.P;
  for (const i of cr.ids) if (P.flags[i] & PF.GROUND) return true;
  return false;
}

function nearestCarrier(w: World, x: number): number {
  let best = -1,
    bd = Infinity;
  for (const cr of w.creatures) {
    if (!cr.alive || cr.bridge || cr.aboard || w.t - cr.bornAt < 0.3) continue;
    const d = Math.abs(w.centroid(cr).x - x) + (cr.isPiece ? 400 : 0);
    if (d < bd) (bd = d), (best = cr.id);
  }
  return best;
}

function nearThreat(w: World, gc: { x: number; y: number }, c: { x: number; y: number }): Body | null {
  let best: Body | null = null,
    bs = 520;
  for (const b of w.bodies) {
    if (!b.alive || !b.data.threat || (b.data.sleep ?? 0) > w.t) continue;
    const d = Math.min(F.hypot(b.x - gc.x, b.y - gc.y), F.hypot(b.x - c.x, b.y - c.y)) - b.r;
    if (d < bs) (bs = d), (best = b);
  }
  return best;
}

// ------------------------------------------------------------------------- bridges

/** The hurdle these particles rest across, both ends on solid ground, or null. */
export function bridgeOver(w: World, ids: number[]): Hurdle | null {
  return across(w, ids, (i) => w.P.x[i], (i) => w.P.y[i]);
}
/** The same question for a drawing that has not been built yet. */
export function spansHurdle(w: World, strokes: readonly (readonly Pt[])[]): boolean {
  const pts = strokes.flat();
  return !!across(w, pts.map((_, k) => k), (i) => pts[i].x, (i) => pts[i].y);
}
/** A line drawn at what he is stuck at, but a little short or a little high: it was meant to be a
 *  bridge, so it is one. Only plain lines, and only when most of the way is already drawn. */
export function reachOver<T extends Pt>(w: World, s: readonly T[]): readonly T[] {
  const h = w.walk!.stuck,
    L = w.land!;
  if (!h || s.length < 2) return s;
  let ink = 0;
  for (let k = 1; k < s.length; k++) ink += F.hypot(s[k].x - s[k - 1].x, s[k].y - s[k - 1].y);
  const [p, q] = s[0].x <= s[s.length - 1].x ? [s[0], s[s.length - 1]] : [s[s.length - 1], s[0]];
  if (F.hypot(q.x - p.x, q.y - p.y) < ink * 0.8) return s;
  if (spansHurdle(w, [s])) return s;
  const cliff = h.kind === 'cliff';
  if (cliff) {
    // it must climb: at least half of the way up, near the wall
    if (p.y - q.y < (h.y0 - h.y1) * 0.5 || q.x < h.x0 - 90 || p.x > h.x0 + 10) return s;
  } else if (Math.min(q.x, h.x1) - Math.max(p.x, h.x0) < (h.x1 - h.x0) * WALK.reachMin) return s;
  const x0 = Math.min(p.x, h.x0 - 26),
    x1 = Math.max(q.x, h.x1 + 26);
  const y0 = L.y(x0),
    y1 = L.y(x1);
  if (!isFinite(y0 + y1) || Math.abs(p.y - y0) > WALK.reachY || Math.abs(q.y - y1) > WALK.reachY) return s;
  const W = Math.max(1, q.x - p.x);
  const near = (a: number, b: number) => (Math.abs(a - b) < READY * 0.6 ? 0 : b - 10 - a);
  const d0 = near(p.y, y0),
    d1 = near(q.y, y1);
  return s.map((a) => {
    const u = Math.max(0, Math.min(1, (a.x - p.x) / W));
    return { ...a, x: x0 + (x1 - x0) * u, y: a.y + d0 + (d1 - d0) * u };
  });
}
function across(w: World, ids: number[], X: (i: number) => number, Y: (i: number) => number): Hurdle | null {
  const L = w.land!;
  let x0 = Infinity,
    x1 = -Infinity;
  for (const i of ids) (x0 = Math.min(x0, X(i))), (x1 = Math.max(x1, X(i)));
  for (const h of w.walk!.hurdles) {
    if (h.kind !== 'hole' && h.kind !== 'cliff' && h.kind !== 'spikes' && h.kind !== 'pond') continue;
    if (x0 > h.x0 + 6 || x1 < h.x1 - (h.kind === 'cliff' ? 4 : 6)) continue;
    let left = false,
      right = false;
    for (const i of ids) {
      const x = X(i);
      if (x <= h.x0 + 4 && x > h.x0 - 260 && Math.abs(L.y(x) - Y(i)) < READY) left = true;
      if (x >= h.x1 - 4 && x < h.x1 + 260 && Math.abs(L.y(x) - Y(i)) < READY) right = true;
    }
    if (left && right) return h;
  }
  return null;
}

/** A newborn whose ends rest on both sides of a hurdle lies down across it. */
function tryBridge(w: World, cr: Creature): boolean {
  const h = bridgeOver(w, cr.ids);
  if (!h) return false;
  let x0 = Infinity,
    x1 = -Infinity;
  for (const i of cr.ids) (x0 = Math.min(x0, w.P.x[i])), (x1 = Math.max(x1, w.P.x[i]));
  layDown(w, cr, x0, x1);
  h.bridged = true;
  w.emit({ type: 'bridge', cr: cr.id, x: (h.x0 + h.x1) / 2, y: h.y0, text: h.kind });
  return true;
}
/** px above the ground an end may float and still count as resting on it */
const READY = 46;

function layDown(w: World, cr: Creature, x0: number, x1: number) {
  const P = w.P,
    L = w.land!;
  const home = new Float64Array(cr.ids.length * 2);
  // settle it: the ends come down (or up) onto the ground on their side
  let dl = 0,
    dr = 0;
  let li = cr.ids[0],
    ri = cr.ids[0];
  for (const i of cr.ids) {
    if (P.x[i] < P.x[li]) li = i;
    if (P.x[i] > P.x[ri]) ri = i;
  }
  const gl = L.y(P.x[li]),
    gr = L.y(P.x[ri]);
  if (isFinite(gl)) dl = Math.max(-60, Math.min(60, gl - BODY.radius - P.y[li]));
  if (isFinite(gr)) dr = Math.max(-60, Math.min(60, gr - BODY.radius - P.y[ri]));
  cr.ids.forEach((i, k) => {
    const u = (P.x[i] - x0) / Math.max(1, x1 - x0);
    home[k * 2] = P.x[i];
    home[k * 2 + 1] = P.y[i] + dl + (dr - dl) * u;
  });
  cr.bridge = { x0, x1, home, since: w.t, usedAt: w.t };
  const step = 10;
  const n = Math.ceil((x1 - x0) / step) + 1;
  L.decks.push({ owner: cr.id, x0, step, ys: new Float64Array(n) });
  deckOf(w, cr);
}

/** Refresh the walkable top of a bridge from where its body is now. */
function deckOf(w: World, cr: Creature) {
  const P = w.P,
    C = w.C;
  const d = w.land!.decks.find((q) => q.owner === cr.id);
  if (!d) return;
  d.ys.fill(Infinity);
  for (const c of cr.cons) {
    if (C.dead[c] || C.type[c] === CT.BEND) continue;
    let a = C.a[c],
      b = C.b[c];
    if (P.x[a] > P.x[b]) [a, b] = [b, a];
    const i0 = Math.max(0, Math.ceil((P.x[a] - d.x0) / d.step - 0.5)),
      i1 = Math.min(d.ys.length - 1, Math.floor((P.x[b] - d.x0) / d.step + 0.5));
    for (let i = i0; i <= i1; i++) {
      const u = Math.max(0, Math.min(1, (d.x0 + i * d.step - P.x[a]) / Math.max(1e-6, P.x[b] - P.x[a])));
      const y = P.y[a] + (P.y[b] - P.y[a]) * u - BODY.radius;
      if (y < d.ys[i]) d.ys[i] = y;
    }
  }
  // small breaks in the profile are stepped over
  for (let i = 1; i < d.ys.length - 1; i++) if (!isFinite(d.ys[i]) && isFinite(d.ys[i - 1])) for (let k = 1; k < 5 && i + k < d.ys.length; k++) if (isFinite(d.ys[i + k])) (d.ys[i] = d.ys[i - 1] + (d.ys[i + k] - d.ys[i - 1]) / (k + 1)), (k = 9);
}

function holdBridge(w: World, cr: Creature) {
  const g = w.guy!,
    B = cr.bridge!,
    b = cr.brain;
  b.plan = 'bridge';
  b.mode = 'brace';
  b.targetX = null;
  const gx = g.alive ? guyCentre(w, g).x : B.x0;
  let used = false;
  for (const o of w.creatures) {
    if (!o.alive || o === cr || o.bridge) continue;
    const c = w.centroid(o);
    if (c.x > B.x0 - 60 && c.x < B.x1 + 40) used = true;
  }
  if (gx > B.x0 - 260 && gx < B.x1 + 30) used = true;
  if (used) B.usedAt = w.t;
  cr.face.strain = used ? 0.9 : 0.4;
  // everyone is over (or gone): it lets go and tries to catch up
  if ((gx > B.x1 + 60 && w.t - B.usedAt > 0.6) || w.t - B.since > 40) letGo(w, cr);
}

function letGo(w: World, cr: Creature) {
  cr.bridge = null;
  w.land!.decks = w.land!.decks.filter((d) => d.owner !== cr.id);
  cr.face.strain = 0;
  cr.brain.mode = 'idle';
  w.emit({ type: 'letgo', cr: cr.id });
}

/** Per substep, from actuate: bridges hold their pose, leaps carry through the air. True when
 *  the ordinary legs and hands have nothing to do this substep. */
export function walkMotion(w: World, cr: Creature, h: number, grounded: number): boolean {
  const P = w.P;
  if (cr.aboard && rideAlong(w, cr)) return true;
  const B = cr.bridge;
  if (B) {
    // weight on its back makes it sag, visibly
    let load = 0,
      at = (B.x0 + B.x1) / 2;
    for (const o of w.creatures) {
      if (!o.alive || o === cr || o.bridge) continue;
      const c = w.centroid(o);
      if (c.x > B.x0 && c.x < B.x1) (load += o.stats.mass), (at = c.x);
    }
    const sag = Math.min(WALK.sagMax, load * WALK.sag);
    const n = Math.min(cr.ids.length, B.home.length / 2);
    for (let k = 0; k < n; k++) {
      const i = cr.ids[k];
      const hx = B.home[k * 2];
      const u = Math.max(0, 1 - Math.abs(hx - at) / Math.max(40, (B.x1 - B.x0) * 0.5));
      const ends = Math.max(0, Math.min(1, Math.min(hx - B.x0, B.x1 - hx) / 40));
      P.x[i] += (hx - P.x[i]) * 0.3;
      P.y[i] += (B.home[k * 2 + 1] + sag * u * ends - P.y[i]) * 0.3;
      P.px[i] = P.x[i] - (P.x[i] - P.px[i]) * 0.5;
      P.py[i] = P.y[i] - (P.y[i] - P.py[i]) * 0.5;
    }
    return true;
  }
  if (w.t < cr.leapUntil) {
    let vy = 0;
    for (const i of cr.ids) vy += P.y[i] - P.py[i];
    if (grounded && vy > 0) {
      cr.leapUntil = w.t;
      cr.face.squash = 1;
      return false;
    }
    for (const i of cr.ids) P.px[i] = P.x[i] - (P.x[i] - P.px[i]) * 0.92 - cr.leapVx * h * 0.08;
    return true;
  }
  if (!grounded) {
    // a bounce keeps its pace through the air
    if (cr.bounceV) for (const i of cr.ids) P.px[i] = P.x[i] - (P.x[i] - P.px[i]) * 0.95 - cr.bounceV * h * 0.05;
    cr.bounceAt = -1;
  }
  return false;
}

/** A body with no legs goes along in bounces: squash, spring, land, look pleased. */
export function bounce(w: World, cr: Creature, want: number) {
  const P = w.P;
  const h = WORLD.dt / WORLD.substeps;
  if (cr.bounceAt < 0) {
    cr.bounceAt = w.t + WALK.bounceEvery;
    cr.face.squash = 1;
  }
  if (w.t < cr.bounceAt) {
    for (const i of cr.ids) P.px[i] = P.x[i] - (P.x[i] - P.px[i]) * 0.7;
    return;
  }
  cr.bounceAt = -1;
  const vy = WALK.bounceVy + WALK.bounceVySize * Math.min(300, cr.stats.size);
  const T = (2 * vy) / w.gravity;
  const vx = (want * (T + WALK.bounceEvery)) / T;
  cr.bounceV = vx;
  for (const i of cr.ids) {
    P.px[i] = P.x[i] - vx * h;
    P.py[i] = P.y[i] + vy * h;
  }
}

/** The top of the ground a body is about to climb onto. */
function highestAhead(w: World, cr: Creature, x: number): number {
  let y = Infinity;
  for (let d = 0; d <= cr.stats.w / 2 + 120; d += 12) y = Math.min(y, w.land!.floor(x + d, cr.id));
  return y;
}

/** Keep the pace the body is meant to have: it tries harder while it lags, and a body whose
 *  feet are caught on themselves gives a little hop to get going again. */
function keepPace(w: World, cr: Creature, c: { x: number }, go: boolean) {
  const v = cr.lastX === undefined ? 0 : (c.x - cr.lastX) / WORLD.dt;
  cr.lastX = c.x;
  cr.pace += (v - cr.pace) * WALK.paceEase;
  const want = walkSpeed(cr);
  if (!go || w.t < cr.leapUntil) return void ((cr.stallT = 0), (cr.push += (1 - cr.push) * 0.05));
  cr.push = Math.max(WALK.pushMin, Math.min(WALK.pushMax, cr.push + ((want - cr.pace) / want) * WALK.pushRate * WORLD.dt));
  cr.stallT = cr.pace < want * WALK.stallFrac ? cr.stallT + WORLD.dt : 0;
  if (c.x > cr.jamX + WALK.jamFree) (cr.jamX = c.x), (cr.jams = 0);
  if (cr.stallT > WALK.stallT && grounded(w, cr)) {
    cr.stallT = 0;
    // hopping on the spot gets nobody home: each try is a bigger one, up onto whatever is in front
    const k = cr.jams++;
    const up = k < 2 ? 0 : Math.max(0, w.centroid(cr).y + cr.stats.h / 2 - highestAhead(w, cr, c.x));
    leap(w, cr, WALK.stallHop * (1 + 0.35 * Math.min(4, k)), Math.min(WALK.climbMax, WALK.stallHop * (0.45 + 0.2 * Math.min(4, k)) + up));
  }
}

// ------------------------------------------------------------------------- the step

const stampPhase = (w: World, b: Body) => (w.t + b.data.at) % WALK.stampEvery;

export function walkStep(w: World) {
  if (w.home) return homeStep(w);
  if (w.duel) return duelStep(w);
  const R = w.walk!,
    g = w.guy!,
    P = w.P;
  const gx = g.alive ? guyCentre(w, g).x : R.far;
  if (g.alive && R.overAt < 0) R.far = Math.max(R.far, gx);
  lay(w, gx + 1500);
  w.gridX = gx - 1100;
  const m = (R.far - R.startX) / WALK.metre;

  // the log, for the result card and the clip
  for (; R.seen < w.events.length; R.seen++) {
    const e = w.events[R.seen];
    if (e.type === 'boom' && g.alive) {
      const c = guyCentre(w, g);
      if (F.hypot(c.x - e.x!, c.y - e.y!) < GUY.blastKill * 0.72) die(w, g, 'blast');
    }
    if (['born', 'piece', 'graft', 'boom', 'grab', 'throw', 'leap', 'bridge', 'rescue', 'shatter', 'snip', 'stuck', 'board'].includes(e.type)) R.log.push({ t: e.t, type: e.type, m: Math.floor(m), cr: e.cr, text: e.text });
  }

  for (const d of w.land!.decks) {
    const cr = w.creatures[d.owner];
    if (!cr?.alive || !cr.bridge) w.land!.decks = w.land!.decks.filter((q) => q !== d);
    else deckOf(w, cr);
  }
  stepEraser(w, R, g, m);
  if (R.hopAt >= 0 && w.t >= R.hopAt) {
    R.hopAt = -1;
    for (const cr of w.creatures) if (cr.alive && !cr.bridge && !cr.aboard && grounded(w, cr) && !cr.brain.halt) leap(w, cr, 70, 90);
  }
  stepBig(w, R, g, gx, m);
  stepHurdles(w, R, g, gx);
  stepPickups(w, R, g);
  if (g.alive && R.overAt < 0) trickle(w, R);
  if (g.alive) {
    boardWalk(w, g);
    const th = nearThreat(w, guyCentre(w, g), guyCentre(w, g));
    thinkGuy(w, g, th ? { x: th.x, y: th.y } : R.eraser.x > gx - 240 ? { x: R.eraser.x, y: WALK.startY - 60 } : null);
    if (R.overAt < 0) deaths(w, g);
  }
  // the party stays small: the furthest behind is left behind
  const party = w.creatures.filter((cr) => cr.alive && !cr.bridge);
  if (party.length > WALK.partyMax) {
    let last = party[0];
    let lx = Infinity;
    for (const cr of party) {
      const x = w.centroid(cr).x + (cr.id === g.ride ? 1e6 : 0);
      if (x < lx) (lx = x), (last = cr);
    }
    w.emit({ type: 'left', cr: last.id });
    w.removeCreature(last);
  }
  w.land!.drop(R.eraser.x - 900);
  if (!g.alive && R.overAt < 0) {
    R.overAt = w.t;
    R.cause = g.cause;
    w.emit({ type: 'walkOver', text: g.cause, v: Math.floor(m) });
  }
  void P;
}

/** The px of line that would get him over what he is stuck at. */
export const helpFor = (h: Hurdle) => F.hypot(h.x1 - h.x0 + 110, h.y1 - h.y0) * 1.25;

/** Nobody is ever stuck with an empty crayon: it grows back until there is enough for one more go. */
function trickle(w: World, R: WalkRun) {
  const alone = w.guy!.ride < 0 && w.creatures.length > 0 && nearestCarrier(w, R.far) < 0;
  const need = Math.max(R.stuck ? helpFor(R.stuck) : 0, alone ? WALK.inkAlone : 0);
  if (R.ink >= need) return;
  // he has a stub tucked into his scarf for days like this
  const at = R.stuck?.id ?? -2;
  if (R.stubAt !== at && R.ink < need * 0.8) {
    R.stubAt = at;
    const c = guyCentre(w, w.guy!);
    w.emit({ type: 'stub', x: c.x, y: c.y });
  }
  R.ink = Math.min(need, R.ink + WALK.inkHelp * WORLD.dt);
}

function die(w: World, g: Guy, cause: string) {
  if (w.t - w.walk!.savedAt < 2.5) return;
  killGuy(w, g, cause);
}

/** The Eraser: never far behind, a little faster every hundred metres. */
function stepEraser(w: World, R: WalkRun, g: Guy, m: number) {
  const E = R.eraser;
  const born = w.creatures.some((c) => !c.isPiece);
  if (E.awakeAt < 0) {
    if (born && R.far - R.startX > WALK.eraserWake) {
      E.awakeAt = w.t;
      w.emit({ type: 'eraserWakes', x: E.x });
    } else return;
  }
  const u = Math.min(1, m / WALK.eraserFull);
  E.v += (WALK.eraserV0 + (WALK.eraserV1 - WALK.eraserV0) * u - E.v) * 0.02;
  if (R.overAt >= 0) E.v *= 0.97;
  const kind = w.t < R.mercyUntil && g.ride < 0;
  E.x += E.v * (kind ? WALK.mercyV : 1) * WORLD.dt;
  if (w.t > R.awayUntil && !kind) E.x = Math.max(E.x, R.far - (m < WALK.eraserKind ? WALK.eraserLag : WALK.eraserNear));
  // it rubs out what it reaches, from the back
  const P = w.P,
    C = w.C;
  const gone = new Set<number>();
  for (const cr of w.creatures) {
    if (!cr.alive) continue;
    const touched = cr.ids.filter((i) => P.x[i] < E.x).sort((a, b) => P.x[a] - P.x[b]);
    for (const i of touched.slice(0, WALK.eraserRub)) gone.add(i);
    if (touched.length) cr.face.fear = 1;
  }
  if (gone.size) {
    for (let c = 0; c < C.n; c++) if (!C.dead[c] && C.type[c] !== CT.GRAB && (gone.has(C.a[c]) || gone.has(C.b[c]))) w.cut(c, 'erase');
    let x = 0,
      y = 0;
    for (const i of gone) (x += P.x[i]), (y += P.y[i]);
    w.emit({ type: 'rub', x: x / gone.size, y: y / gone.size, v: gone.size });
  }
  for (const b of w.bodies) if (b.alive && b.x + b.r + (b.hw ?? 0) < E.x - 60) b.alive = false;
  if (g.alive && guyCentre(w, g).x < E.x + 4) die(w, g, 'rubbed out');
}

function stepHurdles(w: World, R: WalkRun, g: Guy, gx: number) {
  const P = w.P,
    C = w.C;
  const lead = w.creatures[g.ride] ?? null;
  for (const h of R.hurdles) {
    if (h.passed) continue;
    if (!h.over && gx > h.x1 + 12) {
      h.over = true;
      if (h.bridged && g.alive) {
        const swift = h.stopAt < 0;
        R.flow = swift ? R.flow + 1 : 0;
        R.boostUntil = w.t + (swift ? WALK.swiftT : WALK.boostT);
        if (swift) R.ink = Math.min(WALK.inkMax, R.ink + WALK.swiftInk * Math.min(4, R.flow));
        w.emit({ type: swift ? 'swift' : 'crossed', cr: g.ride, x: gx, y: h.y1, v: R.flow });
      }
    }
    if (h.x1 < gx - 200) {
      h.passed = true;
      continue;
    }
    if (h.firedAt >= 0 || h.x0 - gx > 460) continue;
    // ---- set off
    if (h.kind === 'bombs' && h.x0 - gx < 60) {
      h.firedAt = w.t;
      const n = 1 + (R.rng() < (h.x0 / WALK.metre) / 500 ? 1 : 0) + (R.rng() < (h.x0 / WALK.metre) / 1200 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const x = gx + 250 + k * 130 + R.rng() * 40;
        spawnEntity(w, { type: 'bomb', x, y: w.land!.floor(x) - 760, vx: -40, at: w.t + 0.7 + k * 0.55, fuse: 2.5 });
      }
      w.emit({ type: 'plane', x: gx + 700, y: h.y0 - 780, v: n });
    } else if (h.kind === 'boulder' && h.x0 - gx < 160) {
      h.firedAt = w.t;
      for (const b of w.bodies) if (b.kind === 'boulder' && b.data.hurdle === h.id) (b.data.sleep = w.t + 0.35), (b.data.vx = -90);
      w.emit({ type: 'rumble', x: h.x1, y: h.y1 });
    } else if (h.kind === 'snips' && h.x0 - gx < 40) {
      h.firedAt = w.t;
      const n = 1 + (R.rng() < h.x0 / WALK.metre / 700 ? 1 : 0);
      for (let k = 0; k < n; k++) w.addBody({ kind: 'snips', x: gx + 560, y: h.y0 - 60, r: WALK.snipR, m: 8, grabbable: true, data: { threat: 1, ghost: 1, kin: 1, sleep: 0, at: w.t + k * 1.3, aim: 0, y0: 0, cuts: 0 } });
      w.emit({ type: 'snipsCome', x: gx + 560, y: h.y0 - 60 });
    } else if (h.kind === 'smudgers' && h.x0 - gx < 120) {
      h.firedAt = w.t;
      const n = 2 + (R.rng() < 0.4 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const x = h.x0 + 300 + k * 60;
        w.addBody({ kind: 'smudger', x, y: w.land!.floor(x) - 14, r: 11, m: 4, restitution: 0.1, friction: 0.8, data: { threat: 1, stomp: 1, ghost: 1, sleep: w.t + 0.4 * k, eatT: 0, touchT: 0, hopAt: w.t, speed: 95, crumb: 0 } });
      }
    } else if (h.kind === 'drop' || h.kind === 'wind') h.firedAt = w.t;
  }
  // ---- things in motion
  for (const b of w.bodies) {
    if (!b.alive) continue;
    if (b.kind === 'snips') stepSnips(w, b, g, lead);
    else if (b.kind === 'stamp') stepStamp(w, b, g);
    else if (b.kind === 'cage') stepCage(w, R, b, g);
    else if (b.kind === 'smudger' && w.t > (b.data.sleep ?? 0)) {
      // it gets a few bites in, then whoever is walking over it treads on it
      const on = w.creatures.find((cr) => cr.alive && !cr.bridge && cr.pace > 40 && cr.ids.some((i) => F.hypot(P.x[i] - b.x, P.y[i] - b.y) < b.r + BODY.radius + 3));
      b.data.under = on ? (b.data.under ?? 0) + WORLD.dt : Math.max(0, (b.data.under ?? 0) - WORLD.dt * 0.5);
      if (on && b.data.under > WALK.treadT) {
        b.alive = false;
        on.face.happy = 0.8;
        w.emit({ type: 'squish', cr: on.id, x: b.x, y: b.y });
      }
    }
    else if (b.kind === 'boulder' && (b.data.sleep ?? 0) <= w.t) {
      b.data.grinding = 0;
      for (const cr of w.creatures) {
        if (!cr.alive || (b.data['hit' + cr.id] ?? 0) > w.t) continue;
        const near: number[] = [];
        for (const i of cr.ids) if (F.hypot(P.x[i] - b.x, P.y[i] - b.y) < b.r + BODY.radius + 4) near.push(i);
        if (!near.length) continue;
        b.data['hit' + cr.id] = w.t + 0.25;
        const v = F.hypot(b.x - b.sx, b.y - b.sy) / WORLD.dt;
        // whoever was drawn just now, in its way, stops it best; and it wears out on everyone it hits
        const fresh = w.t - cr.bornAt < 4 && cr.id !== g.ride ? 2.4 : 1;
        const tough = cr.stats.mass * (cr.lumps.length ? 1.6 : 1) * fresh;
        b.data.worn = (b.data.worn ?? 0) + tough * 0.45;
        if (Math.max(tough, b.data.worn) > WALK.boulderTough * (b.r / 40)) {
          b.alive = false;
          cr.face.strain = 1;
          cr.face.happy = 1;
          for (let k = 0; k < 6; k++) w.addBody({ kind: 'chunk', x: b.x + F.cos(k) * b.r * 0.4, y: b.y + F.sin(k) * b.r * 0.4, r: b.r * 0.32, m: 2, restitution: 0.2, friction: 0.5, data: { vx: F.cos(k * 1.05) * 240, vy: -220 - 40 * k, spin: (k % 2 ? 1 : -1) * 0.2 } });
          w.emit({ type: 'shatter', cr: cr.id, x: b.x, y: b.y });
          break;
        }
        // it goes through: the links it presses on give way
        if (v > 40) {
          const set = new Set(near);
          let cut = 0;
          for (const c of cr.cons) {
            if (cut >= WALK.boulderCuts) break;
            if (!C.dead[c] && C.type[c] !== CT.BEND && (set.has(C.a[c]) || set.has(C.b[c]))) w.cut(c, 'boulder'), cut++;
          }
          if (cut) w.emit({ type: 'smash', cr: cr.id, x: b.x - b.r, y: b.y });
        }
      }
    }
  }
}

/** Flying scissors: they line up on somebody's legs (a dashed line shows where), then go. */
function stepSnips(w: World, b: Body, g: Guy, lead: Creature | null) {
  const P = w.P,
    C = w.C;
  const age = w.t - b.data.at;
  b.px = b.x;
  b.py = b.y;
  if (b.held >= 0) {
    b.data.threat = 0;
    b.data.kin = 0;
    b.data.at = -99;
    return;
  }
  if (!b.data.kin) return;
  const gc = g.alive ? guyCentre(w, g) : { x: b.x - 500, y: b.y };
  if (age < WALK.snipTell) {
    // hang in the air ahead, tracking
    b.x += (gc.x + 430 - b.x) * 0.12;
    let ty = gc.y + 26;
    if (lead) {
      // legs if it has them, else its middle; never him
      const c = w.centroid(lead);
      const feet = lead.limbs.filter((l) => l.foot);
      ty = feet.length ? (P.y[feet[0].root] + P.y[feet[0].tip]) / 2 : Math.max(c.y, gc.y + 40);
    } else ty = gc.y - 90;
    if (age < WALK.snipTell * 0.7) b.data.y0 = ty;
    b.y += (b.data.y0 - b.y) * 0.15;
    b.angle = Math.PI;
    return;
  }
  b.x -= WALK.snipSpeed * WORLD.dt;
  if (b.data.cuts > 12) (b.alive = false), w.emit({ type: 'jam', x: b.x, y: b.y });
  if (b.x < gc.x - 900) b.alive = false;
  const R = b.r + 4;
  let cut = 0;
  for (const cr of w.creatures) {
    if (!cr.alive) continue;
    // a scribble jams the blades
    for (const l of cr.lumps) {
      const r = F.hypot(P.x[l.ring[0]] - P.x[l.centre], P.y[l.ring[0]] - P.y[l.centre]);
      if (F.hypot(P.x[l.centre] - b.x, P.y[l.centre] - b.y) < r + b.r) {
        b.alive = false;
        cr.face.happy = 1.5;
        w.emit({ type: 'jam', cr: cr.id, x: b.x, y: b.y });
        return;
      }
    }
    for (const c of cr.cons) {
      if (C.dead[c] || C.type[c] === CT.BEND) continue;
      const a = C.a[c],
        e = C.b[c];
      const mx = (P.x[a] + P.x[e]) / 2 - b.x,
        my = (P.y[a] + P.y[e]) / 2 - b.y;
      if (mx * mx + my * my < R * R) w.cut(c, 'snip'), cut++, (cr.face.hurt = 1);
    }
  }
  if (cut) {
    b.data.cuts += cut;
    w.emit({ type: 'snip', x: b.x, y: b.y, v: cut });
  }
  if (g.alive && g.ride < 0 && g.ids.some((i) => F.hypot(P.x[i] - b.x, P.y[i] - b.y) < b.r)) die(w, g, 'snipped');
}

/** A rubber stamp the size of a car, on a steady beat. */
function stepStamp(w: World, b: Body, g: Guy) {
  const P = w.P,
    C = w.C;
  const u = stampPhase(w, b);
  const was = b.y;
  const { top, base } = b.data;
  if (u < WALK.stampFall) b.y = top + (base - top) * (u / WALK.stampFall) * (u / WALK.stampFall);
  else if (u < WALK.stampFall + WALK.stampHold) b.y = base;
  else b.y += (top - b.y) * 0.05;
  b.px = b.x;
  b.py = b.y;
  const falling = b.y > was + 1;
  const bottom = b.y + b.hh!;
  if (falling) {
    let hit = 0;
    for (const cr of w.creatures) {
      if (!cr.alive || cr.bridge) continue;
      for (const i of cr.ids) {
        if (Math.abs(P.x[i] - b.x) > b.hw! || P.y[i] > bottom || P.y[i] < was - b.hh!) continue;
        P.y[i] = bottom;
        P.py[i] = P.y[i];
        hit++;
        cr.face.squash = 1;
        cr.face.dizzy = 1.2;
      }
      if (hit) for (const c of cr.cons) if (!C.dead[c] && C.type[c] !== CT.BEND && (C.type[c] === CT.WELD || (c & 3) === 0) && Math.abs(P.x[C.a[c]] - b.x) < b.hw! && P.y[C.a[c]] < bottom + 3) w.cut(c, 'stamp');
    }
    if (g.alive && g.ids.some((i) => Math.abs(P.x[i] - b.x) < b.hw! - 4 && P.y[i] < bottom && P.y[i] > was - b.hh!)) die(w, g, 'stamped');
    if (b.y >= base - 1 && was < base - 1) w.emit({ type: 'stamp', x: b.x, y: base, v: hit });
  }
}

/** A caged doodle: anyone walking into it breaks it open, and a new friend falls in step. */
function stepCage(w: World, R: WalkRun, b: Body, g: Guy) {
  const P = w.P;
  if (b.data.open) return;
  const touch = (i: number) => Math.abs(P.x[i] - b.x) < b.hw! + 10 && Math.abs(P.y[i] - b.y) < b.hh! + 10;
  if (!w.creatures.some((cr) => cr.alive && cr.ids.some(touch)) && !(g.alive && g.ids.some(touch))) return;
  b.data.open = w.t;
  b.alive = false;
  for (let k = 0; k < 4; k++) w.addBody({ kind: 'chunk', x: b.x - 30 + k * 20, y: b.y, r: 12, m: 2, restitution: 0.2, friction: 0.5, data: { vx: (k - 1.5) * 160, vy: -300, spin: 0.2, bar: 1 } });
  const f = R.def.friends?.[b.data.friend];
  if (!f) return;
  const ground = b.y + b.hh!;
  const made = w.addStrokes(
    f.strokes.map((s) => s.map((p, k) => ({ x: b.x + p.x, y: ground - 6 + p.y, t: k * 0.02 }))),
    0,
    f.color,
    true,
  );
  const cr = made[0];
  if (cr) {
    cr.firstName = f.name;
    cr.name = f.name;
    cr.face.happy = 2;
    R.rescued.set(cr.id, b.data.friend);
    leap(w, cr, 60, 60);
    w.emit({ type: 'rescue', cr: cr.id, x: b.x, y: b.y, text: f.name });
  }
}

function stepPickups(w: World, R: WalkRun, g: Guy) {
  const P = w.P;
  for (const p of R.pickups) {
    if (p.to !== undefined) {
      // on its little parachute
      p.y = Math.min(p.to, p.y + WALK.rainSpeed * WORLD.dt);
      if (p.y >= p.to) p.to = undefined;
    }
    if (p.taken >= 0 || p.x > R.far + 700 || p.x < R.far - 700) continue;
    const near = (i: number) => Math.abs(P.x[i] - p.x) < 34 && Math.abs(P.y[i] - p.y) < 40;
    if (!(g.alive && g.ids.some(near)) && !w.creatures.some((cr) => cr.alive && cr.ids.some(near))) continue;
    p.taken = w.t;
    if (p.kind === 'ink') R.ink = Math.min(WALK.inkMax, R.ink + WALK.inkBottle);
    w.emit({ type: 'pickup', text: p.kind, x: p.x, y: p.y });
  }
}

/** He trudges on by himself, and hops aboard anyone who comes near. */
function boardWalk(w: World, g: Guy) {
  const P = w.P,
    R = w.walk!;
  if (R.rode && g.ride < 0) {
    // a ride that comes apart under him snaps like a rubber band: he drops off it, he is not shot
    // backwards into the Eraser. And it lets him find his feet, now and then
    if (w.t > g.hopUntil) {
      const h = WORLD.dt / WORLD.substeps;
      for (const i of g.ids) {
        const vx = (P.x[i] - P.px[i]) / h,
          vy = (P.y[i] - P.py[i]) / h;
        P.px[i] = P.x[i] - Math.max(-WALK.tossedBack, Math.min(WALK.tossed, vx)) * h;
        P.py[i] = P.y[i] - Math.max(-WALK.tossed * 1.6, Math.min(WALK.tossed * 2, vy)) * h;
      }
    }
    if (w.t > R.mercyUntil + WALK.mercyEvery) {
      R.mercyUntil = w.t + WALK.mercy;
      R.eraser.x = Math.min(R.eraser.x, guyCentre(w, g).x - WALK.mercyGap);
    }
  }
  R.rode = g.ride >= 0;
  if (g.ride >= 0) {
    R.carrier = g.ride;
    g.walkTo = null;
    const cr = w.creatures[g.ride];
    g.upsideT = cr ? cr.face.upsideT : 99;
    // his ride is down to its last crumbs: somebody better, if there is one
    if (cr && cr.stats.mass < WALK.crumbs && cr.ids.length < WALK.crumbs) {
      const c = guyCentre(w, g);
      if (w.creatures.some((o) => o.alive && o !== cr && !o.bridge && !o.aboard && o.stats.mass > WALK.crumbs * 1.4 && Math.abs(w.centroid(o).x - c.x) < o.stats.w / 2 + 200)) {
        dismount(g);
        g.offAt = w.t - 0.3;
        R.spent = cr.id;
      }
    }
    // his ride went over the edge: he jumps for it
    if (cr) {
      const c = guyCentre(w, g);
      const s = w.land!.floor(c.x, cr.id);
      const h = R.hurdles.find((q) => q.kind === 'hole' && c.x > q.x0 - 10 && c.x < q.x1 + 10);
      if (!isFinite(s) && h && c.y > h.y0 - 14 && w.t > cr.leapUntil) {
        const left = c.x - h.x0 < h.x1 - c.x;
        dismount(g);
        g.hopFrom = cr.id;
        g.hopUntil = w.t + 1.2;
        g.offAt = w.t;
        fling(w, g, (left ? h.x0 - 34 : h.x1 + 34) - c.x, 120);
        setMood(w, g, 'flail');
        w.emit({ type: 'bail', x: c.x, y: c.y });
      }
    }
    return;
  }
  R.carrier = -1;
  if (g.heldBy >= 0) return void (g.walkTo = null);
  const c = guyCentre(w, g);
  const ground = (P.flags[g.footL] | P.flags[g.footR]) & PF.GROUND;
  let best: Creature | null = null,
    bd: number = WALK.boardDist;
  for (const cr of w.creatures) {
    if (!cr.alive || cr.bridge || cr.aboard || cr.id === R.spent || w.t - cr.bornAt < WALK.boardAge || cr.stats.mass < 6) continue;
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const i of cr.ids) (x0 = Math.min(x0, P.x[i])), (x1 = Math.max(x1, P.x[i])), (y0 = Math.min(y0, P.y[i])), (y1 = Math.max(y1, P.y[i]));
    if (y0 > c.y + 120 || y1 < c.y - 160) continue;
    const gap = (c.x < x0 ? x0 - c.x : c.x > x1 ? c.x - x1 : 0) + (cr.isPiece ? 60 : 0);
    if (gap < bd) (bd = gap), (best = cr);
  }
  if (best && ground && w.t - g.offAt > 0.5) {
    const feet = Math.max(P.y[g.footL], P.y[g.footR]);
    g.perch = seatOf(w, best);
    g.ride = best.id;
    g.rideAt = w.t;
    g.climbFor = GUY.climbTime + Math.max(0, feet - P.y[g.perch] - 100) / GUY.climbSpeed + 0.4;
    g.walkTo = null;
    w.emit({ type: 'board', cr: best.id, x: c.x, y: c.y });
    return;
  }
  // on foot: onward, but not over an edge or into trouble
  if (!w.creatures.length) return void (g.walkTo = null); // he waits for the first drawing
  const a = lookAheadGuy(w, c.x, Math.max(P.y[g.footL], P.y[g.footR]));
  g.walkTo = a || g.mood === 'cower' ? null : c.x + 400;
  if (a && ground) {
    R.stuck = R.hurdles.find((q) => (q.kind === 'hole' || q.kind === 'cliff' || q.kind === 'spikes' || q.kind === 'pond') && q.x1 > c.x - 10 && q.x0 < c.x + 60) ?? null;
    if (R.stuck) R.stuckT += WORLD.dt;
  } else R.stuck = null;
  if (R.eraser.x > c.x - 120 && ground && !a) for (const i of g.ids) P.px[i] = P.x[i] - (WALK.guySpeed + 40) * (WORLD.dt / WORLD.substeps);
}

function lookAheadGuy(w: World, x: number, low: number): boolean {
  for (let d = 8; d < 34; d += 8) {
    const t = w.land!.floor(x + d);
    if (t > low + 60 || t < low - 34) return true;
    if (w.walk!.hurdles.some((q) => (q.kind === 'spikes' || q.kind === 'pond') && x + d > q.x0 && x + d < q.x1) && !isFinite(w.land!.deckY(x + d))) return true;
  }
  return false;
}

/** Throw him (not his ride) on an arc: dx px across, `up` px high. */
function fling(w: World, g: Guy, dx: number, up: number) {
  const h = WORLD.dt / WORLD.substeps;
  const vy = Math.sqrt(2 * w.gravity * up);
  const vx = Math.max(-700, Math.min(700, dx / ((1.75 * vy) / w.gravity)));
  for (const i of g.ids) {
    w.P.px[i] = w.P.x[i] - vx * h;
    w.P.py[i] = w.P.y[i] + vy * h;
  }
}

/** Where he sits: the top of the body near its middle, never on a waving limb or the face. */
export function seatOf(w: World, cr: Creature): number {
  const P = w.P;
  const limb = new Set<number>();
  for (const l of cr.limbs) for (const i of l.chain) if (i !== l.root) limb.add(i);
  const c = w.centroid(cr);
  let best = -1,
    bs = Infinity;
  for (const i of cr.ids) {
    if (limb.has(i) && cr.ids.length > limb.size + 2) continue;
    const s = P.y[i] + Math.abs(P.x[i] - c.x) * 0.35;
    if (s < bs) (bs = s), (best = i);
  }
  return best;
}

function deaths(w: World, g: Guy) {
  const P = w.P,
    R = w.walk!;
  const c = guyCentre(w, g);
  const s = w.land!.span(c.x);
  if (!s && c.y > WALK.startY + 700) return die(w, g, 'fell');
  if (!s) {
    const h = R.hurdles.find((q) => q.kind === 'hole' && c.x >= q.x0 && c.x <= q.x1);
    if (h && c.y > Math.max(h.y0, h.y1) + WALK.goneAt) return die(w, g, 'fell');
  }
  for (const h of R.hurdles) if (h.kind === 'spikes' && g.ride < 0 && c.x > h.x0 && c.x < h.x1 && Math.max(P.y[g.footL], P.y[g.footR]) > h.y0 - HAZ.spikeH + 4 && !isFinite(w.land!.deckY(c.x))) return die(w, g, 'spiked');
  for (const b of w.bodies) {
    if (!b.alive || b.kind !== 'boulder' || (b.data.sleep ?? 0) > w.t) continue;
    const v = F.hypot(b.x - b.sx, b.y - b.sy) / WORLD.dt;
    if (v > 60 && w.t > g.hopUntil && g.ids.some((i) => F.hypot(P.x[i] - b.x, P.y[i] - b.y) < b.r + GUY.radius)) {
      if (b.data.bowled || g.ride < 0) return die(w, g, 'squashed');
      // the first time it only bowls him off his ride, right over the top of it
      b.data.bowled = 1;
      g.hopFrom = g.ride;
      dismount(g);
      g.offAt = w.t;
      g.hopUntil = w.t + 1.1;
      fling(w, g, 90, 190);
      setMood(w, g, 'flail');
      w.emit({ type: 'bowled', x: c.x, y: c.y });
      return;
    }
  }
  // spikes take the feet off whoever stands in them
  if ((w.steps & 3) === 0) {
    const C = w.C;
    for (const cr of w.creatures) {
      if (!cr.alive || cr.bridge) continue;
      for (const h of R.hurdles) {
        if (h.kind !== 'spikes') continue;
        const on = (i: number) => P.x[i] > h.x0 && P.x[i] < h.x1 && P.y[i] > h.y0 - HAZ.spikeH;
        if (!cr.ids.some(on)) continue;
        let n = 0;
        for (const q of cr.cons) if (n < 2 && !C.dead[q] && (on(C.a[q]) || on(C.b[q]))) w.cut(q, 'spike'), n++, (cr.face.hurt = 1);
      }
    }
  }
}

/** Second wind: put him back on solid ground with the Eraser well behind. */
export function secondWind(w: World) {
  const R = w.walk!;
  R.overAt = -1;
  R.cause = '';
  R.savedAt = w.t;
  let x = R.far;
  while (!isFinite(w.land!.y(x)) || R.hurdles.some((h) => (h.kind === 'spikes' || h.kind === 'pond') && x > h.x0 - 20 && x < h.x1 + 20)) x -= 20;
  R.eraser.x = x - WALK.eraserLag;
  for (const b of w.bodies) if (b.alive && b.data.threat && Math.abs(b.x - x) < 500) b.alive = false;
  w.guy = spawnGuy(w, x, w.land!.y(x));
  R.ink = WALK.inkMax;
  w.emit({ type: 'secondWind', x, y: w.land!.y(x) });
}

/** Ink trickles back with every metre walked (game layer calls it with metres gained). */
export const inkFor = (m: number) => m * WALK.inkPerMetre;

void ACT;
void LEVEL;
void WATER;
export type { Deck, Pt };
