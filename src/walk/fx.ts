// Juice for the walk: paint drops, crumbs, stars, and words shouted over the world.
import { hashNoise } from '../sim/rng';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const INK = '#1B1B1F';

type Shape = 'drop' | 'crumb' | 'star' | 'puff' | 'dash' | 'heart' | 'note';
interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  age: number;
  color: string;
  shape: Shape;
  rot: number;
  spin: number;
  g: number;
  back: boolean;
}
interface Word {
  text: string;
  at: () => { x: number; y: number } | null;
  x: number;
  y: number;
  age: number;
  life: number;
  size: number;
  color: string;
  edge: string;
  tilt: number;
  wait: number;
  key: string;
}
interface Splat {
  x: number;
  y: number;
  r: number;
  color: string;
  seed: number;
  age: number;
}
interface Ring {
  x: number;
  y: number;
  r: number;
  age: number;
  life: number;
  color: string;
}

const MAX = 420;

export class Fx {
  bits: Bit[] = [];
  words: Word[] = [];
  splats: Splat[] = [];
  rings: Ring[] = [];
  private n = 1;
  shake = 0;

  private r(k = 0) {
    return hashNoise(this.n++, k, 77);
  }

  clear() {
    this.bits = [];
    this.words = [];
    this.splats = [];
    this.rings = [];
    this.shake = 0;
  }

  burst(x: number, y: number, n: number, color: string | string[], o: { speed?: number; r?: number; life?: number; shape?: Shape; g?: number; up?: number; spread?: number; back?: boolean } = {}) {
    const S = o.speed ?? 260;
    for (let k = 0; k < n && this.bits.length < MAX; k++) {
      const a = this.r(1) * Math.PI;
      const v = S * (0.35 + 0.65 * Math.abs(this.r(2)));
      this.bits.push({
        x: x + this.r(3) * (o.spread ?? 8),
        y: y + this.r(4) * (o.spread ?? 8),
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - (o.up ?? 90),
        r: (o.r ?? 5) * (0.6 + 0.6 * Math.abs(this.r(5))),
        life: (o.life ?? 0.8) * (0.7 + 0.5 * Math.abs(this.r(6))),
        age: 0,
        color: Array.isArray(color) ? color[this.n % color.length] : color,
        shape: o.shape ?? 'drop',
        rot: this.r(7) * 3,
        spin: this.r(8) * 9,
        g: o.g ?? 900,
        back: !!o.back,
      });
    }
  }

  /** Colour that lands and stays on the page for a while. */
  splat(x: number, y: number, r: number, color: string) {
    this.splats.push({ x, y, r, color, seed: this.n++, age: 0 });
    if (this.splats.length > 14) this.splats.shift();
  }

  ring(x: number, y: number, r: number, color: string, life = 0.4) {
    this.rings.push({ x, y, r, age: 0, life, color });
  }

  /** One word per speaker: a new one replaces what they were saying. */
  say(key: string, text: string, at: () => { x: number; y: number } | null, o: { size?: number; life?: number; color?: string; edge?: string; wait?: number } = {}) {
    const p = at();
    if (!p) return;
    this.words = this.words.filter((w) => w.key !== key);
    this.words.push({ key, text, at, x: p.x, y: p.y, age: 0, life: o.life ?? 1.1 + text.length * 0.035, size: o.size ?? 27, color: o.color ?? INK, edge: o.edge ?? '#FFFFFF', tilt: this.r(9) * 0.09, wait: o.wait ?? 0 });
    if (this.words.length > 6) this.words.shift();
  }

  step(dt: number) {
    for (const b of this.bits) {
      b.age += dt;
      b.vy += b.g * dt;
      b.vx *= 1 - 1.4 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
    }
    this.bits = this.bits.filter((b) => b.age < b.life);
    for (const w of this.words) {
      if (w.wait > 0) {
        w.wait -= dt;
        continue;
      }
      w.age += dt;
      const p = w.at();
      if (p) (w.x += (p.x - w.x) * Math.min(1, dt * 14)), (w.y += (p.y - w.y) * Math.min(1, dt * 14));
    }
    this.words = this.words.filter((w) => w.age < w.life);
    for (const s of this.splats) s.age += dt;
    this.splats = this.splats.filter((s) => s.age < 14);
    for (const r of this.rings) r.age += dt;
    this.rings = this.rings.filter((r) => r.age < r.life);
    this.shake *= Math.exp(-dt * 7);
  }

