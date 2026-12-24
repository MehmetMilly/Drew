// What the band plays on: whatever was in the kitchen. Ink and paper, like everything in the world
// that nobody drew; each hops a little when its owner strikes a note.
import { shape } from './cottage';
import type { Part } from './bandtypes';

type Ctx = CanvasRenderingContext2D;
type P2 = [number, number];
const INK = '#1B1B1F';
const PAPER = '#FFFDF6';
const TIN = '#DCE1E6';
const WOOD = '#E6C598';
const BRASS = '#EAD9B0';

/** "Percy, on the ..." */
export const INSTRUMENT: Record<Part, string> = {
  tuba: 'big pipe',
  boing: 'mattress',
  hoot: 'empty bottle',
  drums: 'saucepans',
  kazoo: 'comb',
  pluck: 'tiny guitar',
  whistle: 'whistle',
  bells: 'spanners',
  choir: 'hairbrush',
};

export interface Held {
  hx: number;
  hy: number;
  r: number;
  /** the ground under its owner */
  foot: number;
  t: number;
  /** s since its last note */
  hit: number;
  dir: number;
  pop: number;
  frame: number;
}

const ring = (x: number, y: number, r: number, ry = r, n = 14): P2[] => Array.from({ length: n }, (_, k) => [x + Math.cos((k / n) * Math.PI * 2) * r, y + Math.sin((k / n) * Math.PI * 2) * ry]);

/** A bent pipe: white edge, ink, then what it is made of. */
function pipe(g: Ctx, draw: (g: Ctx) => void, w: number, fill: string) {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const [c, k] of [['#FFFFFF', w + 12], [INK, w + 6.4], [fill, w]] as const) {
    g.strokeStyle = c;
    g.lineWidth = k;
    g.beginPath();
    draw(g);
    g.stroke();
  }
}

