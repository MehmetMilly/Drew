// Home on screen (design.md §15): the page everyone lives on. Drag the page to look around, tap
// someone to meet them, pick them up and throw them, or strike up the band.
import { HOME, META, WALK, WALKVIEW, WORLD } from '../tuning';
import { World, type SimEvent } from '../sim/world';
import { homeBeat, startHome } from '../sim/home';
import { mulberry32 } from '../sim/rng';
import { PF } from '../sim/store';
import type { Creature } from '../sim/creature';
import type { LivePt } from '../input/pen';
import { boilFrame } from '../render/boil';
import { crayon } from '../render/crayons';
import type { Mood } from '../render/face';
import { drawBunting, drawHouse, drawLetterbox, houseLevel } from './cottage';
import { WalkPainter } from './paint';
import { atHome, hourNow, placeAt, type Hour, type View } from './scenery';
import type { Screen } from './screen';
import { CHATS, Says } from './says';
import { dayNumber, inkOf, save, type Doodle } from './store';
import type { Player, Part } from './bandtypes';

type Pt = { x: number; y: number };
const DT = WORLD.dt;
const LETTERBOX = 172;

export interface HomeHooks {
  /** someone was tapped (null: the page was) */
  tapped(d: Doodle | null): void;
  letter(): void;
  house(): void;
  sound(e: SimEvent, w: World): void;
  voice(cr: Creature, mood: 'happy' | 'ow' | 'effort' | 'wah' | 'boast' | 'sleepy'): void;
  frame(w: World, scale: number): void;
}

export class HomePage {
  world!: World;
  painter: WalkPainter;
  hour: Hour = 'day';
  view: View = { x: 0, y: 0, k: 1, w: 560, h: 1000 };
  cam = { x: 0, w: WALKVIEW.width, g: WALKVIEW.ground };
  private camV = 0;
  private wantX: number | null = null;
  private acc = 0;
  private now = 0;
  private seen = 0;
  /** creature id → who it is */
  who = new Map<number, Doodle>();
  private pen: { x: number; y: number; t: number; cx: number; id: number | null; panning: boolean; moved: number } | null = null;
  private says = new Says(Math.random);
  private grewAt = -9;
  private shownLevel = -1;
  post = false;
  width = 700;
  /** the one whose card is open: the camera leans to them */
  focus: number | null = null;
  band: { on: number; players: Player[]; beat: number; x0: number; x1: number } | null = null;

  constructor(
    private s: Screen,
    private hooks: HomeHooks,
  ) {
    this.painter = new WalkPainter(new World({ floor: false }));
  }

  /** Build the page. `fresh`: ids of those who have just come home. */
  start(fresh: string[] = []) {
    const S = save();
    this.hour = hourNow();
    atHome(this.hour);
    const out = this.pick(S.friends, fresh);
    this.width = Math.max(640, 330 + out.length * HOME.spacing);
    const w = (this.world = new World({ floor: false, wide: this.width + 900, seed: 5 }));
    startHome(w, { seed: 5, width: this.width, night: this.hour === 'night' });
    this.painter.reset(w);
    this.who.clear();
    this.seen = 0;
    this.band = null;
    this.focus = null;
    this.pen = null;
    this.acc = 0;
    const r = mulberry32(dayNumber() * 31 + S.walks);
    const n = out.length;
    out.forEach((d, k) => {
      const isNew = fresh.includes(d.id);
      const x = isNew ? 300 + 70 * fresh.indexOf(d.id) : 250 + ((k + 0.5 + 0.5 * (r() - 0.5)) / Math.max(1, n)) * (this.width - 330);
      this.put(d, x, isNew ? -150 - 40 * k : 0);
    });
    const level = houseLevel(S.metres);
    if (this.shownLevel >= 0 && level > this.shownLevel) this.grewAt = this.now + 0.6;
    this.shownLevel = level;
    this.cam.x = this.minX();
    this.camV = 0;
    this.wantX = null;
    this.painter.guyAct = 'wave';
  }

