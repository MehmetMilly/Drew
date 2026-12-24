// The Long Walk on screen (design.md §12): the camera, the pen, time that nearly stops while you
// draw, births, and everything that gets shouted. The rules are in sim/walk.ts.
import { BITS, DUEL, META, WALK, WALKVIEW, WORLD } from '../tuning';
import { World, type SimEvent } from '../sim/world';
import { metres, startWalk, type Friend, type Hurdle, type Sign, type WalkDef, type WalkRun } from '../sim/walk';
import { guyCentre } from '../sim/littleguy';
import { arm, startDuel } from '../sim/duel';
import { Bits, type Bit } from './bits';
import { drawGear, drawQuick } from './gear';
import type { Creature } from '../sim/creature';
import { NAMES } from '../sim/names';
import type { LivePt } from '../input/pen';
import { strokeWidths, type WetStroke } from '../game/ink';
import { crayon } from '../render/crayons';
import { crayonShape } from './ground';
import { WalkPainter } from './paint';
import { atHome, placeAt, type View } from './scenery';
import type { Screen } from './screen';
import { Says, verdict, type LineKey } from './says';
import type { Mood } from '../render/face';
import { aThing } from './things';
import { drawExit, leavesAt } from './exit';
import { gagFor, GAG_SURE, type Gag } from './knows';
import { drawAct, drawTry, drawWish } from './acts';

type Pt = { x: number; y: number };

export interface Drawn {
  name: string;
  strokes: Pt[][];
  color: number;
  label: string | null;
  p: number;
  temper: Creature['temper'];
  /** where it got hurt, in the coordinates of `strokes` */
  scars: [number, number][];
  /** creature id in the world */
  id: number;
  /** metres walked when it was born, and how far it came along */
  at: number;
  went: number;
  /** someone from Home: their id there */
  home: string | null;
  /** it has a body worth keeping (not just a line across a hole) */
  somebody: boolean;
}

export interface Companion extends Friend {
  id: string;
  label: string | null;
  p: number;
  temper?: Creature['temper'];
  scars: [number, number][];
}

export interface RunEnd {
  metres: number;
  cause: string;
  time: number;
  /** everyone the player drew this walk, in order, with whether they were still going at the end */
  cast: (Drawn & { alive: boolean; wished: boolean })[];
  /** rescued strangers: indices into def.friends */
  rescued: number[];
  crayons: number;
  best: boolean;
}

export interface WalkHooks {
  metres(m: number): void;
  place(name: string): void;
  born(first: boolean): void;
  /** it has just happened: `leaves` s until he is off */
  gone(cause: string, leaves: number): void;
  over(r: RunEnd): void;
  sound(e: SimEvent, w: World): void;
  /** the pen moved: speed px/s (0: lifted) */
  pen(speed: number): void;
  dry(): void;
  frame(w: World, scale: number): void;
  guess(strokes: Pt[][]): { label: string; p: number }[];
  /** he got the thing he asked for */
  granted(thing: string): void;
  /** a drawing played its trick */
  gag(label: string, g: Gag): void;
  /** a dare is settled: who the player drew, and whether it is still standing */
  fought(won: boolean, mine: Drawn, bonks: number): void;
}

const DT = WORLD.dt;
/** s from the end to the card */
const CARD_AFTER = 2.45;

/** What the board on the door says, one house every thousand metres. */
const MOVED = ['we moved!', 'moved again!', 'so sorry!', 'not here!', 'nearly!', 'still no!', 'ha ha!', 'go away!', 'last one!', 'oops, no!'];

export class WalkGame {
  world!: World;
  R!: WalkRun;
  painter: WalkPainter;
  cam = { x: 0, y: 0, w: WALKVIEW.width };
  private vel = { x: 0, y: 0, w: 0 };
  view: View = { x: 0, y: 0, k: 1, w: 560, h: 1000 };
  scale = 1; // of time
  private wet: WetStroke[] = [];
  private live: WetStroke | null = null;
  private lastUp = -9;
  private downAt = { x: 0, y: 0, t: 0 };
  private wetLen = 0;
  private now = 0;
  private acc = 0;
  private seen = 0;
  private lastM = 0;
  private placeIdx = -1;
  /** crayon colours the player owns; each newborn takes the next */
  box: number[] = [0, 1, 2, 3, 4, 5];
  private colorAt = 0;
  cast: Drawn[] = [];
  private crayons = 0;
  private birthCam: { cr: number; t0: number; life: number; zoom: number } | null = null;
  private says = new Says(Math.random);
  private shoutAt = 0;
  private overT = -1;
  private told = false;
  private freeze = 0;
  /** hurdles already explained to this player */
  taught = new Set<string>();
  onTaught: ((k: string) => void) | null = null;
  best = 0;
  /** scene runs but nothing is happening yet */
  idle = true;
  paused = false;
  private ghost: { x: number; y: number; t0: number; cause: string } | null = null;
  /** the world slows down for a close shave until then */
  private slowUntil = -9;
  /** a new place, announced once nobody is talking */
  private pending: string | null = null;
  /** tricks waiting for the introductions to be over, and those already played */
  private gags: { cr: number; label: string; at: number }[] = [];
  private played = new Set<string>();
  private act: { cr: number; g: Gag; t0: number } | null = null;
  private guyUntil = -9;
  private wishAt = 0;
  private openedAt = 0;
  private triedAt = -1;
  private bored = 0;
  private stub: { x: number; y: number; t0: number } | null = null;
  /** nobody has ever drawn anything here: show how after a moment */
  novice = false;
  private inkShown = 1;
  private inkLow = 0;
  private stuckShownFor = 0;
  private carry: Companion | null = null;
  /** the thing he is asking for */
  wish: string | null = null;
  /** names already in use, at Home and on this walk */
  taken = new Set<string>();
  private wished = new Set<number>();
  /** particle → whose it is and where it sat in their drawing */
  private grain = new Map<number, { d: Drawn; x: number; y: number }>();

  constructor(
    private s: Screen,
    private hooks: WalkHooks,
  ) {
    this.painter = new WalkPainter(new World({ floor: false }));
    this.start({ seed: 1 });
  }

  get drawing() {
    return !!this.live || this.wet.length > 0;
  }
  get metresNow() {
    return this.lastM;
  }

  get color() {
    return this.box[this.colorAt % this.box.length];
  }
  nextColor() {
    this.colorAt++;
  }

  start(def: WalkDef, carry: Companion | null = null) {
    const w = new World({ floor: false, wide: 3200, seed: def.seed });
    startWalk(w, def);
    this.carry = carry;
    this.best = def.best ?? 0;
    this.reset(w);
    if (this.best > 60) this.R.signs.push({ x: this.best * WALK.metre, y: NaN, kind: 'best', text: 'best!' });
    this.homeSeen = this.movedSeen = 0;
    MOVED.forEach((text, k) => this.R.signs.push({ x: (k + 1) * 1000 * WALK.metre, y: NaN, kind: 'home', text }));
    for (const g of def.graves ?? []) this.R.signs.push({ x: g.metres * WALK.metre, y: NaN, kind: 'grave', text: g.text });
    this.painter.guyAct = carry ? 'none' : 'wave';
  }

  /** A dare: somebody is waiting on a scrap of ground. The player gets about as much ink. */
  startDare(foe: Companion, seed: number) {
    const w = new World({ floor: false, wide: 3200, seed });
    startDuel(w, { seed, foe });
    this.carry = null;
    this.best = 0;
    this.limit = Math.max(DUEL.inkMin, Math.min(DUEL.inkMax, DUEL.inkMul * foe.strokes.reduce((a, s) => a + lenOf(s), 0)));
    this.reset(w);
    const cr = w.creatures[w.duel!.foe];
    if (cr) {
      if (foe.temper) cr.temper = foe.temper;
      cr.face.doubleBlink = false;
      if (foe.scars.length) this.painter.creatures.patch(cr, foe.scars.map(([x, y]) => ({ x: DUEL.foeX + x, y: WALK.startY - 7 + y })));
    }
    this.boastAt = 2.2;
    this.painter.guyAct = 'wave';
  }
  private limit = 0;
  private boastAt = 0;

  private reset(w: World) {
    atHome(null);
    this.grain.clear();
    this.wished.clear();
    this.world = w;
    this.R = w.walk!;
    this.painter.reset(w);
    this.wet = [];
    this.live = null;
    this.wetLen = 0;
    this.seen = 0;
    this.lastM = 0;
    this.placeIdx = -1;
    this.cast = [];
    this.crayons = 0;
    this.birthCam = null;
    this.overT = -1;
    this.told = false;
    this.ghost = null;
    this.slowUntil = -9;
    this.pending = null;
    this.gags = [];
    this.later = [];
    this.played.clear();
    this.act = null;
    this.guyUntil = -9;
    this.wishAt = 0;
    this.openedAt = this.now;
    this.triedAt = -1;
    this.bored = 0;
    this.stub = null;
    this.quick = null;
    this.quickDone = false;
    if (!this.world.duel) this.bits.reset(this.R.def.seed, this.R.startX);
    this.acc = 0;
    this.scale = 1;
    this.idle = true;
    this.inkShown = 1;
    this.stuckShownFor = 0;
    const t = this.target();
    Object.assign(this.cam, t);
    this.vel = { x: 0, y: 0, w: 0 };
  }

