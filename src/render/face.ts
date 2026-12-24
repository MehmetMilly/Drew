// Faces do the acting (design.md §9). A rig eases a handful of numbers (brows, lids, pupils,
// mouth) toward the mood the simulation implies, so every change of feeling is a movement.
// If the player drew eyes or a mouth, the rig plays those instead of adding its own.
import { COLORS, FACE } from '../tuning';
import { hashNoise } from '../sim/rng';
import type { Creature } from '../sim/creature';
import type { Crayon } from './crayons';

type Ctx = CanvasRenderingContext2D;

export type Mood =
  | 'calm' | 'happy' | 'joy' | 'love' | 'proud' | 'sleepy' | 'worried' | 'scared' | 'determined'
  | 'angry' | 'strain' | 'hurt' | 'dizzy' | 'surprised' | 'sad' | 'asleep' | 'sing';

interface Pose {
  /** brow heights in eye radii, negative = up; and how visible the brows are */
  in: number;
  out: number;
  brow: number;
  /** lids, 0 open … 1 shut */
  top: number;
  bot: number;
  pupil: number;
  curve: number;
  open: number;
  width: number;
  /** clenched teeth 0..1 */
  teeth: number;
  /** eyes shut into happy arcs */
  arc: number;
}

const P = (i: number, o: number, brow: number, top: number, bot: number, pupil: number, curve: number, open: number, width: number, teeth = 0, arc = 0): Pose => ({ in: i, out: o, brow, top, bot, pupil, curve, open, width, teeth, arc });

export const MOODS: Record<Mood, Pose> = {
  calm: P(-0.1, -0.05, 0, 0.06, 0, 1, 0.45, 0, 1),
  happy: P(-0.2, -0.1, 0.3, 0, 0.12, 1.08, 1, 0.3, 1.1),
  joy: P(-0.35, -0.2, 0.6, 0, 0, 1, 1, 0.75, 1.25, 0, 1),
  love: P(-0.3, -0.1, 0.5, 0, 0, 1, 1, 0.12, 1, 0, 1),
  proud: P(-0.25, -0.3, 0.7, 0.36, 0.05, 1, 0.8, 0, 0.9),
  sleepy: P(0, 0.12, 0.2, 0.62, 0, 1, 0.15, 0, 0.7),
  asleep: P(0, 0.1, 0.1, 1, 0, 1, 0.1, 0.22, 0.42),
  sing: P(-0.3, -0.15, 0.6, 0, 0, 1, 0.5, 0.35, 0.8, 0, 1),
  worried: P(-0.4, 0.1, 0.9, 0, 0, 0.85, -0.5, 0, 0.8),
  scared: P(-0.6, 0.12, 1, 0, 0, 0.58, -0.7, 0.45, 0.95),
  determined: P(0.28, -0.18, 0.9, 0.2, 0.08, 1, 0.12, 0, 0.75),
  angry: P(0.46, -0.3, 1, 0.3, 0.05, 0.82, -0.75, 0.12, 0.95, 0.6),
  strain: P(0.24, 0.12, 1, 0.34, 0.3, 0.75, -0.25, 0.3, 1.15, 1),
  hurt: P(-0.3, 0.25, 1, 0.55, 0.35, 0.7, -0.9, 0.55, 0.9),
  dizzy: P(-0.2, 0.05, 0.4, 0, 0, 1, -0.2, 0.2, 0.75),
  surprised: P(-0.7, -0.6, 0.9, 0, 0, 0.62, 0, 0.95, 0.55),
  sad: P(-0.5, 0.22, 1, 0.18, 0, 1.15, -0.85, 0, 0.8),
};

/** What the creature feels, from what the simulation says is happening to it. */
export function moodOf(cr: Creature, rest: Mood): Mood {
  const f = cr.face,
    m = cr.brain.mode,
    p = cr.brain.plan;
  if (f.dizzy > 0.5) return 'dizzy';
  if (f.surprise > 0.35) return 'surprised';
  if (f.hurt > 0.3) return 'hurt';
  if (f.happy > 0.5) return 'joy';
  if (m === 'brace' || f.strain > 0.35) return 'strain';
  if (f.fear > 0.35) return 'scared';
  if (m === 'intercept' || p === 'intercept') return 'angry';
  if (m === 'guard') return 'worried';
  if (f.happy > 0.15) return 'happy';
  if (m === 'sleep') return 'sleepy';
  if (p === 'carry' || m === 'reach') return 'determined';
  return rest;
}