  private pick(all: Doodle[], fresh: string[]): Doodle[] {
    const r = mulberry32(dayNumber() * 97 + 3);
    const score = new Map(all.map((d, k) => [d.id, (fresh.includes(d.id) ? 100 : 0) + (d.loved ? 10 : 0) + (k > all.length - 5 ? 5 : 0) + r()]));
    const out: Doodle[] = [];
    let ink = 0;
    for (const d of all.slice().sort((a, b) => score.get(b.id)! - score.get(a.id)!)) {
      const L = lengthOf(inkOf(d)) / 11;
      if (out.length >= HOME.outMax || (out.length > 2 && ink + L > HOME.outInk)) continue;
      ink += L;
      out.push(d);
    }
    return out;
  }

  /** Stand a doodle on the page (or drop it in from `up` px above). */
  put(d: Doodle, x: number, up = 0): Creature | null {
    const w = this.world;
    const strokes = fit(inkOf(d), HOME.tallest);
    const y = w.land!.y(x);
    const cr = w.addStrokes(strokes.map((s) => s.map((p, k) => ({ x: x + p.x, y: y - 7 + up + p.y, t: k * 0.01 }))), 0, d.color, true)[0];
    if (!cr) return null;
    cr.name = cr.firstName = d.name;
    if (d.temper) cr.temper = d.temper;
    const k = strokes.k;
    if (d.scars.length) this.painter.creatures.patch(cr, d.scars.map(([sx, sy]) => ({ x: x + sx * k, y: y - 7 + up + sy * k })));
    if (up === 0) {
      cr.bornAt = w.t - 20;
      for (const q of cr.rooms) q.bornAt = w.t - 20;
      cr.face.doubleBlink = false;
    }
    this.who.set(cr.id, d);
    return cr;
  }

  creatureOf(id: string): Creature | null {
    for (const [k, d] of this.who) if (d.id === id && this.world.creatures[k]?.alive) return this.world.creatures[k];
    return null;
  }

  remove(id: string) {
    const cr = this.creatureOf(id);
    if (!cr) return;
    const c = this.world.centroid(cr);
    this.painter.fx.burst(c.x, c.y, 18, '#fff', { shape: 'puff', r: 10, speed: 170, g: -40 });
    this.world.removeCreature(cr);
    this.who.delete(cr.id);
  }

  // ---------------------------------------------------------------------- camera

  private minX = () => this.cam.w / 2 - 104;
  private maxX = () => Math.max(this.minX(), this.width - this.cam.w / 2 + 30);

  private moveCam(dt: number) {
    const wide = this.s.w > this.s.h;
    let W = wide ? (WALKVIEW.tall * this.s.w) / this.s.h : WALKVIEW.width * (this.focus !== null ? 1 : Math.min(HOME.viewMax, 1 + 0.05 * this.who.size));
    if (this.band) W = Math.max(W, this.band.x1 - this.band.x0 + 50);
    this.cam.w += (W - this.cam.w) * Math.min(1, dt * 5);
    // someone's card is open: lift the page so they stand on top of it
    const lift = this.focus !== null && this.s.h > this.s.w ? HOME.lift : WALKVIEW.ground;
    this.cam.g += (lift - this.cam.g) * Math.min(1, dt * 7);
    let want = this.wantX;
    if (this.band) want = (this.band.x0 + this.band.x1) / 2;
    else if (this.focus !== null) {
      const cr = this.world.creatures[this.focus];
      if (cr?.alive) want = this.world.centroid(cr).x;
    }
    if (want !== null) {
      this.cam.x += (want - this.cam.x) * Math.min(1, dt * 6);
      this.camV = 0;
    } else if (!this.pen?.panning) {
      this.cam.x += this.camV * dt;
      this.camV *= Math.exp(-dt * 4);
      // a soft edge
      const lo = this.minX(),
        hi = this.maxX();
      const over = this.cam.x < lo ? lo - this.cam.x : this.cam.x > hi ? hi - this.cam.x : 0;
      if (over) (this.cam.x += over * Math.min(1, dt * 9)), (this.camV *= 0.8);
    }
  }

