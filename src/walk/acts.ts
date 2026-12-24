// The small shows that go with a drawing (knows.ts): notes, hearts, a private rain cloud. Also the
// thought bubble he makes wishes in, the ghost of a crayon that shows how to draw, and his own try.
import { crayon } from '../render/crayons';
import { crayonShape } from './ground';
import type { Gag } from './knows';
import type { View } from './scenery';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const INK = '#1B1B1F';
const cl = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const h = (k: number, s = 0) => {
  const v = Math.sin(k * 127.1 + s * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export interface Stage {
  x: number;
  y: number;
  r: number;
  /** top of whoever is around, and the ground below */
  top: number;
  foot: number;
}

const COLORS = ['#F2C230', '#FF8FB1', '#8CC4F8', '#9ADFA0', '#C9A2F5'];

/** `gag` null: the ghost of a crayon, showing a newcomer how it is done. */
export function drawAct(g: Ctx, gag: Gag | null, u: number, t: number, s: Stage, guy: { x: number; y: number }, color = 0) {
  if (!gag) return demo(g, u, s, color);
  if (!gag.fx || !gag.dur || u > gag.dur) return;
  const fade = Math.min(1, u * 5, (gag.dur - u) * 2.5);
  const foot = isFinite(s.foot) ? s.foot : s.y + 60;
  g.save();
  g.lineCap = g.lineJoin = 'round';
  switch (gag.fx) {
    case 'notes':
    case 'hearts':
    case 'bubbles':
    case 'zzz': {
      if (gag.fx === 'zzz') break; // he does those himself (guy.ts)
      for (let k = 0; k < 7; k++) {
        const q = (t * 0.55 + k / 7) % 1;
        const x = s.x + (h(k) - 0.5) * s.r * 3 + Math.sin(q * 6 + k) * 12,
          y = s.y - s.r * 0.6 - q * 120;
        g.globalAlpha = fade * Math.sin(q * Math.PI);
        if (gag.fx === 'bubbles') {
          g.strokeStyle = '#fff';
          g.fillStyle = 'rgba(160,215,250,.5)';
          g.lineWidth = 2.4;
          g.beginPath();
          g.arc(x, y, 4 + 7 * h(k, 2), 0, TAU);
          g.fill();
          g.stroke();
          continue;
        }
        g.save();
        g.translate(x, y);
        g.rotate(Math.sin(t * 3 + k) * 0.25);
        gag.fx === 'notes' ? note(g, 13, COLORS[k % 5]) : heart(g, 9 + 5 * h(k, 3), k % 2 ? '#FF7FA4' : '#FFB3C7');
        g.restore();
      }
      break;
    }
    case 'snow':
    case 'petals':
    case 'confetti':
      for (let k = 0; k < (gag.fx === 'confetti' ? 34 : 20); k++) {
        const q = (t * (gag.fx === 'confetti' ? 0.6 : 0.32) + h(k)) % 1;
        const x = s.x + (h(k, 1) - 0.5) * s.r * 5 + Math.sin(q * 7 + k) * 16,
          y = s.top - 110 + q * (foot - s.top + 90);
        g.globalAlpha = fade * Math.min(1, (1 - q) * 5);
        g.fillStyle = gag.fx === 'snow' ? '#fff' : gag.fx === 'petals' ? (k % 2 ? '#FFB3C7' : '#FFFFFF') : COLORS[k % 5];
        g.save();
        g.translate(x, y);
        g.rotate(t * 3 + k);
        g.beginPath();
        if (gag.fx === 'snow') g.arc(0, 0, 2.6 + 2.4 * h(k, 3), 0, TAU);
        else if (gag.fx === 'petals') g.ellipse(0, 0, 6, 3.2, 0, 0, TAU);
        else g.rect(-5, -3, 10, 6 * Math.abs(Math.cos(t * 5 + k)) + 1);
        g.fill();
        g.restore();
      }
      break;
    case 'rain': {
      // a cloud of his very own
      const x = guy.x + 4,
        y = s.top - 78 - 30 * (1 - cl(u * 3));
      g.globalAlpha = fade;
      g.strokeStyle = '#5E9FDC';
      g.lineWidth = 3;
      g.beginPath();
      for (let k = 0; k < 9; k++) {
        const q = (t * 2.1 + h(k)) % 1;
        const rx = x - 34 + k * 8.5,
          ry = y + 14 + q * (guy.y - y - 26);
        g.moveTo(rx, ry);
        g.lineTo(rx - 2, ry + 9);
      }
      g.stroke();
      for (const [c, w] of [[INK, 3.6], ['#C3CBDA', 0]] as const) {
        g.beginPath();
        for (const [dx, dy, r] of [[-26, 2, 16], [-6, -8, 21], [18, -4, 18], [34, 4, 13]]) g.moveTo(x + dx + r, y + dy), g.arc(x + dx, y + dy, r + w, 0, TAU);
        g.fillStyle = c;
        g.fill();
      }
      break;
    }
    case 'stars':
    case 'sparks':
      for (let k = 0; k < 9; k++) {
        const q = (t * (gag.fx === 'sparks' ? 1.3 : 0.7) + k / 9) % 1;
        const a = gag.fx === 'sparks' ? -Math.PI / 2 + (h(k) - 0.5) * 1.1 : (k / 9) * TAU + t;
        const d = gag.fx === 'sparks' ? q * 110 : s.r * 1.1 + 18 * Math.sin(q * Math.PI);
        g.globalAlpha = fade * (gag.fx === 'sparks' ? 1 - q : Math.sin(q * Math.PI));
        star(g, s.x + Math.cos(a) * d, s.y - s.r * (gag.fx === 'sparks' ? 0.7 : 0) + Math.sin(a) * d, gag.fx === 'sparks' ? 5 + 4 * h(k, 4) : 9, gag.fx === 'sparks' ? (k % 2 ? '#FF7A3D' : '#FFC24A') : '#F2C230');
      }
      break;
    case 'milk':
      g.strokeStyle = '#fff';
      g.fillStyle = '#fff';
      for (let k = 0; k < 12; k++) {
        const q = (t * 1.5 + k / 12) % 1;
        const side = k % 2 ? 1 : -1;
        g.globalAlpha = fade;
        g.beginPath();
        g.arc(s.x + side * q * 46 * (0.6 + 0.5 * h(k)), s.top - 8 - 90 * Math.sin(q * Math.PI * 0.95), 5, 0, TAU);
        g.fill();
      }
      break;
    case 'crumbs':
      for (let k = 0; k < 10; k++) {
        g.globalAlpha = fade;
        g.fillStyle = k % 2 ? '#D9A066' : '#F0D0A0';
        g.beginPath();
        g.arc(guy.x + (h(k) - 0.5) * 90 * cl(u * 2), guy.y + 4 + u * u * 160 * (0.6 + h(k, 2)) - 40 * u, 3.4, 0, TAU);
        g.fill();
      }
      break;
    case 'dust':
      g.fillStyle = 'rgba(255,255,255,.85)';
      for (let k = 0; k < 6; k++) {
        const q = (t * 1.6 + k / 6) % 1;
        g.globalAlpha = fade * (1 - q) * 0.8;
        g.beginPath();
        g.arc(s.x - s.r - 20 - q * 90, foot - 8 - q * 16 * h(k, 5), 7 + 12 * q, 0, TAU);
        g.fill();
      }
      break;
    case 'swirl':
      g.strokeStyle = '#fff';
      for (let k = 0; k < 5; k++) {
        const y = foot - 10 - k * ((foot - s.top + 30) / 5),
          r = 34 + k * 17;
        g.globalAlpha = fade * 0.8;
        g.lineWidth = 4;
        g.beginPath();
        g.ellipse(s.x + Math.sin(t * 6 + k) * 9, y, r, r * 0.24, 0, t * 9 + k, t * 9 + k + 4.4);
        g.stroke();
      }
      break;
    case 'glow': {
      const R = s.r * 2.6 * (1 + 0.05 * Math.sin(t * 9));
      const q = g.createRadialGradient(s.x, s.y, s.r * 0.7, s.x, s.y, R);
      q.addColorStop(0, 'rgba(255,232,150,.65)');
      q.addColorStop(1, 'rgba(255,232,150,0)');
      g.globalAlpha = fade;
      g.fillStyle = q;
      g.beginPath();
      g.arc(s.x, s.y, R, 0, TAU);
      g.fill();
      g.strokeStyle = '#F2C230';
      g.lineWidth = 5;
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU + t * 0.5;
        g.moveTo(s.x + Math.cos(a) * s.r * 1.5, s.y + Math.sin(a) * s.r * 1.5);
        g.lineTo(s.x + Math.cos(a) * s.r * 1.8, s.y + Math.sin(a) * s.r * 1.8);
      }
      g.stroke();
      break;
    }
  }
  g.restore();
}

function note(g: Ctx, r: number, c: string) {
  for (const [col, lw] of [['#fff', 7], [c, 0]] as const) {
    g.fillStyle = g.strokeStyle = col;
    g.beginPath();
    g.ellipse(-r * 0.3, r * 0.7, r * 0.5, r * 0.38, -0.4, 0, TAU);
    g.moveTo(r * 0.12, r * 0.7);
    g.rect(r * 0.05, -r * 1.1, r * 0.22, r * 1.8);
    g.rect(r * 0.05, -r * 1.1, r * 0.8, r * 0.34);
    if (lw) (g.lineWidth = lw), g.stroke();
    g.fill();
  }
}
function heart(g: Ctx, r: number, c: string) {
  g.beginPath();
  g.moveTo(0, r * 0.9);
  g.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.7, -r * 1.3, 0, -r * 0.4);
  g.bezierCurveTo(r * 0.7, -r * 1.3, r * 1.6, -r * 0.2, 0, r * 0.9);
  g.strokeStyle = '#fff';
  g.lineWidth = 5;
  g.stroke();
  g.fillStyle = c;
  g.fill();
}
function star(g: Ctx, x: number, y: number, r: number, c: string) {
  g.fillStyle = c;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU - Math.PI / 2,
      q = i % 2 ? r * 0.45 : r;
    i ? g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q) : g.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.fill();
}