  /** The friend who comes along from the start hops in from the left. */
  release() {
    const f = this.carry;
    if (!f) return;
    this.carry = null;
    this.bring(f, -150);
  }

  /** Note where every bit of it sits in the drawing, so wounds can be found again at Home. */
  private remember(cr: Creature, d: Drawn, ox: number, oy: number) {
    this.cast.push(d);
    for (const i of cr.ids) this.grain.set(i, { d, x: this.world.P.x[i] - ox, y: this.world.P.y[i] - oy });
  }

  private wound(x: number, y: number) {
    const P = this.world.P;
    let best = null as { d: Drawn; x: number; y: number } | null,
      bd = 26;
    for (const [i, q] of this.grain) {
      const d = Math.hypot(P.x[i] - x, P.y[i] - y);
      if (d < bd) (bd = d), (best = q);
    }
    if (!best) return;
    const S = best.d.scars;
    if (S.length < 6 && !S.some((s) => Math.hypot(s[0] - best!.x, s[1] - best!.y) < 34)) S.push([Math.round(best.x), Math.round(best.y)]);
  }

  private bring(f: Companion, x: number) {
    const y = this.world.land!.y(x);
    const made = this.world.addStrokes(f.strokes.map((s) => s.map((p, k) => ({ x: x + p.x, y: y - 8 + p.y, t: k * 0.01 }))), 0, f.color, true);
    const cr = made[0];
    if (!cr) return;
    cr.name = cr.firstName = f.name;
    if (f.temper) cr.temper = f.temper;
    if (f.scars.length) this.painter.creatures.patch(cr, f.scars.map(([sx, sy]) => ({ x: x + sx, y: y - 8 + sy })));
    this.remember(cr, { name: f.name, strokes: f.strokes, color: f.color, label: f.label, p: f.p, temper: cr.temper, scars: f.scars.slice(), id: cr.id, at: 0, went: 0, home: f.id, somebody: true }, x, y - 8);
    this.idle = false;
    this.painter.fx.burst(x, y - 30, 16, '#fff', { shape: 'puff', r: 9, g: -40, speed: 160 });
  }

  // ---------------------------------------------------------------- the camera

  private viewH() {
    return this.s.h / (this.s.w / this.cam.w);
  }

  /** Both of them, and the edges they might go over. */
  private ringside(): { x: number; y: number; w: number } {
    const w = this.world,
      D = w.duel!;
    const wide = this.s.w > this.s.h;
    const tall = wide ? (WALKVIEW.tall * this.s.w) / this.s.h : 0;
    let a = -DUEL.half - 60,
      b = DUEL.half + 30;
    if (D.phase !== 'wait') {
      const xs = w.creatures.filter((c) => c.alive && !c.isPiece).map((c) => [w.centroid(c).x, c.stats.w / 2 + 70] as const);
      if (xs.length) (a = Math.max(-DUEL.half - 90, Math.min(...xs.map(([x, r]) => x - r)))), (b = Math.min(DUEL.half + 90, Math.max(...xs.map(([x, r]) => x + r))));
    }
    const W = Math.max(tall, b - a, 470);
    const H = this.s.h / (this.s.w / W);
    const ground = this.told && !wide ? DUEL.cardGround : WALKVIEW.ground - 0.06; // the card needs the lower half
    return { x: (a + b) / 2, y: WALK.startY - H * (ground - 0.5), w: W };
  }

  private target(): { x: number; y: number; w: number } {
    if (this.world.duel) return this.ringside();
    const w = this.world,
      R = this.R,
      g = w.guy!;
    const wide = this.s.w > this.s.h;
    const baseW = wide ? (WALKVIEW.tall * this.s.w) / this.s.h : WALKVIEW.width;
    const c0 = g.alive ? guyCentre(w, g) : null;
    if (!c0 && this.ghost) {
      // he goes in the middle of the picture, whatever else is happening
      const G = this.ghost;
      const W = baseW * 0.68,
        H = this.s.h / (this.s.w / W);
      return { x: G.x, y: G.y - 70 - H * 0.02, w: W };
    }
    const gx = c0?.x ?? R.far;
    const wideOf = (px: number) => px * (baseW / WALKVIEW.width);
    let W: number,
      x: number;
    const h = R.stuck;
    if (h && g.alive && h.x1 > gx - 40) {
      // fit the whole problem: from him to the far side
      const a = Math.min(gx - 110, h.x0 - 150),
        b = h.x1 + 150;
      W = Math.max(baseW, Math.min(WALKVIEW.widest, (b - a) * 1.04));
      x = (a + b) / 2;
    } else {
      // close on an easy stretch, back for what is coming and for who comes along behind
      const ride = w.creatures[g.ride];
      const size = ride?.alive ? ride.stats.size : 120;
      const tall = ride?.alive ? ride.stats.h + 80 : 0;
      W = Math.max(wideOf(WALKVIEW.close), Math.min(WALKVIEW.widest, size / WALKVIEW.fill, 640), tall * (this.s.w / this.s.h) * 1.7);
      let ahead = 0;
      for (const q of R.hurdles) if (!q.passed && q.x1 > gx && q.x0 - gx < WALKVIEW.ahead) ahead = Math.max(ahead, Math.min(WALKVIEW.ahead, q.x0 - gx + (q.kind === 'hole' || q.kind === 'pond' ? Math.min(240, q.x1 - q.x0) : 60)));
      for (const b of w.bodies) if (b.alive && b.data.threat && (b.data.sleep ?? 0) < w.t && b.x > gx && b.x - gx < WALKVIEW.ahead + 160) ahead = Math.max(ahead, b.x - gx + 40);
      let back = 0;
      for (const cr of w.creatures) {
        if (!cr.alive || cr.id === g.ride || cr.bridge || cr.isPiece) continue;
        const d = gx - w.centroid(cr).x;
        if (d > 0 && d < WALKVIEW.tail + 120) back = Math.max(back, Math.min(WALKVIEW.tail, d + cr.stats.w * 0.4));
      }
      if (ahead) W = Math.max(W, baseW);
      const left = Math.max(W * (0.5 - WALKVIEW.lead), back),
        right = Math.max(W * (0.5 + WALKVIEW.lead) * (back ? 0.86 : 1), ahead);
      W = Math.max(W, Math.min(WALKVIEW.widest, left + right));
      x = gx - Math.min(left, W * 0.5) + W / 2;
    }
    let gy = w.land!.y(gx);
    if (!isFinite(gy)) gy = h ? Math.max(h.y0, h.y1) : this.cam.y + this.viewH() * (WALKVIEW.ground - 0.5);
    if (h) gy = Math.max(h.y0, h.y1);
    const H = this.s.h / (this.s.w / W);
    return { x, y: gy - H * (WALKVIEW.ground - 0.5), w: W };
  }

  private moveCam(dt: number) {
    let t = this.target();
    let k = 7;
    const b = this.birthCam;
    if (b) {
      const cr = this.world.creatures[b.cr];
      const age = this.now - b.t0;
      if (!cr?.alive || age > b.life) this.birthCam = null;
      else {
        const hv = this.painter.creatures.headView(cr, 1);
        const c = this.world.centroid(cr);
        const w = Math.max(cr.stats.size * 1.7, t.w * b.zoom);
        const H = this.s.h / (this.s.w / w);
        t = { x: (hv.hx + c.x * 2) / 3, y: c.y - H * 0.06, w };
        k = 13;
      }
    }
    if (this.live || this.wet.length) return; // the page holds still under the pen
    const step = Math.min(0.05, dt);
    // critically damped springs
    if (this.ghost) k = 9;
    const ring = !!this.world.duel;
    if (ring) k = 11;
    for (const q of ['x', 'y', 'w'] as const) {
      const kk = q === 'x' || b || this.ghost ? k : k * (ring ? 0.85 : q === 'y' ? 0.7 : 0.45);
      const a = kk * kk * (t[q] - this.cam[q]) - 2 * kk * this.vel[q];
      this.vel[q] += a * step;
      this.cam[q] += this.vel[q] * step;
    }
  }

  private setView() {
    const k = this.s.w / this.cam.w; // css px per world px
    const sh = this.painter.fx.shake;
    const h = this.s.h / k;
    const sx = sh * Math.sin(this.now * 71),
      sy = sh * Math.cos(this.now * 83);
    this.view = { x: this.cam.x - this.cam.w / 2 + sx, y: this.cam.y - h / 2 + sy, k: k * this.s.dpr, w: this.cam.w, h };
  }