  private setView() {
    const k = this.s.w / this.cam.w;
    const h = this.s.h / k;
    const sh = this.painter.fx.shake;
    this.view = { x: this.cam.x - this.cam.w / 2 + sh * Math.sin(this.now * 71), y: WALK.startY - h * this.cam.g, k: k * this.s.dpr, w: this.cam.w, h };
  }

  toWorld(cx: number, cy: number): Pt {
    const k = this.s.w / this.cam.w;
    return { x: this.cam.x - this.cam.w / 2 + cx / k, y: WALK.startY - (this.s.h / k) * this.cam.g + cy / k };
  }

  toScreen(x: number, y: number): Pt {
    const k = this.s.w / this.cam.w;
    return { x: (x - this.cam.x + this.cam.w / 2) * k, y: (y - WALK.startY + (this.s.h / k) * this.cam.g) * k };
  }

  // ------------------------------------------------------------------------- pen

  private under(p: Pt): number | null {
    const w = this.world,
      P = w.P;
    let best: number | null = null,
      bd = 34;
    for (const cr of w.creatures) {
      if (!cr.alive) continue;
      let x0 = Infinity,
        x1 = -Infinity,
        y0 = Infinity,
        y1 = -Infinity;
      for (const i of cr.ids) {
        const d = Math.hypot(P.x[i] - p.x, P.y[i] - p.y);
        if (d < bd) (bd = d), (best = cr.id);
        x0 = Math.min(x0, P.x[i]);
        x1 = Math.max(x1, P.x[i]);
        y0 = Math.min(y0, P.y[i]);
        y1 = Math.max(y1, P.y[i]);
      }
      if (best === null && p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1) best = cr.id;
    }
    const g = w.guy;
    if (g?.alive) for (const i of g.ids) if (Math.hypot(P.x[i] - p.x, P.y[i] - p.y - 8) < Math.min(bd, 30)) return -1;
    return best;
  }

  down(p: LivePt, cx: number) {
    const id = this.under(p);
    this.pen = { x: p.x, y: p.y, t: this.now, cx, id, panning: false, moved: 0 };
    this.wantX = null;
    if (id !== null && !this.band) {
      const w = this.world,
        P = w.P;
      const ids = id < 0 ? w.guy!.ids : w.creatures[id].ids;
      let i = ids[0],
        bd = Infinity;
      for (const q of ids) {
        const d = Math.hypot(P.x[q] - p.x, P.y[q] - p.y);
        if (d < bd) (bd = d), (i = q);
      }
      if (id < 0) i = w.guy!.chest;
      this.grab = { cr: id, i };
    }
  }
  private grab: { cr: number; i: number } | null = null;

  move(p: Pt, cx: number) {
    const q = this.pen;
    if (!q) return;
    q.moved = Math.max(q.moved, Math.hypot(p.x - q.x, p.y - q.y), Math.abs(cx - q.cx));
    if (this.grab && q.moved > 9) {
      if (!this.world.home!.hold) {
        this.hooks.tapped(null);
        this.focus = null;
        const cr = this.world.creatures[this.grab.cr];
        if (cr) this.speak(cr, this.says.line('lifted')), this.hooks.voice(cr, 'wah');
      }
      this.world.home!.hold = { ...this.grab, x: p.x, y: Math.min(p.y, WALK.startY - 10) };
      return;
    }
    if (!this.grab && !this.band && q.moved > 6) {
      q.panning = true;
      const k = this.s.w / this.cam.w;
      const dx = (cx - q.cx) / k;
      q.cx = cx;
      const lo = this.minX(),
        hi = this.maxX();
      const out = this.cam.x < lo || this.cam.x > hi ? 0.4 : 1;
      this.cam.x -= dx * out;
      this.camV += (-dx * 60 - this.camV) * 0.35;
    }
  }