/** A thought bubble over his head: the thing he would love. */
export function drawWish(g: Ctx, x: number, y: number, head: number, thing: string, u: number, life: number, v: View) {
  const pop = u < 0.25 ? Math.sin((u / 0.25) * Math.PI * 0.6) * 1.05 : 1;
  const out = cl((u - life + 0.25) / 0.25);
  g.save();
  g.globalAlpha = 1 - out;
  g.font = '34px "Gochi Hand", cursive';
  const W = g.measureText(thing).width + 74,
    H = 66;
  const cx = cl(x + 34, v.x + W / 2 + 14, v.x + v.w - W / 2 - 14),
    cy = Math.max(v.y + 150, y - 66);
  const puffs = () => {
    g.beginPath();
    g.roundRect(cx - W / 2, cy - H / 2, W, H, 30);
    for (let k = 0; k < 5; k++) {
      const px = cx - W / 2 + 26 + (k * (W - 52)) / 4;
      g.moveTo(px + 20, cy - H / 2 + 6);
      g.arc(px, cy - H / 2 + 6, 20, 0, TAU);
      g.moveTo(px + 19, cy + H / 2 - 6);
      g.arc(px, cy + H / 2 - 6, 19, 0, TAU);
    }
    for (const [q, r] of [[0.35, 9], [0.7, 5.5]]) {
      const bx = cx + (x - cx) * (0.4 + q * 0.6),
        by = cy + H / 2 + 16 + (head - 18 - cy - H / 2 - 16) * q;
      g.moveTo(bx + r, by);
      g.arc(bx, by, r, 0, TAU);
    }
  };
  g.translate(cx, cy);
  g.scale(pop, pop);
  g.translate(-cx, -cy);
  g.lineJoin = 'round';
  puffs();
  g.strokeStyle = INK;
  g.lineWidth = 7;
  g.stroke();
  g.fillStyle = '#fff';
  g.fill();
  star(g, cx - W / 2 + 32, cy, 15, '#F2C230');
  g.fillStyle = INK;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(thing, cx - W / 2 + 54, cy + 2);
  g.restore();
}