  private toCss(p: Pt): Pt {
    const k = this.s.w / this.cam.w;
    return { x: (p.x - this.view.x) * k, y: (p.y - this.view.y) * k };
  }
  /** Where he is on the screen, or where he was. */
  himAt(): Pt {
    const h = this.painter.guy.head;
    return this.toCss(this.ghost ? { x: this.ghost.x, y: this.ghost.y - 36 } : h.x || h.y ? h : { x: this.cam.x, y: this.cam.y });
  }
  groundAt(): number {
    return this.toCss({ x: 0, y: this.cam.y + this.view.h * (WALKVIEW.ground - 0.5) }).y;
  }

  toWorld(cx: number, cy: number): Pt {
    const k = this.s.w / this.cam.w;
    const h = this.s.h / k;
    return { x: this.cam.x - this.cam.w / 2 + cx / k, y: this.cam.y - h / 2 + cy / k };
  }

  // ------------------------------------------------------------------- the pen

  private get budget() {
    if (this.quick) return DUEL.armInk;
    if (this.world.duel) return this.limit;
    return this.cast.length ? this.R.ink : WALKVIEW.firstInk;
  }

  down(p: LivePt) {
    if (this.paused || this.overT >= 0 || !this.world.guy?.alive) return;
    if (this.world.duel && this.cast.length && !this.quick) return this.poke(p); // it is out of your hands now
    this.downAt = { x: p.x, y: p.y, t: this.now };
    this.live = { pts: [p], upAt: Infinity, width: null };
  }