  up(p: Pt) {
    const q = this.pen;
    this.pen = null;
    const H = this.world.home!;
    const held = H.hold;
    H.hold = null;
    this.grab = null;
    if (!q) return;
    if (held) {
      const cr = this.world.creatures[held.cr];
      if (cr) {
        const P = this.world.P;
        const v = Math.hypot(P.x[held.i] - P.px[held.i], P.y[held.i] - P.py[held.i]) * 120;
        if (v > 420) this.speak(cr, this.says.line('thrown')), (cr.face.happy = 1), this.hooks.voice(cr, 'happy');
        this.falling.set(cr.id, this.now);
      }
      return;
    }
    if (q.panning || q.moved > 14 || this.now - q.t > 0.6) return;
    if (this.band) return void this.onBandTap?.(q.id !== null && q.id >= 0 ? q.id : null);
    if (q.id !== null && q.id >= 0) {
      const cr = this.world.creatures[q.id];
      cr.face.happy = 1.2;
      cr.face.squash = 1;
      if (H.doing.get(cr.id)?.kind === 'nap') this.speak(cr, this.says.line('woken'));
      else this.speak(cr, this.says.line('poke'));
      H.doing.set(cr.id, { kind: 'gaze', until: this.world.t + 4, x: this.world.centroid(cr).x, with: -1 });
      this.painter.fx.burst(p.x, p.y, 5, crayon(cr.color).deep, { shape: 'heart', r: 7, g: -120, speed: 90 });
      this.hooks.voice(cr, 'happy');
      this.focus = cr.id;
      this.hooks.tapped(this.who.get(cr.id) ?? null);
      return;
    }
    if (q.id === -1) {
      this.painter.guy.say(0.9);
      this.painter.fx.say('guy', this.says.line('guyHome'), () => ({ x: this.painter.guy.head.x, y: this.painter.guy.head.y - 38 }));
      return;
    }
    this.focus = null;
    if (Math.abs(p.x - LETTERBOX) < 40 && p.y > WALK.startY - 110 && p.y < WALK.startY + 20) return this.hooks.letter();
    if (p.x < 80 && p.x > -100 && p.y > WALK.startY - 200 && p.y < WALK.startY + 10) return this.hooks.house();
    this.hooks.tapped(null);
  }
  private falling = new Map<number, number>();
  onBandTap: ((id: number | null) => void) | null = null;

  private speak(cr: Creature, text: string, wait = 0) {
    const P = this.painter;
    P.creatures.look(cr).rig.say(0.4 + text.length * 0.04);
    P.fx.say('cr' + cr.id, text, () => {
      if (!cr.alive) return null;
      const h = P.creatures.look(cr).hv;
      return { x: h.hx, y: h.hy - h.r - 26 };
    }, { wait });
  }

  // ------------------------------------------------------------------------ band