// ---------------------------------------------------------------- how it is done

type P = [number, number];
/** a blob on two legs with two eyes, the way anybody would */
const DEMO: P[][] = [
  Array.from({ length: 30 }, (_, k): P => {
    const a = -Math.PI / 2 + (k / 29) * TAU * 1.02;
    const r = 1 + 0.07 * Math.sin(a * 3 + 1);
    return [Math.cos(a) * 66 * r, -108 + Math.sin(a) * 48 * r];
  }),
  [[-28, -64], [-31, -34], [-34, -4], [-46, -2]],
  [[24, -63], [28, -34], [30, -4], [44, -2]],
];
const lenOf = (p: P[]) => p.reduce((s, q, k) => (k ? s + Math.hypot(q[0] - p[k - 1][0], q[1] - p[k - 1][1]) : 0), 0);

/** Draws strokes up to `d` px in; returns where the tip is, null once done. */
function partly(g: Ctx, ss: P[][], d: number): P | null {
  let left = d;
  for (const s of ss) {
    if (left <= 0) return s[0];
    g.beginPath();
    g.moveTo(s[0][0], s[0][1]);
    for (let k = 1; k < s.length; k++) {
      const L = Math.hypot(s[k][0] - s[k - 1][0], s[k][1] - s[k - 1][1]);
      if (left < L) {
        const u = left / L;
        const p: P = [s[k - 1][0] + (s[k][0] - s[k - 1][0]) * u, s[k - 1][1] + (s[k][1] - s[k - 1][1]) * u];
        g.lineTo(p[0], p[1]);
        g.stroke();
        return p;
      }
      left -= L;
      g.lineTo(s[k][0], s[k][1]);
    }
    g.stroke();
  }
  return null;
}