export function drawInstrument(g: Ctx, part: Part, h: Held) {
  const kick = Math.exp(-h.hit * 9);
  const s = Math.max(0.85, Math.min(1.5, h.r / 27)) * (h.pop < 1 ? 0.3 + 0.7 * h.pop + 0.25 * Math.sin(h.pop * Math.PI) : 1);
  const f = h.frame;
  const floor = part === 'drums' || part === 'bells' || part === 'boing';
  g.save();
  if (floor) {
    // stands on the ground, just in front of its player
    g.translate(h.hx, h.foot + 2);
    // small enough to see who is playing
    const q = s * (part === 'bells' ? 0.72 : 0.9);
    g.scale(h.dir * q, q);
  } else {
    // held up to the mouth
    g.translate(h.hx + h.dir * h.r * 0.12, h.hy + h.r * 0.52);
    g.scale(h.dir * s, s);
    g.rotate(-0.1 * kick + Math.sin(h.t * 2.3 + h.hx) * 0.04);
  }
  switch (part) {
    case 'tuba': {
      pipe(g, (q) => (q.moveTo(0, 0), q.quadraticCurveTo(20, 2, 24, 18), q.arc(34, 24, 15, Math.PI, Math.PI * 2.9), q.lineTo(50, -18)), 8, BRASS);
      const b = 1 + 0.16 * kick;
      g.translate(50, -20);
      g.scale(b, b);
      shape(g, [[-6, 6], [-9, -16], [-26, -34], [26, -34], [9, -16], [6, 6]], BRASS, f, 400, { lw: 4 });
      shape(g, ring(0, -35, 26, 8), '#3A3038', f, 408, { lw: 4, edge: false });
      break;
    }
    case 'hoot':
      g.rotate(0.12);
      shape(g, [[-5, -2], [5, -2], [6, 12], [15, 22], [15, 54], [-15, 54], [-15, 22], [-6, 12]], '#BFE3CF', f, 420, { lw: 4 });
      shape(g, [[-9, 30], [9, 30], [9, 43], [-9, 43]], PAPER, f, 426, { lw: 2.6, edge: false });
      break;
    case 'kazoo':
      shape(g, [[-20, -5], [22, -6], [22, 5], [-20, 5]], '#FFC1CC', f, 430, { lw: 3.6 });
      g.strokeStyle = INK;
      g.lineWidth = 2.6;
      g.beginPath();
      for (let k = 0; k < 9; k++) g.moveTo(-17 + k * 4.6, 6), g.lineTo(-17 + k * 4.6, 13 + kick * 2);
      g.stroke();
      break;
    case 'whistle':
      g.rotate(0.55);
      pipe(g, (q) => (q.moveTo(2, 0), q.lineTo(50, 0)), 7, TIN);
      g.fillStyle = INK;
      for (let k = 0; k < 5; k++) g.beginPath(), g.arc(17 + k * 7.5, -1, 1.9, 0, 7), g.fill();
      break;
    case 'pluck': {
      g.translate(0, h.r / s * 0.85);
      g.rotate(-0.5);
      shape(g, [[14, -5], [54, -4], [54, 4], [14, 5]], WOOD, f, 440, { lw: 3.6 });
      shape(g, [[52, -7], [64, -6], [64, 6], [52, 7]], '#C79573', f, 444, { lw: 3.4 });
      shape(g, [...ring(-12, 0, 17, 18, 12).slice(1, 12), ...ring(7, 0, 12, 13, 10).slice(-3), [7, 13]] as P2[], WOOD, f, 448, { lw: 3.8 });
      g.fillStyle = INK;
      g.beginPath();
      g.arc(-3, 0, 5.4, 0, 7);
      g.fill();
      g.strokeStyle = '#6B5340';
      g.lineWidth = 1.5;
      for (const y of [-2.5, 2.5]) {
        g.beginPath();
        g.moveTo(-20, y);
        g.quadraticCurveTo(15, y + Math.sin(h.t * 70) * 5 * kick, 52, y);
        g.stroke();
      }
      break;
    }
    case 'choir':
      // a hairbrush: the best microphone in the house
      g.rotate(0.35);
      g.translate(4, 4);
      shape(g, [[-4, 16], [4, 16], [5, 48], [-5, 48]], '#C9B2FF', f, 460, { lw: 3.6 });
      shape(g, ring(0, 2, 11, 16, 12), '#C9B2FF', f, 464, { lw: 3.8 });
      g.fillStyle = INK;
      for (let k = 0; k < 9; k++) g.beginPath(), g.arc(-4.4 + (k % 3) * 4.4, -6 + Math.floor(k / 3) * 7, 1.5, 0, 7), g.fill();
      break;
    case 'drums': {
      const pan = (x: number, w: number, d: number, key: number, on: number) => {
        g.save();
        g.translate(x, on * 3);
        shape(g, [[-w, -d], [w, -d], [w - 4, 0], [-w + 4, 0]], TIN, f, key, { lw: 4 });
        shape(g, [[w, -d + 6], [w + 17, -d + 3]], null, f, key + 5, { open: true, lw: 6 });
        g.restore();
      };
      const a = Math.sin(h.t * 9) > 0;
      pan(-25, 18, 30, 470, a ? kick : 0);
      pan(20, 21, 22, 480, a ? 0 : kick);
      // two spoons, taking turns
      for (const [x, y, up] of [[-26, -34, a], [20, -26, !a]] as const) {
        const lift = up ? 1 - kick : 0.8;
        g.save();
        g.translate(x + 26, y - 20 - 22 * lift);
        g.rotate(-0.6 + 0.7 * (1 - lift));
        pipe(g, (q) => (q.moveTo(0, 0), q.lineTo(-22, 10)), 3, WOOD);
        shape(g, ring(-26, 12, 7, 5, 9), WOOD, f, 490, { lw: 3 });
        g.restore();
      }
      break;
    }
    case 'bells': {
      // five spanners on a string, longest first
      shape(g, [[-44, 0], [-38, -42]], null, f, 500, { open: true, lw: 5 });
      shape(g, [[44, 0], [38, -42]], null, f, 503, { open: true, lw: 5 });
      shape(g, [[-40, -42], [40, -42]], null, f, 506, { open: true, lw: 3.4 });
      const on = Math.floor(h.t * 3) % 5;
      for (let k = 0; k < 5; k++) {
        const L = 32 - k * 4;
        g.save();
        g.translate(-30 + k * 15, -41);
        g.rotate(k === on ? Math.sin(h.t * 40) * 0.25 * kick : 0);
        shape(g, [[-4, 0], [4, 0], [3, L - 6], [6, L], [0, L - 3], [-6, L], [-3, L - 6]], TIN, f, 510 + k * 4, { lw: 3, edge: k === 0 || k === 4 });
        g.restore();
      }
      break;
    }
    case 'boing': {
      // a mattress spring in a biscuit tin
      const z = 40 + 16 * Math.sin(Math.min(h.hit, 1.2) * 34) * Math.exp(-h.hit * 4);
      shape(g, [[-22, 0], [-22, -18], [22, -18], [22, 0]], '#FFC1CC', f, 530, { lw: 4 });
      pipe(g, (q) => { for (let k = 0; k <= 30; k++) { const u = k / 30; const x = Math.sin(u * 22) * 11, y = -18 - z * u; k ? q.lineTo(x, y) : q.moveTo(x, y); } }, 1.4, TIN);
      shape(g, ring(0, -24 - z, 9, 9, 10), PAPER, f, 536, { lw: 3.6 });
      break;
    }
  }
  g.restore();
}