export interface EyeView {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** +1 right of the face's middle, -1 left, 0 single */
  side: number;
}

export interface FaceView {
  x: number;
  y: number;
  angle: number;
  /** typical eye radius: brows and lines scale with it */
  er: number;
  eyes: EyeView[];
  mouth: { x: number; y: number; w: number; restCurve: number; open: boolean } | null;
  /** the mouth's own drawn strokes stand in for it while it rests */
  drawnMouth: boolean;
  blinking: boolean;
  frame: number;
  t: number;
  age: number;
  lid: string;
  ink: string;
}

/** Eye scale over the first moments of life: shut slit → pop wide → settle. */
export function birthPop(age: number): { x: number; y: number } {
  const T = FACE.pop;
  if (age >= T) return { x: 1, y: 1 };
  if (age < 0) return { x: 1, y: 0.06 };
  const u = age / T;
  const k = 1 - Math.exp(-5.5 * u) * Math.cos(9.5 * u);
  return { x: 0.8 + 0.2 * k + 0.12 * Math.sin(Math.PI * Math.min(1, u * 2.5)), y: Math.max(0.06, k) };
}

/** One creature's face over time. */
export class FaceRig {
  now: Pose = { ...MOODS.calm };
  private vel: Pose = P(0, 0, 0, 0, 0, 0, 0, 0, 0);
  private talkT = 0;
  private talkAmp = 0;
  private phase = 0;
  lastT = -1;
  mood: Mood = 'calm';
  /** a mood held for a moment whatever the simulation says */
  private held: Mood | null = null;
  private heldFor = 0;

  say(dur = 0.5, amp = 1) {
    this.talkT = Math.max(this.talkT, dur);
    this.talkAmp = amp;
  }
  hold(m: Mood, dur: number) {
    this.held = m;
    this.heldFor = dur;
  }

  step(dt: number, mood: Mood) {
    if (this.heldFor > 0) {
      this.heldFor -= dt;
      mood = this.held ?? mood;
    }
    this.mood = mood;
    const to = MOODS[mood];
    // a soft spring: quick to react, a small overshoot, never a snap
    const n = Math.min(4, Math.max(1, Math.ceil(dt / 0.016)));
    const h = Math.min(0.05, dt) / n;
    for (let k = 0; k < n; k++)
      for (const key of KEYS) {
        const a = (to[key] - this.now[key]) * FACE.stiff - this.vel[key] * FACE.damp;
        this.vel[key] += a * h;
        this.now[key] += this.vel[key] * h;
      }
    this.talkT = Math.max(0, this.talkT - dt);
    this.phase += dt * FACE.talkHz;
  }

  /** Mouth opening from talking, 0..1. */
  get talk() {
    if (this.talkT <= 0) return 0;
    const u = this.phase;
    const i = Math.floor(u),
      f = u - i;
    const a = 0.5 + 0.5 * hashNoise(i, 3),
      b = 0.5 + 0.5 * hashNoise(i + 1, 3);
    return (a + (b - a) * f) * this.talkAmp * Math.min(1, this.talkT * 6);
  }
}
const KEYS = Object.keys(MOODS.calm) as (keyof Pose)[];