  /** Line up to six players, as different as possible. */
  gather(): Player[] {
    const w = this.world;
    const list = w.creatures.filter((c) => c.alive);
    const chosen: { cr: Creature; part: Part }[] = [];
    const count = new Map<Part, number>();
    const left = list.map((cr) => ({ cr, part: partOf(cr) }));
    while (left.length && chosen.length < 6) {
      left.sort((a, b) => (count.get(a.part) ?? 0) - (count.get(b.part) ?? 0) || a.cr.id - b.cr.id);
      const q = left.shift()!;
      count.set(q.part, (count.get(q.part) ?? 0) + 1);
      chosen.push(q);
    }
    // big ones outside, small in the middle
    chosen.sort((a, b) => b.cr.stats.h - a.cr.stats.h);
    const row: typeof chosen = [];
    chosen.forEach((c, k) => (k % 2 ? row.push(c) : row.unshift(c)));
    const room = (cr: Creature) => Math.max(62, cr.stats.w * 0.8) + 10;
    const total = row.reduce((s, c) => s + room(c.cr), 0);
    let x = Math.max(240, this.width / 2 - total / 2);
    const x0 = x;
    const spots = new Map<number, number>();
    for (const c of row) {
      const W = room(c.cr);
      spots.set(c.cr.id, x + W / 2);
      x += W;
    }
    // everyone else stands well clear and watches
    let q = x + 160;
    for (const cr of list) if (!spots.has(cr.id)) spots.set(cr.id, Math.min(w.x1 - 40, (q += 50)));
    w.home!.stage = spots;
    const sizes = chosen.map((c) => c.cr.stats.size);
    const lo = Math.min(...sizes),
      hi = Math.max(...sizes);
    const players = chosen.map((c) => ({ id: c.cr.id, part: c.part, pitch: hi > lo ? 1 - (c.cr.stats.size - lo) / (hi - lo) : 0.5 }));
    this.band = { on: 0, players, beat: 0, x0: x0 - 10, x1: Math.max(x + 10, x0 + 330) };
    this.focus = null;
    return players;
  }

  note(id: number, strength: number, midi: number) {
    const cr = this.world.creatures[id];
    if (!cr?.alive) return;
    homeBeat(this.world, id, strength);
    const L = this.painter.creatures.look(cr);
    L.rig.hold('sing', 0.35);
    L.rig.say(0.18, 1);
    const h = L.hv;
    this.painter.fx.burst(h.hx + (midi % 7) * 6 - 18, h.hy - h.r - 8, 1, crayon(cr.color).deep, { shape: 'note', r: 9 + 4 * strength, g: -150, speed: 70, life: 1.1 });
  }

  endBand() {
    this.world.home!.stage = null;
    this.band = null;
  }

  // ----------------------------------------------------------------------- frame

  frame(now: number, dt: number) {
    this.now = now;
    const w = this.world,
      P = this.painter;
    this.acc += Math.min(0.05, dt);
    let n = 0;
    while (this.acc >= DT && n < 3) {
      w.step();
      this.acc -= DT;
      n++;
      this.hear();
    }
    if (n === 3) this.acc = 0;
    if (this.band) this.band.on = Math.min(1, this.band.on + dt * 2);
    this.moveCam(dt);
    this.setView();
    P.fx.step(dt);
    this.hooks.frame(w, 1);
    const g = this.s.g;
    const place = placeAt(0);
    this.s.sky(place.a, place.b, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.s.canvas.width, this.s.canvas.height);
    const night = this.hour === 'night';
    const frame = boilFrame(now);
    const H = w.home!;
    P.draw(g, this.view, {
      alpha: Math.min(1, this.acc / DT),
      t: now,
      dt,
      base: WALK.startY,
      wet: [],
      wetDry: 0,
      color: 0,
      mood: (cr) => this.moodAt(cr),
      back: (q) => {
        const pop = this.grewAt > 0 ? Math.min(1, Math.max(0, (now - this.grewAt) / 0.9)) : 1;
        drawHouse(q, 0, w.land!.y(0) + 2, pop <= 0 ? Math.max(0, this.shownLevel - 1) : this.shownLevel, now, frame, night, pop || 1);
        drawLetterbox(q, LETTERBOX, w.land!.y(LETTERBOX) + 3, this.post, now, frame);
        if (this.band) drawBunting(q, this.band.x0 - 60, this.band.x1 + 60, WALK.startY - 330, now, this.band.beat, this.band.on);
      },
      overlay: (q) => {
        // whoever is asleep breathes letters
        for (const [id, d] of H.doing) {
          const cr = w.creatures[id];
          if (d.kind !== 'nap' || !cr?.alive || H.stage || H.hold?.cr === id) continue;
          const h = P.creatures.look(cr).hv;
          q.textAlign = 'center';
          q.lineJoin = 'round';
          for (let k = 0; k < 3; k++) {
            const u = (now * 0.33 + k / 3 + id * 0.17) % 1;
            q.globalAlpha = Math.sin(Math.PI * u);
            q.font = `${Math.round(17 + 16 * u)}px "Patrick Hand", cursive`;
            const x = h.hx + h.r * 0.7 + u * 30 + Math.sin(u * 6) * 5,
              y = h.hy - h.r - u * 50;
            q.strokeStyle = '#FFFFFF';
            q.lineWidth = 6;
            q.strokeText('z', x, y);
            q.fillStyle = '#1B1B1F';
            q.fillText('z', x, y);
          }
          q.globalAlpha = 1;
        }
      },
    });
  }