  move(pts: LivePt[]) {
    const s = this.live;
    if (!s) return;
    for (const p of pts) {
      const q = s.pts[s.pts.length - 1];
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < 0.8) continue;
      if (this.wetLen + d > this.budget) {
        this.inkLow = this.now;
        this.hooks.pen(0);
        break;
      }
      this.wetLen += d;
      s.pts.push(p);
      const dt = Math.max(0.004, p.t - q.t);
      this.hooks.pen(d / dt);
    }
  }

  up(p: LivePt, cancelled: boolean) {
    const s = this.live;
    this.live = null;
    this.hooks.pen(0);
    if (!s || cancelled) {
      if (s) this.wetLen -= lenOf(s.pts);
      return;
    }
    const len = lenOf(s.pts);
    const quick = this.now - this.downAt.t < 0.28;
    if (len < 7 && quick) {
      this.wetLen -= len;
      // a tap: finish what is wet, a dot on it, or a poke
      if (this.wet.length) {
        if (this.nearWet(p, 34)) {
          this.wet.push({ pts: [{ ...p }, { ...p, x: p.x + 0.6 }], upAt: this.now, width: null });
          this.lastUp = this.now;
        } else this.lastUp = -9;
        return;
      }
      this.poke(p);
      return;
    }
    s.upAt = this.now;
    s.width = strokeWidths(s.pts);
    this.wet.push(s);
    this.lastUp = this.now;
  }

  undo() {
    const s = this.wet.pop();
    if (s) this.wetLen -= lenOf(s.pts);
    this.lastUp = this.now;
  }

  private nearWet(p: Pt, r: number) {
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const s of this.wet) for (const q of s.pts) (x0 = Math.min(x0, q.x)), (x1 = Math.max(x1, q.x)), (y0 = Math.min(y0, q.y)), (y1 = Math.max(y1, q.y));
    return p.x > x0 - r && p.x < x1 + r && p.y > y0 - r && p.y < y1 + r;
  }

  /** The small ones by the road (bits.ts). */
  private bits = new Bits();
  private bitSays(b: Bit, text: string) {
    const up = b.kind === 'mole' ? 130 : b.kind === 'bell' || b.kind === 'bird' || b.kind === 'flower' ? 106 : 80;
    this.painter.fx.say('bit', text, () => (b.kind === 'bird' && b.poked > 0 && this.now - b.poked > 0.5 ? null : { x: b.x, y: b.y - up }), { size: 30, life: 1.4 });
  }
  private pokeBit(b: Bit) {
    const fresh = b.poked < 0;
    this.bitSays(b, this.bits.poke(b, this.now));
    const fx = this.painter.fx;
    this.hooks.sound({ type: 'bit', text: b.kind, t: this.world.t, x: b.x, y: b.y }, this.world);
    if (b.kind === 'flower') fx.burst(b.x, b.y - 54, 18, ['#FFC1D2', '#FFFFFF', '#FF8FB1'], { shape: 'crumb', r: 6, speed: 330, g: 160, life: 1.4 });
    if (b.kind === 'mushroom') fx.burst(b.x, b.y - 40, 12, '#EFE7FF', { shape: 'puff', r: 12, speed: 120, g: -50, life: 1.3 });
    if (b.kind === 'bird') fx.burst(b.x, b.y - 58, 5, '#BFD9EE', { shape: 'crumb', r: 5, speed: 150 });
    if (b.kind === 'bell') {
      // it does say not to. Whoever is there jumps
      const w = this.world;
      for (const cr of w.creatures) if (cr.alive && Math.abs(w.centroid(cr).x - b.x) < 420) (cr.face.surprise = 1), (cr.face.squash = 1);
    }
    if (!fresh) return;
    this.R.ink = Math.min(WALK.inkMax, this.R.ink + BITS.ink);
    fx.burst(b.x, b.y - 40, 6, crayon(this.color).deep, { shape: 'drop', r: 6, speed: 210, up: 120 });
  }

  private poke(p: Pt) {
    const w = this.world;
    const bit = w.duel ? null : this.bits.at(p.x, p.y);
    if (bit) return this.pokeBit(bit);
    for (const cr of w.creatures) {
      if (!cr.alive) continue;
      if (!cr.ids.some((i) => Math.hypot(w.P.x[i] - p.x, w.P.y[i] - p.y) < 34)) continue;
      cr.face.happy = 1.2;
      cr.face.squash = 1;
      this.creatureSays(cr, this.says.line('poke'));
      w.emit({ type: 'poke', cr: cr.id, x: p.x, y: p.y });
      this.painter.fx.burst(p.x, p.y, 5, crayon(cr.color).deep, { shape: 'heart', r: 7, g: -120, speed: 90 });
      return;
    }
  }

  /** A dare: whatever was drawn starts on the left of the scrap, clear of the challenger. */
  private corner(strokes: LivePt[][]): LivePt[][] {
    const D = this.world.duel!;
    const foe = this.world.creatures[D.foe];
    let x0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const s of strokes) for (const p of s) (x0 = Math.min(x0, p.x)), (x1 = Math.max(x1, p.x)), (y1 = Math.max(y1, p.y));
    const right = DUEL.foeX - (foe?.stats.w ?? 0) / 2 - 24;
    let dx = Math.min(0, right - x1);
    dx = Math.max(dx, D.x0 + 30 - (x0 + x1) / 2); // its middle stays over the ground
    const dy = Math.min(0, WALK.startY - 8 - y1);
    return dx || dy ? strokes.map((s) => s.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy }))) : strokes;
  }

  /** The ink is dry: whatever was drawn wakes up. */
  private birth() {
    if (this.quick) return this.arm();
    const strokes = this.world.duel ? this.corner(this.wet.map((s) => s.pts)) : this.wet.map((s) => s.pts);
    this.wet = [];
    const used = this.wetLen;
    this.wetLen = 0;
    const w = this.world,
      fx = this.painter.fx;
    const first = !this.cast.length;
    if (!first) this.R.ink = Math.max(0, this.R.ink - used);
    if (strokes.length === 1 && lenOf(strokes[0]) < 20) return;
    const color = this.color;
    const before = w.events.length;
    const made = w.addStrokes(strokes, 0, color);
    const c = crayon(color);
    this.hooks.dry();
    for (const cr of made) {
      const o = w.centroid(cr);
      if (this.taken.has(cr.firstName)) cr.firstName = cr.name = this.freeName(cr);
      this.taken.add(cr.firstName);
      fx.ring(o.x, o.y, Math.max(80, cr.stats.size * 0.8), c.fill, 0.5);
      fx.burst(o.x, o.y, first ? 44 : 22, [c.fill, c.deep, c.fill], { speed: 620, r: 8, life: 0.9, spread: cr.stats.size * 0.3, up: 200, back: true });
      const seen = this.hooks.guess(cr.page);
      const hit = this.wish ? seen.slice(0, META.wishTop).find((q) => q.label === this.wish && q.p >= META.wishP) : undefined;
      const top = hit ?? seen[0];
      const label = top && (hit || top.p > META.sure) ? top.label : null;
      const box = bounds(cr.page);
      this.remember(cr, { name: cr.firstName, strokes: homeStrokes(cr.page), color, label, p: top?.p ?? 0, temper: cr.temper, scars: [], id: cr.id, at: metres(w), went: 0, home: null, somebody: cr.rooms.length > 0 || cr.strokes.length > 1 || cr.lumps.length > 0 }, box.cx, box.y1);
      this.painter.plates.push({ cr: cr.id, title: cr.firstName, sub: hit ? `${aThing(hit.label)}! just what he wanted` : verdict(label, top?.p ?? 0, Math.random()), t0: this.now + 0.16, life: first ? 2.1 : 1.6, tilt: (Math.random() - 0.5) * 0.14 });
      if (this.painter.plates.length > 1) this.painter.plates.shift();
      if (first) this.birthCam = { cr: cr.id, t0: this.now, life: 1.25, zoom: 0.62 };
      if (hit) {
        this.wished.add(cr.id);
        this.R.ink = Math.min(WALK.inkMax, this.R.ink + META.wishInk);
        fx.burst(o.x, o.y, 30, ['#F2C230', '#FFE08A', '#FFFFFF'], { shape: 'star', r: 10, speed: 560, up: 280, life: 1.2 });
        cr.face.happy = 1.5;
        this.hooks.granted(hit.label);
      }
      if (w.guy?.alive && !w.duel) {
        this.guySays(hit ? this.says.line('wished') : this.says.meet(label), 0.2);
        const gag = gagFor(top?.label ?? null);
        if (gag && top!.p > GAG_SURE && !this.played.has(top!.label)) this.gags.push({ cr: cr.id, label: top!.label, at: this.now + (first ? 4.6 : 3.4) });
      }
    }
    if (made.length) {
      this.nextColor();
      this.painter.guyAct = 'none';
      if (first) (this.idle = false), (this.freeze = 0.05);
      this.hooks.born(first);
    } else if (w.events.slice(before).some((e) => e.type === 'graft')) this.nextColor();
  }

  /** the moment in a dare to scribble something more: when it began (s) */
  private quick: { t0: number } | null = null;
  private quickDone = false;

  /** Time to scribble something. Whatever it is goes to the fighter. */
  private quickly(now: number) {
    const D = this.world.duel;
    if (!D) return;
    if (!this.quickDone && D.phase === 'fight' && this.world.t - D.at > DUEL.armAt) {
      this.quickDone = true;
      this.quick = { t0: now };
      this.painter.fx.words = [];
      this.hooks.sound({ type: 'quick', t: this.world.t }, this.world);
    }
    if (!this.quick) return;
    if (D.phase !== 'fight') return void ((this.quick = null), (this.wet = []), (this.live = null), (this.wetLen = 0));
    if (now - this.quick.t0 > DUEL.armFor) {
      // the bell again: whatever is on the page counts
      if (this.live) this.wet.push(this.live), (this.live = null), this.hooks.pen(0);
      this.arm();
    }
  }

  private arm() {
    const strokes = this.wet.map((s) => s.pts);
    this.quick = null;
    this.wet = [];
    this.wetLen = 0;
    if (strokes.reduce((a, s) => a + lenOf(s), 0) < 24) return;
    this.gearColor = this.color;
    if (arm(this.world, strokes)) this.nextColor(), this.hooks.dry();
  }
  private gearColor = 0;

  // ----------------------------------------------------------------- shouting

  /** Nobody shares a name with someone at Home. */
  private freeName(cr: Creature): string {
    for (let k = 1; k < NAMES.length; k++) {
      const n = NAMES[(cr.seed + k * 7) % NAMES.length];
      if (!this.taken.has(n)) return n;
    }
    return `${cr.firstName} II`;
  }

  /** s until the name card on screen is gone: nobody talks over an introduction */
  private get cards() {
    let t = 0;
    for (const p of this.painter.plates) t = Math.max(t, p.t0 + p.life - this.now);
    return t;
  }

  /** The highest anybody reaches around x: lines stand above that, never over a face. */
  private crest(x: number, y: number): number {
    const w = this.world,
      P = w.P;
    let top = y;
    for (const cr of w.creatures) {
      if (!cr.alive || cr.bridge) continue;
      for (const i of cr.ids) if (P.y[i] < top && Math.abs(P.x[i] - x) < 95) top = P.y[i];
    }
    const g = this.painter.guy.head;
    if (w.guy?.alive && Math.abs(g.x - x) < 95) top = Math.min(top, g.y - 14);
    return Math.max(top, y - 230);
  }

  /** `prio` 2: news that will not wait for a name card. */
  guySays(text: string, wait = 0, prio = 1) {
    const w = this.world,
      G = this.painter.guy;
    const hold = prio > 1 ? wait : Math.max(wait, this.cards);
    if (prio > 1) this.painter.plates = []; // never one on top of the other
    const said = this.painter.fx.say('guy', text, () => (w.guy?.alive ? { x: G.head.x, y: this.crest(G.head.x, G.head.y) - 44, mx: G.head.x, my: G.head.y - 14 } : null), { wait: hold, size: WALKVIEW.talk, prio });
    if (said) G.say(0.5 + text.length * 0.04 + hold);
  }

  creatureSays(cr: Creature, text: string, wait = 0, prio = 0) {
    const P = this.painter;
    const hold = Math.max(wait, this.cards);
    const said = P.fx.say('cr' + cr.id, text, () => {
      if (!cr.alive) return null;
      let h: { hx: number; hy: number; r: number } = P.creatures.look(cr).hv;
      if (!h.hx && !h.hy) {
        const c = this.world.centroid(cr); // not painted yet
        h = { hx: c.x, hy: c.y - 20, r: 20 };
      }
      return { x: h.hx, y: this.crest(h.hx, h.hy - h.r) - 42, mx: h.hx, my: h.hy - h.r * 0.6 };
    }, { wait: hold, size: WALKVIEW.talk, prio });
    if (said) P.creatures.look(cr).rig.say(0.4 + text.length * 0.04 + hold);
  }

  private hear() {
    const w = this.world,
      fx = this.painter.fx,
      S = this.says;
    for (; this.seen < w.events.length; this.seen++) {
      const e = w.events[this.seen];
      const cr = e.cr !== undefined ? w.creatures[e.cr] : undefined;
      const x = e.x ?? 0,
        y = e.y ?? 0;
      this.hooks.sound(e, w);
      switch (e.type) {
        case 'bridge':
          if (cr) {
            this.painter.plates = this.painter.plates.filter((p) => p.cr !== cr.id);
            this.creatureSays(cr, S.line('bridge'), 0.15);
            fx.burst(cr.bridge?.x0 ?? x, y, 5, '#fff', { shape: 'puff', r: 7, g: -30, speed: 90 });
          }
          break;
        case 'swift': {
          const n = e.v ?? 1;
          this.guySays(n > 1 ? `${['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][Math.min(9, n)]} in a row!` : S.line('swift'), 0.05, 2);
          this.cheer(1.6);
          fx.burst(x, y - 60, 10 + 6 * Math.min(4, n), ['#F2C230', '#FFFFFF', '#FF9BB0', '#8CC4F8'], { shape: 'star', r: 8, speed: 420, up: 240 });
          break;
        }
        case 'crossed':
          this.guySays(S.line('crossed'), 0.05, 2);
          this.cheer(1.1);
          fx.burst(x, y - 40, 8, ['#F2C230', '#FFFFFF'], { shape: 'star', r: 7, speed: 300, up: 180 });
          break;
        case 'gasp':
          this.slowUntil = this.now + 0.75;
          fx.shake = Math.max(fx.shake, 9);
          fx.burst(x, y, 20, ['#FF9BB0', '#E57A93', '#FFFFFF'], { shape: 'crumb', r: 8, speed: 420, up: 160 });
          fx.say('chomp', 'CHOMP', () => ({ x: x + 10, y: y - 60 }), { size: 58, life: 0.8, loud: true });
          this.guySays(S.line('gasp'), 0.85, 2);
          break;
        case 'stub':
          this.stub = { x: this.painter.guy.head.x, y: this.painter.guy.head.y, t0: this.now + 0.5 };
          this.guySays(S.line('stub'), 0.1);
          break;
        case 'aboard':
          if (cr) this.creatureSays(cr, S.line('aboard'), 0.25);
          break;
        case 'bowled':
          fx.shake = Math.max(fx.shake, 10);
          fx.burst(x, y, 12, ['#ECE6D8', '#FFFFFF'], { shape: 'star', r: 8, speed: 380 });
          this.guySays(S.line('bowled'), 0, 2);
          this.freeze = 0.05;
          break;
        case 'letgo':
          if (cr) this.creatureSays(cr, S.line('letgo'));
          break;
        case 'tear':
          this.wound(x, y);
          break;
        case 'graft':
          if (cr) this.creatureSays(cr, S.line('graft')), fx.burst(x || w.centroid(cr).x, w.centroid(cr).y, 12, crayon(cr.color).fill, { speed: 240 });
          break;
        case 'piece':
          if (cr && w.guy?.alive) this.creatureSays(cr, S.line('piece'), 0.35);
          break;
        case 'board':
          fx.burst(x, y + 20, 4, '#fff', { shape: 'puff', r: 6, g: -20, speed: 80 });
          break;
        case 'leap':
          if (cr) {
            const b = w.centroid(cr);
            fx.burst(b.x, b.y + cr.stats.h / 2, 5, '#fff', { shape: 'puff', r: 8, g: -30, speed: 110, up: 10 });
            if (cr.id === w.guy?.ride && (e.v ?? 0) > 130 && this.shout(2.5)) this.guySays(S.line('leap'), 0, 0);
          }
          break;
        case 'stuck': {
          const k = e.text === 'hole' ? 'stuckHole' : e.text === 'wall' ? 'stuckWall' : e.text === 'spikes' ? 'stuckSpikes' : 'stuckPond';
          if (cr) this.creatureSays(cr, S.line(k), 0, 1);
          this.stuckShownFor = 0;
          break;
        }
        case 'boom':
          fx.shake = Math.max(fx.shake, 17);
          fx.ring(x, y, 190, '#FFB02E', 0.45);
          fx.ring(x, y, 130, '#FFFFFF', 0.3);
          fx.burst(x, y, 26, ['#1B1B1F', '#E23B2E', '#FFB02E'], { speed: 620, r: 8, shape: 'crumb', up: 260 });
          fx.burst(x, y, 12, '#5b5563', { shape: 'puff', r: 17, speed: 190, g: -60, life: 0.9 });
          fx.splat(x, w.land!.floor(x), 40, '#2A2630');
          this.scar('soot', x, y, 330);
          break;
        case 'smash':
        case 'snip':
          fx.shake = Math.max(fx.shake, 5);
          if (cr) this.creatureSays(cr, S.line('hurt'));
          if (e.type === 'smash' && cr) this.painter.creatures.mark(cr, 'bump');
          fx.burst(x, y, 9, '#1B1B1F', { shape: 'dash', r: 6, speed: 330 });
          break;
        case 'shatter':
          fx.shake = Math.max(fx.shake, 9);
          fx.burst(x, y, 18, ['#ECE6D8', '#FFFFFF', '#CFC7B4'], { shape: 'crumb', r: 9, speed: 480, up: 240 });
          if (cr) this.creatureSays(cr, S.line('shatter'), 0.1), this.painter.creatures.mark(cr, 'bump');
          this.freeze = 0.05;
          break;
        case 'jam':
          fx.burst(x, y, 10, ['#D9DEE6', '#FFFFFF'], { shape: 'star', r: 8, speed: 300 });
          if (cr) this.creatureSays(cr, S.line('jam'));
          break;
        case 'throw':
          if (cr) this.creatureSays(cr, S.line('throwIt'));
          break;
        case 'stamp':
          if (Math.abs(x - this.cam.x) < 500) {
            fx.shake = Math.max(fx.shake, 7);
            fx.burst(x, y + 32, 8, '#fff', { shape: 'puff', r: 9, g: -20, speed: 230, up: 20 });
            this.scar('nope', x, y, 130);
          }
          break;
        case 'rub':
          fx.burst(x, y, 2, ['#FF9BB0', '#E57A93'], { shape: 'crumb', r: 5, speed: 240 });
          break;
        case 'rescue':
          fx.burst(x, y, 26, ['#F2C230', '#FFFFFF', '#FF9BB0', '#8CC4F8'], { shape: 'star', r: 9, speed: 460, up: 260 });
          if (cr) {
            this.painter.plates = [{ cr: cr.id, title: cr.firstName, sub: 'comes home with you', t0: this.now + 0.3, life: 1.8, tilt: -0.06 }];
            this.creatureSays(cr, S.line('freed'), 0.2);
          }
          break;
        case 'pickup':
          fx.burst(x, y, 14, e.text === 'ink' ? ['#2B2B33', '#F2C230'] : ['#FFC1C1', '#C9F76F', '#8CC4F8', '#F2C230'], { shape: e.text === 'ink' ? 'drop' : 'star', r: 7, speed: 330, up: 170 });
          if (e.text === 'crayon') this.crayons++;
          break;
        case 'plane':
          this.painter.planes.push({ x: x + 260, y, vx: -520 });
          if (this.shout(1)) this.guySays(S.line('bomb'), 0.8, 2);
          break;
        case 'rumble':
          if (this.shout(1)) this.guySays(S.line('ball'), 0.1, 2);
          fx.shake = Math.max(fx.shake, 4);
          break;
        case 'snipsCome':
          if (this.shout(1)) this.guySays(S.line('snips'), 0.05, 2);
          break;
        case 'eraserWakes':
          this.guySays(S.line('wakes'), 0.6, 2);
          this.painter.peekAt = this.now;
          break;
        case 'big':
          fx.words = fx.words.filter((q) => q.loud);
          this.guySays(S.line(e.text as 'cat'), { cat: 0.5, moon: 1.1, sneeze: 0.7, stampede: 1.5, rain: 0.8 }[e.text!] ?? 0, 2);
          if (e.text === 'stampede') this.later.push([this.now + 5.6, 'stampedeBack'], [this.now + 8.1, 'stampedeBug']);
          if (e.text === 'sneeze') for (const [d, q] of [[0.55, 'ah...'], [1.15, 'AAH...']] as const) fx.say('ah' + q, q, () => ({ x: this.cam.x + 20, y: this.cam.y - this.view.h * 0.24 }), { size: d > 1 ? 66 : 44, life: 0.55, wait: d, loud: true });
          break;
        case 'swat':
          fx.shake = Math.max(fx.shake, 16);
          this.freeze = 0.07;
          fx.say('swat', 'BAP', () => ({ x: this.view.x + this.view.w * 0.4, y: this.cam.y + this.view.h * 0.06 }), { size: 92, life: 0.7, loud: true });
          this.guySays(S.line('swat'), 1.2, 2);
          this.cheer(3);
          break;
        case 'choo':
          fx.shake = Math.max(fx.shake, 18);
          fx.say('choo', 'CHOO!', () => ({ x: this.cam.x + 30, y: this.cam.y - this.view.h * 0.22 }), { size: 110, life: 0.85, loud: true });
          fx.burst(this.cam.x - this.view.w * 0.2, y - 220, 40, ['#FFFFFF', '#CFE6FA', '#8CC4F8'], { shape: 'drop', r: 8, speed: 900, g: 500, life: 1.1 });
          this.guySays(S.line('choo'), 0.25, 2);
          break;
        case 'bigEnd':
          if (e.text === 'moon') this.guySays(S.line('moonEnd'), 0.1, 1);
          break;
        case 'bail':
          this.guySays(S.line('bail'), 0, 2);
          break;
        case 'left':
        case 'fell':
          break;
        // ---- a dare
        case 'bell':
          this.painter.plates = [];
          fx.say('bell', S.line('bell'), () => ({ x: this.cam.x, y: WALK.startY - 300 }), { size: 78, life: 0.8, loud: true });
          fx.shake = Math.max(fx.shake, 5);
          break;
        case 'arm': {
          const G = w.duel!.gear!;
          fx.say('gear', { sword: 'SWORD!', hat: 'HAT!', rock: 'ROCK!' }[G.kind], () => ({ x: this.cam.x, y: WALK.startY - 330 }), { size: 84, life: 0.95, loud: true });
          fx.burst(x, y, 24, [crayon(this.gearColor).fill, crayon(this.gearColor).deep, '#FFFFFF'], { shape: 'star', r: 9, speed: 460, up: 160 });
          fx.ring(x, y, 130, crayon(this.gearColor).fill, 0.4);
          break;
        }
        case 'thud':
          fx.shake = Math.max(fx.shake, 6);
          fx.burst(x, y, 8, '#fff', { shape: 'puff', r: 10, speed: 190, g: -20 });
          break;
        case 'gearOver':
          fx.burst(x, y - 30, 16, [crayon(this.gearColor).fill, '#FFFFFF'], { shape: 'crumb', r: 8, speed: 360, up: 200 });
          break;
        case 'windup':
          if (cr) fx.burst(x, w.land!.floor(x), 3, '#fff', { shape: 'puff', r: 7, g: -20, speed: 90 });
          break;
        case 'bonk': {
          const k = Math.min(1, (e.v ?? 0) / 1000);
          fx.shake = Math.max(fx.shake, 5 + 13 * k);
          fx.ring(x, y, 60 + 90 * k, '#FFFFFF', 0.28);
          fx.burst(x, y, 6 + Math.round(12 * k), ['#F2C230', '#FFFFFF', '#FF9BB0'], { shape: 'star', r: 8 + 5 * k, speed: 300 + 420 * k, up: 90 });
          fx.say('bonk' + (w.duel!.bonks % 2), S.line('knock'), () => ({ x, y: y - 46 }), { size: 30 + 30 * k, life: 0.55, wait: 0.02, loud: true });
          this.freeze = 0.03 + 0.06 * k;
          if (cr) this.wound(x, y);
          break;
        }
        case 'crumble':
          fx.burst(x, y, 9, ['#FF9BB0', '#E57A93', '#1B1B1F'], { shape: 'crumb', r: 7, speed: 190, up: 60 });
          break;
        case 'out':
          if (cr) this.creatureSays(cr, S.line('out'));
          break;
        case 'duelOver': {
          const c = w.creatures.find((q) => q.alive && !q.isPiece);
          if (c) this.creatureSays(c, S.line('won'), 0.7);
          this.painter.guyAct = 'cheer';
          break;
        }
        case 'guyDied':
          this.die(x, y, e.text ?? '');
          break;
      }
    }
  }

  /** His feet at the end: on the ground if there is any, over the hole if he fell in it. */
  private die(x: number, y: number, cause: string) {
    const w = this.world,
      R = this.R;
    let fy = y + 22;
    const floor = w.land!.y(x);
    if (cause === 'fell') {
      const h = R.hurdles.find((q) => q.kind === 'hole' && x > q.x0 - 60 && x < q.x1 + 60);
      if (h) (x = Math.max(h.x0 + 30, Math.min(h.x1 - 30, x))), (fy = Math.min(h.y0, h.y1) - 16);
    } else if (isFinite(floor) && (cause !== 'rubbed out' || floor - fy < 60)) fy = floor - 2;
    this.ghost = { x, y: fy, t0: this.now, cause };
    // everybody saw that
    for (const cr of w.creatures) (cr.face.happy = 0), (cr.face.surprise = 1);
    this.hooks.gone(cause, leavesAt(cause));
    this.act = null;
    this.gags = [];
    this.later = [];
    this.painter.fx.words = [];
    this.painter.plates = [];
    this.painter.fx.shake = cause === 'blast' || cause === 'stamped' || cause === 'squashed' ? 12 : 4;
  }

  /** What just happened shows on every face near it. */
  private scar(kind: 'soot' | 'nope', x: number, y: number, r: number) {
    const w = this.world;
    for (const cr of w.creatures) {
      if (!cr.alive || cr.bridge) continue;
      const c = w.centroid(cr);
      if (Math.hypot(c.x - x, (c.y - y) * 0.6) < r + cr.stats.w / 2) this.painter.creatures.mark(cr, kind);
    }
  }

  private cheer(s: number) {
    this.painter.guyAct = 'cheer';
    this.guyUntil = this.now + s;
    for (const cr of this.world.creatures) if (cr.alive) cr.face.happy = Math.max(cr.face.happy, s);
  }

  // ------------------------------------------------------------- it knows what you drew

  private tricks(now: number, dt: number) {
    const w = this.world,
      g = w.guy!;
    if (this.guyUntil > 0 && now > this.guyUntil) (this.guyUntil = -9), (this.painter.guyAct = 'none');
    if (this.act && (now - this.act.t0 > (this.act.g.dur ?? 0) + 0.2 || !w.creatures[this.act.cr]?.alive)) this.act = null;
    const q = this.gags[0];
    if (!q || now < q.at || this.act || !g.alive || this.drawing) return;
    const cr = w.creatures[q.cr];
    // not while there is something more pressing
    if (!cr?.alive || cr.bridge || now > q.at + 14) return void this.gags.shift();
    if (this.R.stuck || this.R.big || !this.painter.fx.quiet || this.cards > 0 || g.mood === 'cower' || Math.abs(w.centroid(cr).x - this.cam.x) > this.cam.w * 0.5) return;
    this.gags.shift();
    const G = gagFor(q.label)!;
    this.played.add(q.label);
    this.act = { cr: cr.id, g: G, t0: now };
    this.guySays(G.guy, 0, 2);
    if (G.back) this.creatureSays(cr, G.back, 1.25 + G.guy.length * 0.045, 2);
    if (G.guyAct) (this.painter.guyAct = G.guyAct === 'happy' ? 'cheer' : G.guyAct), (this.guyUntil = now + (G.guyAct === 'sleep' ? (G.dur ?? 4) : 1.8));
    if (G.mark) for (const o of G.all ? w.creatures.filter((c) => c.alive) : [cr]) this.painter.creatures.mark(o, G.mark);
    if (G.ink) this.R.ink = Math.min(WALK.inkMax, this.R.ink + G.ink);
    if (G.end) this.crayons += G.end;
    if (G.boost) this.R.boostUntil = w.t + G.boost;
    if (G.hop) this.R.hopAt = w.t + 0.5 + G.guy.length * 0.05;
    cr.face.happy = 1.4;
    this.hooks.gag(q.label, G);
    void dt;
  }

  /** lines that belong to a later moment of something big */
  private later: [number, LineKey][] = [];

  private shout(every: number) {
    if (this.now < this.shoutAt) return false;
    this.shoutAt = this.now + every;
    return true;
  }

  // -------------------------------------------------------------------- a frame

  frame(now: number, dt: number) {
    this.now = now;
    const w = this.world,
      R = this.R,
      P = this.painter;
    if (this.paused) dt = 0;
    const drawing = this.drawing;
    this.quickly(now);
    const dryFor = this.quick ? WALKVIEW.dryQuick : this.cast.length ? WALKVIEW.dry : WALKVIEW.dryFirst;
    if (!this.live && this.wet.length && now - this.lastUp > dryFor) this.birth();

    // ---- time: nearly stopped while drawing, slow for a birth, slow for the end
    let want = 1;
    if (drawing || this.quick) want = this.quick ? 0.008 : WALKVIEW.drawTime;
    else if (this.birthCam) want = 0.45;
    else if (this.overT >= 0) want = now - this.overT < 0.75 ? 0.06 : 0.8;
    else if (now < this.slowUntil) want = 0.2;
    this.scale += (want - this.scale) * Math.min(1, dt * (want < this.scale ? 20 : 9));
    if (this.freeze > 0) this.freeze -= dt;
    else this.acc += Math.min(0.05, dt) * this.scale;
    let n = 0;
    while (this.acc >= DT && n < 4) {
      w.step();
      this.acc -= DT;
      n++;
      this.hear();
    }
    if (n === 4) this.acc = 0;
    if (!w.duel) {
      this.bits.lay(w);
      const see = !this.idle && this.overT < 0 && w.guy ? this.bits.notice(w.P.x[w.guy.head], now) : null;
      if (see && P.fx.quiet && !w.walk!.big) this.bitSays(see.bit, see.text);
    }
    this.after(now, dt);
    if (this.later.length && now > this.later[0][0]) this.guySays(this.says.line(this.later.shift()![1]), 0, 2);
    this.tricks(now, dt);
    if (this.pending && !this.cards && P.fx.quiet && !drawing && this.overT < 0) this.hooks.place(this.pending), (this.pending = null);
    this.moveCam(dt);
    this.setView();
    P.fx.step(dt * Math.max(0.25, this.scale));
    for (const p of P.planes) p.x += p.vx * dt * this.scale;
    P.planes = P.planes.filter((p) => p.x > this.view.x - 300);
    this.hooks.frame(w, this.scale);

    // ---- paint
    const g = this.s.g;
    const place = placeAt(this.view.x + this.view.w * 0.4);
    this.s.sky(place.a, place.b, place.t);
    if (place.index !== this.placeIdx) {
      if (this.placeIdx >= 0 || !this.idle) this.pending = place.a.name;
      this.placeIdx = place.index;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.s.canvas.width, this.s.canvas.height);
    const wet = this.live ? [...this.wet, this.live] : this.wet;
    const dry = this.live || !this.wet.length ? 0 : Math.min(1, (now - this.lastUp) / dryFor);
    P.draw(g, this.view, { alpha: Math.min(1, this.acc / DT), t: now, dt, base: this.cam.y + this.view.h * (WALKVIEW.ground - 0.5), road: w.duel ? undefined : (q, f) => this.bits.draw(q, this.view.x, this.view.x + this.view.w, now, f), sky: (this.s.safe.t + 92) / (this.s.w / this.cam.w), wet, wetDry: dry, color: this.color, mood: w.duel ? (cr) => this.fighting(cr) : this.ghost ? (cr) => (cr.id % 2 ? 'sad' : 'worried') : undefined, overlay: (q) => this.overlay(q, now, dt) });
    this.crayonBar(g, dt);
    void R;
  }

  private fighting(cr: Creature): Mood | null {
    const D = this.world.duel!;
    if (D.phase === 'over') return cr.isPiece ? 'scared' : 'joy';
    if (D.phase === 'wait') return 'proud';
    return D.fighters.get(cr.id)?.move === 'windup' ? 'strain' : 'angry';
  }

  /** Every thousand metres he finds the house. Every time, they have moved. */
  private house(s: Sign) {
    const land = this.world.land!,
      g = this.world.guy!;
    if (isNaN(s.y)) {
      if (s.x + 500 > this.R.genX) return;
      // it wants a level bit of ground to stand on
      for (let x = s.x; x < s.x + 380; x += 20) {
        const ys = [-120, -60, 0, 60, 120].map((d) => land.y(x + d));
        if (!ys.every(isFinite) || Math.max(...ys) - Math.min(...ys) > 12) continue;
        s.x = x;
        s.y = Math.max(...ys);
        return;
      }
      s.x += 380;
      return;
    }
    if (!g.alive) return;
    const d = s.x - guyCentre(this.world, g).x;
    const k = Math.round(s.x / WALK.metre / 1000);
    if (d < 330 && d > 0 && this.homeSeen < k) (this.homeSeen = k), this.guySays(k === 1 ? 'HOME!!!' : 'home?');
    if (d < -20 && this.movedSeen < k) {
      this.movedSeen = k;
      this.guySays(k === 1 ? 'they MOVED?!' : k === 2 ? 'AGAIN?!' : '...', 0.2);
      this.painter.fx.burst(s.x, s.y - 150, 26, '#F2C230', { speed: 260, r: 6 });
      this.hooks.place('nobody home');
    }
  }
  private homeSeen = 0;
  private movedSeen = 0;

  private after(now: number, dt: number) {
    const w = this.world,
      R = this.R,
      g = w.guy!;
    // flags want the ground's height once it is laid
    for (const s of R.signs) if (s.kind === 'home') this.house(s);
    for (const s of R.signs) if (s.kind !== 'home' && isNaN(s.y) && s.x < R.genX) s.y = isFinite(w.land!.y(s.x)) ? w.land!.y(s.x) : w.land!.y(s.x - 60);
    const m = metres(w);
    if (m !== this.lastM) {
      if (m > this.lastM) R.ink = Math.min(WALK.inkMax, R.ink + (m - this.lastM) * WALK.inkPerMetre);
      this.lastM = m;
      for (const c of this.cast) if (w.creatures[c.id]?.alive) c.went = Math.max(0, m - c.at);
      this.hooks.metres(m);
    }
    for (const s of this.painter.creatures.takeSpills()) this.painter.fx.splat(s.x, Math.min(s.y + 60, w.land!.floor(s.x)), 22 + 8 * s.n, crayon(s.color).fill), this.painter.fx.burst(s.x, s.y, 14, crayon(s.color).fill, { speed: 300, r: 7 });
    if (R.stuck) this.stuckShownFor += dt;
    if (g.alive && R.eraser.awakeAt >= 0) {
      const d = R.far - R.eraser.x;
      if (d < 330 && this.shout(3.2)) this.guySays(this.says.line('near'));
      const best = R.signs.find((s) => s.kind === 'best');
      if (best && isFinite(best.y) && R.far > best.x - 6) {
        R.signs.splice(R.signs.indexOf(best), 1);
        this.painter.guy.flag = true;
        this.guySays(this.says.line('flag'), 0, 2);
        this.cheer(1.5);
        this.painter.fx.burst(best.x, best.y - 60, 24, ['#F2C230', '#FFFFFF', '#FF9BB0'], { shape: 'star', r: 9, speed: 460, up: 260 });
        this.hooks.sound({ type: 'flag', t: w.t, x: best.x, y: best.y }, w);
      }
      if (this.painter.rub && Math.random() < dt * 40) this.painter.fx.burst(this.painter.rub.x, this.painter.rub.y, 1, ['#FF9BB0', '#E57A93', '#C9C2B4'], { shape: 'crumb', r: 6, speed: 300 });
    }
    if (R.overAt >= 0 && this.overT < 0) this.overT = now;
    const D = w.duel;
    if (D) {
      if (D.phase === 'wait' && w.t > this.boastAt) {
        this.boastAt = w.t + 4.5 + 2 * Math.random();
        const foe = w.creatures[D.foe];
        if (foe?.alive && !this.drawing) this.creatureSays(foe, this.says.line('boast'));
      }
      if (this.overT >= 0 && !this.told && now - this.overT > 2.1) {
        this.told = true;
        this.hooks.fought(D.winner === 0, this.cast.find((c) => w.creatures[c.id]?.alive && !w.creatures[c.id].isPiece) ?? this.cast[0], D.bonks);
      }
      return;
    }
    if (this.overT >= 0 && !this.told && now - this.overT > CARD_AFTER) {
      this.told = true;
      this.hooks.over({
        metres: m,
        cause: R.cause,
        time: w.t,
        cast: this.cast.map((c) => ({ ...c, alive: !!w.creatures[c.id]?.alive, wished: this.wished.has(c.id) })),
        rescued: [...R.rescued.values()],
        crayons: this.crayons,
        best: m > this.best,
      });
    }
  }

  /** Second wind: he is back, the Eraser is pushed off, the walk goes on. */
  revive() {
    this.overT = -1;
    this.told = false;
    this.ghost = null;
    this.painter.fx.ring(this.R.far, this.cam.y, 300, '#fff', 0.6);
  }

  // ------------------------------------------------------------------ overlays

  private overlay(g: CanvasRenderingContext2D, now: number, _dt: number) {
    const R = this.R;
    if (this.ghost) {
      const G = this.ghost;
      drawExit(g, G.cause, G.x, G.y, now - G.t0, now);
      this.drawGhost(g, now);
    }
    const D = this.world.duel;
    if (D?.gear) {
      const cr = this.world.creatures[D.gear.owner];
      if (cr) {
        const hv = this.painter.creatures.look(cr).hv;
        let top = hv.hy - hv.r;
        for (const i of cr.ids) if (Math.abs(this.world.P.x[i] - hv.hx) < hv.r * 0.7) top = Math.min(top, this.world.P.y[i]);
        drawGear(g, this.world, D.gear, this.gearColor, { x: hv.hx, y: hv.hy, r: hv.r, top }, now);
      }
    }
    if (this.quick) drawQuick(g, this.cam.x, this.view.y + this.view.h * 0.27, this.view.w / 620, now - this.quick.t0, 1 - (now - this.quick.t0) / DUEL.armFor, this.drawing);
    this.act && drawAct(g, this.act.g, now - this.act.t0, now, this.spotOf(this.act.cr), this.painter.guy.head);
    if (this.idle && !this.live && !this.wet.length && !R.stuck) this.waiting(g, now);
    else this.wishing(g, now);
    if (this.stub) this.flyingStub(g, now);
    const h = R.stuck;
    if (h && !this.ghost && !this.live && !this.wet.length && (this.stuckShownFor > (this.taught.has(h.kind) ? 5 : 0.45))) this.hint(g, h, now);
    if (!this.live && this.taughtBy(h)) this.onTaught?.(h!.kind), this.taught.add(h!.kind);
  }

  private spotOf(id: number) {
    const cr = this.world.creatures[id];
    const hv = this.painter.creatures.look(cr).hv;
    return { x: hv.hx, y: hv.hy, r: hv.r, top: this.crest(hv.hx, hv.hy - hv.r), foot: this.world.land!.floor(hv.hx) };
  }

  /** He has thought of something new he would love. */
  wishNow() {
    this.wishAt = this.now + 0.4;
  }

  /** What he would love, in a thought bubble: once as they set off, and again now and then. */
  private wishing(g: CanvasRenderingContext2D, now: number) {
    if (!this.wish || this.world.duel || !this.world.guy?.alive || this.overT >= 0) return;
    if (!this.wishAt) this.wishAt = now + 7;
    const u = now - this.wishAt;
    if (u < 0) return;
    if (u === 0 || (u < 0.1 && (!this.painter.fx.quiet || this.cards > 0 || this.R.stuck || this.R.big))) return void (this.wishAt = now + 0.6);
    if (u > 3.4 || (u > 0.5 && !this.painter.fx.quiet)) return void (this.wishAt = now + 26);
    if (this.drawing) return;
    const h = this.painter.guy.head;
    drawWish(g, h.x, this.crest(h.x, h.y) - 20, h.y, aThing(this.wish), u, 3.4, this.view);
  }

  /** Nobody has drawn anything yet. First a crayon shows how; then he takes matters into his own hands. */
  private waiting(g: CanvasRenderingContext2D, now: number) {
    if (this.world.duel || this.carry || this.paused) return;
    const u = now - this.openedAt;
    const w = this.world,
      c = guyCentre(w, w.guy!);
    if (u > 7 && this.bored < 1) (this.bored = 1), this.guySays(this.says.line('bored'));
    if (u > 11.5 && this.bored < 2) (this.bored = 2), (this.triedAt = now + 1.1), this.guySays(this.says.line('self'));
    if (this.triedAt > 0) {
      const q = now - this.triedAt;
      if (q > 4.4 && this.bored < 3) (this.bored = 3), this.guySays(this.says.line('selfDone'));
      if (q < 7.5) return drawTry(g, c.x + 92, WALK.startY - 4, q, now);
      this.triedAt = -1;
    }
    const v = u - (this.novice ? 2.6 : 9);
    if (v > 0) drawAct(g, null, v % 5.4, now, { x: this.cam.x + 36, y: WALK.startY - 150, r: 60, top: 0, foot: WALK.startY - 14 }, c, this.color);
  }

  /** The spare stub flies from his scarf to where the crayon is kept. */
  private flyingStub(g: CanvasRenderingContext2D, now: number) {
    const S = this.stub!;
    const u = (now - S.t0) / 0.7;
    if (u < 0) return;
    if (u >= 1) {
      this.stub = null;
      this.inkGot = now;
      return;
    }
    const to = { x: this.view.x + this.view.w / 2, y: this.view.y + this.view.h - (this.s.safe.b + 38) / (this.s.w / this.cam.w) };
    const c = crayon(this.color);
    g.save();
    g.translate(S.x + (to.x - S.x) * u, S.y + (to.y - S.y) * u * u - 150 * Math.sin(Math.PI * u) * (1 - u * 0.5));
    g.rotate(u * 11);
    crayonShape(g, 40, 16, c.fill, c.deep, '#FFFFFF');
    g.restore();
  }
  private inkGot = -9;

  private taughtBy(h: Hurdle | null) {
    return !!h && !this.taught.has(h.kind) && this.world.creatures.some((c) => c.bridge);
  }

  /** A dashed line showing where ink would help, with a pencil running along it. */
  private hint(g: CanvasRenderingContext2D, h: Hurdle, now: number) {
    const a = { x: h.x0 - (h.kind === 'cliff' ? 40 + (h.y0 - h.y1) * 0.8 : 46), y: h.y0 - 12 },
      b = { x: h.x1 + 46, y: h.y1 - 12 };
    const night = placeAt(h.x0).a.night;
    g.save();
    g.strokeStyle = '#fff';
    g.lineCap = 'round';
    g.setLineDash([3, 15]);
    g.lineDashOffset = -now * 30;
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.globalAlpha = 0.8;
    g.stroke();
    g.strokeStyle = night ? '#9CC8F2' : '#5E9FDC';
    g.lineWidth = 6;
    g.stroke();
    g.setLineDash([]);
    const u = (now * 0.55) % 1.25;
    if (u < 1) {
      const e = u * u * (3 - 2 * u);
      const x = a.x + (b.x - a.x) * e,
        y = a.y + (b.y - a.y) * e;
      g.translate(x, y);
      g.rotate(-0.95);
      g.translate(-34, 0);
      g.scale(-1, 1);
      g.rotate(Math.PI);
      const c = crayon(this.color);
      g.globalAlpha = Math.min(1, u * 8, (1 - u) * 8);
      crayonShape(g, 66, 17, c.fill, c.deep);
    }
    g.restore();
  }

  /** He floats off, waving. He is fine; he is a drawing. */
  private drawGhost(g: CanvasRenderingContext2D, now: number) {
    const G = this.ghost!;
    const u = now - G.t0;
    if (u < leavesAt(G.cause)) return;
    const t = u - leavesAt(G.cause);
    const x = G.x + Math.sin(t * 2.4) * 16,
      y = G.y - 30 - t * 46;
    g.save();
    g.translate(x, y);
    g.globalAlpha = Math.min(1, t * 4) * Math.max(0, 1 - Math.max(0, t - 2.6));
    const flap = Math.sin(t * 13) * 0.5;
    g.lineCap = 'round';
    g.fillStyle = '#fff';
    g.strokeStyle = '#1B1B1F';
    g.lineWidth = 2.6;
    for (const s of [-1, 1]) {
      g.save();
      g.scale(s, 1);
      g.rotate(-flap * 0.5);
      g.beginPath();
      g.moveTo(5, 6);
      g.quadraticCurveTo(22, -16, 33, -6);
      g.quadraticCurveTo(28, 4, 22, 5);
      g.quadraticCurveTo(16, 14, 5, 12);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    }
    g.beginPath();
    g.moveTo(-9, 26);
    g.quadraticCurveTo(-13, 0, -11, -10);
    g.arc(0, -11, 12, Math.PI, 0);
    g.quadraticCurveTo(13, 0, 9, 26);
    for (let k = 0; k < 3; k++) g.quadraticCurveTo(6 - k * 6, 20 + Math.sin(t * 8 + k) * 3, 3 - k * 6, 26);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#1B1B1F';
    for (const s of [-1, 1]) g.beginPath(), g.ellipse(s * 4.4, -11, 1.9, 2.6, 0, 0, 7), g.fill();
    g.strokeStyle = '#F2C230';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-11, 1);
    g.quadraticCurveTo(0, 6, 11, 1);
    g.stroke();
    g.beginPath();
    g.strokeStyle = '#E0A90E';
    g.lineWidth = 2.6;
    g.ellipse(0, -31 + Math.sin(t * 5) * 1.5, 9, 3.2, 0, 0, 7);
    g.stroke();
    g.restore();
  }

  /** The ink left is a crayon that gets shorter, down in the dark where the thumb is. */
  private crayonBar(g: CanvasRenderingContext2D, dt: number) {
    const s = this.s;
    const spent = this.wetLen;
    const left = this.quick ? Math.max(0, 1 - spent / DUEL.armInk) : this.world.duel ? Math.max(0, 1 - spent / this.limit) : this.cast.length ? Math.max(0, (this.R.ink - spent) / WALK.inkMax) : Math.max(0, 1 - spent / WALKVIEW.firstInk);
    this.inkShown += (left - this.inkShown) * Math.min(1, dt * 14);
    if (this.overT >= 0 || (this.world.duel && this.cast.length && !this.quick)) return;
    const c = crayon(this.color);
    const W = Math.min(330, s.w * 0.62);
    const y = s.h - s.safe.b - 38;
    g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    const no = this.now - this.inkLow < 0.4 ? Math.sin(this.now * 60) * 6 : 0;
    g.save();
    const got = this.now - this.inkGot < 0.35 ? 1 + 0.22 * Math.sin(((this.now - this.inkGot) / 0.35) * Math.PI) : 1;
    g.translate(s.w / 2 + no, y);
    g.scale(got, got);
    // where the rest of it used to be
    g.strokeStyle = 'rgba(255,255,255,.28)';
    g.lineWidth = 2;
    g.setLineDash([5, 7]);
    g.beginPath();
    g.roundRect(-W / 2, -13, W, 26, 6);
    g.stroke();
    g.setLineDash([]);
    const L = Math.max(30, W * this.inkShown);
    g.translate(-W / 2 + L / 2, 0);
    crayonShape(g, L, 26, c.fill, c.deep, '#FFFFFF');
    g.restore();
  }

  /** Hand the thumb-side crayon's place to the page (HUD taps). */
  onCrayon(cx: number, cy: number) {
    const s = this.s;
    const W = Math.min(330, s.w * 0.62);
    return Math.abs(cx - s.w / 2) < W / 2 + 10 && Math.abs(cy - (s.h - s.safe.b - 38)) < 30;
  }
}