function demo(g: Ctx, u: number, s: Stage, color: number) {
  const total = DEMO.reduce((a, q) => a + lenOf(q), 0);
  const d = cl(u / 2.9) * total;
  const c = crayon(color);
  g.save();
  g.translate(s.x, s.foot);
  g.lineCap = g.lineJoin = 'round';
  g.globalAlpha = 0.8 * Math.min(1, u * 4) * cl((4.4 - u) * 2);
  g.setLineDash([2, 13]);
  g.strokeStyle = '#fff';
  g.lineWidth = 11;
  partly(g, DEMO, d);
  g.strokeStyle = '#5E9FDC';
  g.lineWidth = 6;
  const tip = partly(g, DEMO, d);
  g.setLineDash([]);
  if (tip) {
    g.globalAlpha = Math.min(1, u * 5);
    g.translate(tip[0], tip[1]);
    g.rotate(-0.95);
    g.translate(34, 0);
    g.scale(-1, 1);
    crayonShape(g, 72, 19, c.fill, c.deep);
  }
  g.restore();
}

/** His own idea of a horse. */
const HORSE: P[][] = [
  [[-40, -52], [34, -56], [38, -30], [-38, -27], [-41, -53]],
  [[34, -54], [50, -84], [70, -80], [66, -68], [48, -62]],
  [[-32, -28], [-37, -1]],
  [[-18, -28], [-15, 1]],
  [[18, -30], [15, -8]],
  [[31, -30], [38, 0]],
  [[-41, -50], [-56, -40], [-52, -24]],
  [[56, -78], [57, -76]],
];

/** He draws himself a horse. It stands up, thinks about it, and falls over. */
export function drawTry(g: Ctx, x: number, y: number, u: number, t: number) {
  if (u < 0) return;
  const total = HORSE.reduce((a, q) => a + lenOf(q), 0);
  const d = cl(u / 2.2) * total;
  const fall = cl((u - 3.1) / 0.5);
  const gone = cl((u - 6.4) / 0.8);
  g.save();
  g.translate(x + 30, y);
  const wob = u > 2.3 && u < 3.1 ? Math.sin(t * 22) * 0.05 * (u - 2.3) : 0;
  // over it goes, onto its back, legs in the air
  g.translate(0, -30 * Math.sin(Math.PI * fall) - 78 * fall * fall);
  g.rotate(wob + Math.PI * fall * fall * 0.985);
  if (fall >= 1) g.translate(-6 * Math.abs(Math.sin(cl((u - 3.6) / 0.3) * Math.PI)), 0);
  g.lineCap = g.lineJoin = 'round';
  g.globalAlpha = 1 - gone;
  g.strokeStyle = '#fff';
  g.lineWidth = 13;
  partly(g, HORSE, d);
  g.strokeStyle = INK;
  g.lineWidth = 6;
  partly(g, HORSE, d);
  g.restore();
}