function oval(g: Ctx, rx: number, ry: number, key: number, frame: number) {
  g.beginPath();
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const j = 1 + 0.05 * hashNoise(key, i % N, frame);
    const x = Math.cos(a) * rx * j,
      y = Math.sin(a) * ry * j;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

export function drawFace(g: Ctx, cr: Creature, rig: FaceRig, v: FaceView) {
  const f = cr.face,
    p = rig.now;
  const key = cr.seed & 0xffff;
  const pop = birthPop(v.age);
  const er = v.er;
  const lw = Math.max(1.8, er * 0.17);
  const ca = Math.cos(-v.angle),
    sa = Math.sin(-v.angle);
  g.save();
  g.translate(v.x, v.y);
  g.rotate(v.angle);
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // ---- mouth, under the eyes
  if (v.mouth && v.age > FACE.pop * 0.5) {
    const talk = rig.talk;
    const open = Math.max(0, p.open + talk * 0.7) * (v.mouth.open ? 1.2 : 1) + (v.mouth.open ? 0.12 : 0);
    const curve = Math.max(-1.1, Math.min(1.2, p.curve + (v.mouth.restCurve - 0.45) * 0.6));
    const resting = v.drawnMouth && open < 0.1 && Math.abs(p.curve - MOODS.calm.curve) < 0.2;
    if (!resting) {
      const grow = Math.min(1, (v.age - FACE.pop * 0.5) / 0.15);
      drawMouth(g, v.mouth.x, v.mouth.y, v.mouth.w * p.width * grow, curve, open, p.teeth, Math.max(1.8, Math.min(5, v.mouth.w * 0.1)), v, rig.mood === 'dizzy' || rig.mood === 'scared', key);
    }
  }

  for (const e of v.eyes) {
    // where to look, in this eye's own space
    const wx = v.x + e.x * Math.cos(v.angle) - e.y * Math.sin(v.angle),
      wy = v.y + e.x * Math.sin(v.angle) + e.y * Math.cos(v.angle);
    const lx0 = f.lookX - wx,
      ly0 = f.lookY - wy;
    const lx = lx0 * ca - ly0 * sa,
      ly = lx0 * sa + ly0 * ca;
    const ld = Math.hypot(lx, ly);
    const reach = Math.min(1, ld / 60);
    const dx = ld > 1e-3 ? (lx / ld) * reach : 0,
      dy = ld > 1e-3 ? (ly / ld) * reach : 0;
    const rx = e.rx * (1 + 0.22 * f.surprise),
      ry = e.ry * (1 + 0.22 * f.surprise);
    g.save();
    g.translate(e.x, e.y);
    g.scale((1 + 0.3 * f.squash) * pop.x, (1 - 0.25 * f.squash) * pop.y);
    const r = Math.min(rx, ry);
    if (p.arc > 0.5 && !v.blinking) {
      g.strokeStyle = v.ink;
      g.lineWidth = Math.max(2.2, r * 0.3);
      g.beginPath();
      g.ellipse(0, ry * 0.4, rx * 0.82, ry * 0.95, 0, Math.PI * 1.08, Math.PI * 1.92);
      g.stroke();
    } else if (v.blinking || pop.y < 0.12) {
      g.strokeStyle = v.ink;
      g.lineWidth = Math.max(2.2, r * 0.28);
      g.beginPath();
      g.moveTo(-rx * 0.9, ry * 0.1);
      g.quadraticCurveTo(0, ry * 0.5, rx * 0.9, ry * 0.1);
      g.stroke();
    } else {
      oval(g, rx, ry, key + Math.round(e.x), v.frame);
      g.fillStyle = '#FFFFFF';
      g.fill();
      g.save();
      g.clip();
      if (f.dizzy > 0.5) {
        g.strokeStyle = COLORS.felt;
        g.lineWidth = lw * 0.9;
        g.beginPath();
        for (let k = 0; k < 20; k++) {
          const a = k * 0.7 + v.t * 9 * (e.side || 1);
          const q = (k / 20) * r * 0.85;
          if (k === 0) g.moveTo(Math.cos(a) * q, Math.sin(a) * q);
          else g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
        }
        g.stroke();
      } else {
        // big glossy pupils: most of what makes a scribble look at you
        const pr = r * FACE.pupil * p.pupil;
        const px = dx * (rx - pr) * 0.86,
          py = dy * (ry - pr) * 0.86;
        g.fillStyle = '#17171B';
        g.beginPath();
        g.ellipse(px, py, pr, pr * 1.06, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#FFFFFF';
        g.beginPath();
        g.arc(px - pr * 0.34, py - pr * 0.4, Math.max(1, pr * 0.34), 0, Math.PI * 2);
        g.arc(px + pr * 0.38, py + pr * 0.42, Math.max(0.6, pr * 0.15), 0, Math.PI * 2);
        g.fill();
      }
      // lids in the creature's own colour
      const top = Math.max(0, Math.min(1, p.top)),
        bot = Math.max(0, Math.min(1, p.bot));
      if (top > 0.03) {
        const y = -ry + top * ry * 2;
        const tilt = (p.in - p.out) * ry * 0.45 * (e.side || 0);
        g.fillStyle = v.lid;
        g.beginPath();
        g.moveTo(-rx * 1.2, -ry * 1.3);
        g.lineTo(rx * 1.2, -ry * 1.3);
        g.lineTo(rx * 1.2, y - tilt);
        g.lineTo(-rx * 1.2, y + tilt);
        g.closePath();
        g.fill();
        g.strokeStyle = v.ink;
        g.lineWidth = lw * 0.8;
        g.beginPath();
        g.moveTo(rx * 1.2, y - tilt);
        g.lineTo(-rx * 1.2, y + tilt);
        g.stroke();
      }
      if (bot > 0.03) {
        const y = ry - bot * ry * 1.6;
        g.fillStyle = v.lid;
        g.beginPath();
        g.moveTo(-rx * 1.2, ry * 1.3);
        g.lineTo(-rx * 1.2, y + ry * 0.3);
        g.quadraticCurveTo(0, y - ry * 0.2, rx * 1.2, y + ry * 0.3);
        g.lineTo(rx * 1.2, ry * 1.3);
        g.closePath();
        g.fill();
      }
      g.restore();
      oval(g, rx, ry, key + Math.round(e.x), v.frame);
      g.strokeStyle = v.ink;
      g.lineWidth = lw;
      g.stroke();
    }
    g.restore();
    // brows only when there is something to say (a resting creature looks friendly, not cross)
    if (p.brow > 0.12 && v.age > FACE.pop) {
      const by = e.y - ry * 1.28 - er * 0.18;
      const side = e.side || 1;
      g.globalAlpha = Math.min(1, p.brow * 1.3);
      g.strokeStyle = v.ink;
      g.lineWidth = lw * 1.35;
      g.beginPath();
      g.moveTo(e.x - side * rx * 0.55, by + p.in * er);
      g.quadraticCurveTo(e.x + side * rx * 0.2, by + (p.in + p.out) * 0.5 * er - er * 0.14, e.x + side * rx * 0.95, by + p.out * er);
      g.stroke();
      g.globalAlpha = 1;
    }
  }
  effort(g, cr, v, er, key);
  g.restore();
}

function drawMouth(g: Ctx, x: number, y: number, w: number, curve: number, open: number, teeth: number, lw: number, v: FaceView, wavy: boolean, key: number) {
  const h = w * 0.5;
  g.save();
  g.translate(x, y);
  g.strokeStyle = v.ink;
  g.lineWidth = lw;
  const jig = hashNoise(key, 77, v.frame) * 0.6;
  const cy = curve * h * 0.62;
  if (open < 0.08) {
    g.beginPath();
    if (wavy) {
      for (let k = 0; k <= 12; k++) {
        const u = k / 12 - 0.5;
        const yy = Math.sin(u * 15 + v.t * 14) * lw * 0.7 + cy * (0.25 - u * u) * 4 * 0.5;
        if (k) g.lineTo(u * w, yy);
        else g.moveTo(u * w, yy);
      }
    } else {
      g.moveTo(-w / 2, -cy * 0.5 + jig);
      g.quadraticCurveTo(0, cy * 1.5, w / 2, -cy * 0.5 - jig);
    }
    g.stroke();
    g.restore();
    return;
  }
  // open: an upper lip that follows the feeling and a jaw that drops
  const o = Math.min(1.25, open);
  const jaw = o * w * 0.62;
  const ends = -cy * 0.45;
  const up = curve > 0 ? cy * 0.35 : cy * 1.1;
  const narrow = 1 - Math.max(0, o - 0.7) * 0.35;
  const hw = (w / 2) * narrow;
  const lips = new Path2D();
  lips.moveTo(-hw, ends);
  lips.quadraticCurveTo(0, up - (curve > 0 ? 0 : jaw * 0.25), hw, ends);
  lips.bezierCurveTo(hw * 1.02, ends + jaw * 0.95, hw * 0.55, ends + jaw * 1.25 + Math.max(0, cy) * 0.6, 0, ends + jaw * 1.25 + Math.max(0, cy) * 0.6);
  lips.bezierCurveTo(-hw * 0.55, ends + jaw * 1.25 + Math.max(0, cy) * 0.6, -hw * 1.02, ends + jaw * 0.95, -hw, ends);
  lips.closePath();
  g.fillStyle = '#4B1B2B';
  g.fill(lips);
  g.save();
  g.clip(lips);
  g.fillStyle = '#F2839B';
  g.beginPath();
  g.ellipse(0, ends + jaw * 1.35 + Math.max(0, cy) * 0.6, hw * 0.62, jaw * 0.55, 0, 0, Math.PI * 2);
  g.fill();
  if (teeth > 0.3 || (curve > 0.6 && o > 0.25)) {
    g.fillStyle = '#FFFDF6';
    if (teeth > 0.3) {
      g.fillRect(-w, -h * 3, w * 2, h * 8);
      g.strokeStyle = v.ink;
      g.lineWidth = lw * 0.6;
      g.beginPath();
      for (let k = -2; k <= 2; k++) g.moveTo((k * w) / 5, -h * 2), g.lineTo((k * w) / 5, h * 3);
      g.moveTo(-w, ends + jaw * 0.6 + up * 0.2);
      g.lineTo(w, ends + jaw * 0.6 + up * 0.2);
      g.stroke();
    } else g.fillRect(-hw * 0.55, -h * 3, hw * 1.1, h * 3 + ends + Math.max(up * 0.75, 0) + jaw * 0.22);
  }
  g.restore();
  g.strokeStyle = v.ink;
  g.lineWidth = lw;
  g.stroke(lips);
  g.restore();
}

/** Comic effort marks and a sweat drop. */
function effort(g: Ctx, cr: Creature, v: FaceView, er: number, key: number) {
  const f = cr.face;
  const xr = v.eyes.reduce((m, e) => Math.max(m, Math.abs(e.x) + e.rx), er);
  const yt = v.eyes.reduce((m, e) => Math.min(m, e.y - e.ry), -er);
  if (f.strain > 0.25 || cr.brain.mode === 'brace') {
    const s = Math.min(1, f.strain + (cr.brain.mode === 'brace' ? 0.4 : 0));
    const flick = Math.floor(v.t * 10) % 2;
    g.strokeStyle = v.ink;
    g.lineWidth = Math.max(2.4, er * 0.18);
    g.globalAlpha = 0.5 + 0.5 * s;
    const R = xr + er * 0.9;
    for (let k = 0; k < 3; k++) {
      const a = -Math.PI / 2 + (k - 1) * 0.55 + (flick ? 0.06 : -0.06);
      g.beginPath();
      g.moveTo(Math.cos(a) * R, yt * 0.5 + Math.sin(a) * R);
      g.lineTo(Math.cos(a) * (R + er * 0.9), yt * 0.5 + Math.sin(a) * (R + er * 0.9));
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  if (f.strain > 0.25 || f.fear > 0.4 || cr.brain.mode === 'brace') {
    const u = (v.t * 1.5 + (key % 10) / 10) % 1;
    const dx = xr + er * 0.3,
      dy = yt + u * er * 1.6;
    g.fillStyle = '#CDE8FA';
    g.strokeStyle = v.ink;
    g.lineWidth = 1.4;
    g.globalAlpha = 1 - u * u;
    g.beginPath();
    g.moveTo(dx, dy - er * 0.6);
    g.quadraticCurveTo(dx + er * 0.42, dy + er * 0.05, dx, dy + er * 0.3);
    g.quadraticCurveTo(dx - er * 0.42, dy + er * 0.05, dx, dy - er * 0.6);
    g.fill();
    g.stroke();
    g.globalAlpha = 1;
  }
}

/** Lid colour for a creature: its wash, a little deeper; bare paper for a line. */
export const lidColor = (c: Crayon, filled: boolean) => (filled ? c.deep : '#FBF6EA');