const lenOf = (p: Pt[]) => {
  let L = 0;
  for (let k = 1; k < p.length; k++) L += Math.hypot(p[k].x - p[k - 1].x, p[k].y - p[k - 1].y);
  return L;
};

function bounds(strokes: Pt[][]) {
  let x0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const s of strokes) for (const p of s) (x0 = Math.min(x0, p.x)), (x1 = Math.max(x1, p.x)), (y1 = Math.max(y1, p.y));
  return { cx: (x0 + x1) / 2, y1 };
}

/** A drawing kept for later: feet at y = 0, centred on x = 0, whole pixels. */
export function homeStrokes(strokes: Pt[][]): Pt[][] {
  let x0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const s of strokes) for (const p of s) (x0 = Math.min(x0, p.x)), (x1 = Math.max(x1, p.x)), (y1 = Math.max(y1, p.y));
  const cx = (x0 + x1) / 2;
  return strokes.map((s) => {
    const out: Pt[] = [];
    for (const p of s) {
      const q = { x: Math.round(p.x - cx), y: Math.round(p.y - y1) };
      const l = out[out.length - 1];
      if (!l || Math.hypot(q.x - l.x, q.y - l.y) >= 3) out.push(q);
    }
    if (out.length === 1) out.push({ x: out[0].x + 1, y: out[0].y });
    return out;
  });
}