  private moodAt(cr: Creature): Mood | null {
    const H = this.world.home!;
    if (H.stage) return 'happy';
    const d = H.doing.get(cr.id);
    if (d?.kind === 'nap') return 'asleep';
    if (d?.kind === 'gaze') return 'happy';
    return null;
  }

  private hear() {
    const w = this.world;
    for (; this.seen < w.events.length; this.seen++) {
      const e = w.events[this.seen];
      this.hooks.sound(e, w);
      const cr = e.cr !== undefined ? w.creatures[e.cr] : undefined;
      if (e.type === 'tag' && cr) this.speak(cr, this.says.line('tag'));
      if (e.type === 'chat' && cr && !this.band) {
        const o = w.creatures[e.v!];
        const c = CHATS[Math.floor(Math.random() * CHATS.length)];
        const name = this.who.get(cr.id)?.label;
        this.speak(cr, c[0].replace('{x}', name ?? 'mistake'));
        if (o?.alive && w.home!.doing.get(o.id)?.kind !== 'nap') this.speak(o, c[1], 1.3);
      }
    }
    // thrown ones land with an oof
    for (const [id, t] of this.falling) {
      const cr = w.creatures[id];
      if (!cr?.alive) this.falling.delete(id);
      else if (this.now - t > 0.12 && cr.ids.some((i) => w.P.flags[i] & PF.GROUND)) {
        this.falling.delete(id);
        const c = w.centroid(cr);
        this.painter.fx.burst(c.x, w.land!.y(c.x), 7, '#fff', { shape: 'puff', r: 9, speed: 130, g: -20 });
        cr.face.squash = 1;
      }
    }
  }
}

export function partOf(cr: Creature): Part {
  const k = cr.kind;
  if (cr.springs.length || k === 'springy') return 'boing';
  if (k === 'giant' || k === 'heavy') return 'tuba';
  if (k === 'many-legged') return 'drums';
  if (k === 'worm') return 'kazoo';
  if (k === 'tiny') return 'bells';
  if (k === 'long-armed') return 'pluck';
  if (k === 'floaty') return 'hoot';
  return (['whistle', 'choir', 'pluck', 'hoot', 'bells'] as const)[cr.seed % 5];
}

const lengthOf = (ss: Pt[][]) => ss.reduce((a, s) => a + s.reduce((b, p, i) => (i ? b + Math.hypot(p.x - s[i - 1].x, p.y - s[i - 1].y) : 0), 0), 0);

/** Shrink a drawing that would not fit on the page. */
export function fit(strokes: Pt[][], tall: number): Pt[][] & { k: number } {
  let y0 = 0,
    x0 = 0,
    x1 = 0;
  for (const s of strokes) for (const p of s) (y0 = Math.min(y0, p.y)), (x0 = Math.min(x0, p.x)), (x1 = Math.max(x1, p.x));
  const k = Math.min(1, tall / Math.max(1, -y0), (tall * 1.15) / Math.max(1, x1 - x0));
  const out = (k < 1 ? strokes.map((s) => s.map((p) => ({ x: p.x * k, y: p.y * k }))) : strokes) as Pt[][] & { k: number };
  out.k = k;
  return out;
}
void META;