  drawSplats(g: Ctx) {
    for (const s of this.splats) {
      const pop = Math.min(1, s.age / 0.09);
      g.globalAlpha = 0.72 * Math.min(1, (14 - s.age) / 3);
      g.fillStyle = s.color;
      g.beginPath();
      const n = 22;
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * TAU;
        const spike = hashNoise(k % n, s.seed, 6);
        const rr = s.r * pop * (spike > 0.55 ? 1.5 : 0.85 + 0.22 * spike);
        const x = s.x + Math.cos(a) * rr * 1.35,
          y = s.y + Math.sin(a) * rr * 0.5;
        k ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.fill();
      for (let k = 0; k < 5; k++) {
        const a = hashNoise(k, s.seed, 7) * Math.PI,
          d = s.r * (1.7 + 0.7 * Math.abs(hashNoise(k, s.seed, 8)));
        g.beginPath();
        g.ellipse(s.x + Math.cos(a) * d * 1.3, s.y + Math.sin(a) * d * 0.4, s.r * 0.16, s.r * 0.09, 0, 0, TAU);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  /** `back`: the ones meant to fly out from behind the creatures */
  draw(g: Ctx, back = false) {
    if (back) for (const r of this.rings) {
      const u = r.age / r.life;
      g.globalAlpha = 1 - u;
      g.strokeStyle = r.color;
      g.lineWidth = 10 * (1 - u) + 1;
      g.beginPath();
      g.arc(r.x, r.y, r.r * (1 - Math.pow(1 - u, 3)), 0, TAU);
      g.stroke();
    }
    for (const b of this.bits) {
      if (b.back !== back) continue;
      const u = b.age / b.life;
      g.globalAlpha = u > 0.65 ? (1 - u) / 0.35 : 1;
      g.fillStyle = b.color;
      if (b.shape === 'drop') {
        const v = Math.hypot(b.vx, b.vy);
        g.save();
        g.translate(b.x, b.y);
        g.rotate(Math.atan2(b.vy, b.vx));
        g.beginPath();
        g.ellipse(0, 0, b.r * (1 + Math.min(1.1, v / 420)), b.r * (1 - Math.min(0.4, v / 1100)), 0, 0, TAU);
        g.fill();
        g.restore();
      } else if (b.shape === 'puff') {
        g.globalAlpha *= 0.75;
        g.beginPath();
        g.arc(b.x, b.y, b.r * (0.5 + u * 1.5), 0, TAU);
        g.fill();
      } else {
        g.save();
        g.translate(b.x, b.y);
        g.rotate(b.rot);
        g.beginPath();
        if (b.shape === 'crumb') g.roundRect(-b.r, -b.r * 0.5, b.r * 2, b.r, b.r * 0.4);
        else if (b.shape === 'dash') g.roundRect(-b.r * 1.6, -1.4, b.r * 3.2, 2.8, 1.4);
        else if (b.shape === 'heart') heart(g, b.r);
        else if (b.shape === 'note') note(g, b.r);
        else
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * TAU - Math.PI / 2,
              rr = i % 2 ? b.r * 0.45 : b.r;
            i ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          }
        g.fill();
        g.restore();
      }
    }
    g.globalAlpha = 1;
  }

  drawWords(g: Ctx, x0 = -Infinity, x1 = Infinity) {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    for (const w of this.words) {
      if (w.wait > 0) continue;
      const u = w.age;
      const pop = u < 0.16 ? 0.3 + 0.85 * Math.sin((u / 0.16) * Math.PI * 0.62) : u < 0.26 ? 1.1 - 0.1 * ((u - 0.16) / 0.1) : 1;
      const out = Math.max(0, (u - w.life + 0.2) / 0.2);
      g.save();
      g.font = `${w.size}px "Gochi Hand", cursive`;
      const half = g.measureText(w.text).width / 2 + 8;
      g.translate(Math.max(x0 + half, Math.min(x1 - half, w.x)), w.y - 10 * out);
      g.rotate(w.tilt + Math.sin(u * 5) * 0.015);
      g.scale(pop, pop);
      g.globalAlpha = 1 - out;
      g.strokeStyle = w.edge;
      g.lineWidth = w.size * 0.3;
      g.strokeText(w.text, 0, 0);
      g.fillStyle = w.color;
      g.fillText(w.text, 0, 0);
      g.restore();
    }
  }
}

function heart(g: Ctx, r: number) {
  g.moveTo(0, r * 0.9);
  g.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.7, -r * 1.3, 0, -r * 0.4);
  g.bezierCurveTo(r * 0.7, -r * 1.3, r * 1.6, -r * 0.2, 0, r * 0.9);
}
function note(g: Ctx, r: number) {
  g.ellipse(-r * 0.3, r * 0.7, r * 0.55, r * 0.42, -0.4, 0, TAU);
  g.rect(r * 0.08, -r * 1.2, r * 0.24, r * 1.9);
  g.rect(r * 0.08, -r * 1.2, r * 0.8, r * 0.34);
}
