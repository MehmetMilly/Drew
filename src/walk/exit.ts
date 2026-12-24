// How Little Guy goes: the world holds its breath, he looks at us, and then it happens. Every
// cause has its own way out. He floats off as an angel afterwards (game.ts): he is a drawing.
import { eraserAt, spark } from './actors';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const INK = '#17171B';
const SCARF = '#F2C230';
const RED = '#E23B2E';
const cl = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => 1 - Math.pow(1 - cl(v), 3);

/** s he is held still, looking at the player */
export const HOLD = 0.62;
/** s from the end until the angel leaves */
export const LEAVES: Record<string, number> = { fell: 1.45, spiked: 1.35, snipped: 1.7 };
export const leavesAt = (cause: string) => LEAVES[cause] ?? 1.25;
/** the moment to take a picture of it */
export const pictureAt = (cause: string) => (cause === 'blast' ? 0.5 : cause === 'fell' ? 0.6 : cause === 'erased' ? 0.75 : 1);

interface Pose {
  arms?: 'up' | 'down' | 'out' | 'sign';
  legs?: number; // how far apart
  eyes?: 'wide' | 'flat' | 'shut' | 'up';
  body?: 'all' | 'top' | 'legs';
  col?: string;
  run?: number;
}

/** Him, on his own two feet at 0,0, drawn without a body behind him. */
export function doll(g: Ctx, o: Pose = {}) {
  const col = o.col ?? INK;
  const L = (o.legs ?? 6) + 0;
  const limbs = () => {
    g.beginPath();
    if (o.body !== 'top') {
      const r = o.run ?? 0;
      g.moveTo(0, -20);
      g.lineTo(-L - Math.sin(r) * 9, -Math.max(0, Math.sin(r)) * 6);
      g.moveTo(0, -20);
      g.lineTo(L + Math.sin(r) * 9, -Math.max(0, -Math.sin(r)) * 6);
    }
    if (o.body !== 'legs') {
      g.moveTo(0, -20);
      g.lineTo(0, -40);
      for (const s of [-1, 1]) {
        g.moveTo(0, -37);
        if (o.arms === 'up') g.lineTo(s * 12, -46), g.lineTo(s * 15, -60);
        else if (o.arms === 'out') g.lineTo(s * 20, -38);
        else if (o.arms === 'sign' && s > 0) g.lineTo(13, -44), g.lineTo(17, -52);
        else g.lineTo(s * 7, -29), g.lineTo(s * 8, -21);
      }
    }
    g.stroke();
  };
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = '#fff';
  g.lineWidth = 9.5;
  limbs();
  if (o.body !== 'legs') {
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(0, -53, 15, 0, TAU);
    g.fill();
  }
  g.strokeStyle = col;
  g.lineWidth = 4.6;
  limbs();
  if (o.body === 'legs') return;
  g.strokeStyle = SCARF;
  g.lineWidth = 6.6;
  g.beginPath();
  g.moveTo(-6, -40);
  g.quadraticCurveTo(0, -37, 6, -40);
  g.moveTo(-5, -39);
  g.quadraticCurveTo(-16, -36, -20, -27);
  g.stroke();
  g.fillStyle = col;
  g.beginPath();
  g.arc(0, -53, 12, 0, TAU);
  g.fill();
  face(g, 0, -53, o.eyes ?? 'wide', col);
}

function face(g: Ctx, x: number, y: number, eyes: Pose['eyes'], col: string) {
  for (const s of [-1, 1]) {
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    g.lineWidth = 2.2;
    g.lineCap = 'round';
    if (eyes === 'shut') {
      g.beginPath();
      g.moveTo(x + s * 5 - 2.6, y - 1);
      g.lineTo(x + s * 5 + 2.6, y - 1);
      g.stroke();
      continue;
    }
    g.beginPath();
    g.ellipse(x + s * 5, y - 1.5, 4.4, eyes === 'flat' ? 2.6 : 5.2, 0, 0, TAU);
    g.fill();
    g.fillStyle = col === INK ? INK : '#222';
    g.beginPath();
    g.arc(x + s * 5, y - 1.5 - (eyes === 'up' ? 2.4 : 0), eyes === 'wide' ? 1.3 : 1.6, 0, TAU);
    g.fill();
  }
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.beginPath();
  if (eyes === 'wide') g.ellipse(x, y + 6.6, 1.7, 2, 0, 0, TAU);
  else g.moveTo(x - 3, y + 6), g.lineTo(x + 3, y + 6);
  g.stroke();
}

/** `u`: s since the end. Drawn at his feet, in world px. */
export function drawExit(g: Ctx, cause: string, x: number, y: number, u: number, t: number) {
  const b = u - HOLD; // the gag starts here
  const jit = b < 0 && u > 0.3 ? Math.sin(t * 70) * 0.8 : 0;
  g.save();
  g.translate(x + jit, y);
  switch (cause) {
    case 'fell': {
      // the cartoon law: nobody falls until they have looked down
      const drop = b > 0 ? 1500 * b * b : 0;
      if (drop < 900) {
        g.translate(0, drop);
        doll(g, { arms: 'sign', eyes: u < 0.25 ? 'flat' : b > 0 ? 'up' : 'wide' });
        sign(g, 17, -52, b > 0 ? 'bye' : 'oh.');
      }
      if (b > 0.75) puff(g, 0, 210, (b - 0.75) / 0.5);
      break;
    }
    case 'spiked': {
      if (b < 0) {
        doll(g, { arms: 'out', eyes: 'wide', legs: 9 });
        break;
      }
      const up = 760 * ease(b / 0.55);
      g.translate(0, -up);
      g.rotate(b * 3);
      doll(g, { arms: 'up', eyes: 'wide' });
      break;
    }
    case 'snipped': {
      const s = ease((u - 0.25) / 0.3);
      g.save();
      if (b > 0.15) g.translate((b - 0.15) * 260, -Math.abs(Math.sin(b * 16)) * 5);
      doll(g, { body: 'legs', run: b > 0.15 ? t * 26 : 0 });
      g.restore();
      const fall = cl(b * 3);
      g.translate(-9 * s, 20 * fall * fall);
      g.rotate(-0.12 * s);
      doll(g, { body: 'top', arms: b > 0.2 ? 'up' : 'down', eyes: b > 0.1 ? 'flat' : 'wide' });
      break;
    }
    case 'squashed':
    case 'stamped': {
      // as flat as he is going to get; the wind lifts him off the page and puts him down again
      const peel = Math.sin(Math.PI * cl(b / 1.7));
      g.translate(Math.sin(b * 5) * 30 * peel, -90 * peel);
      g.rotate(Math.sin(b * 5) * 0.4 * peel);
      const flat = 0.16 + 0.55 * peel;
      g.scale(1.9 - 0.7 * peel, flat);
      doll(g, { arms: 'out', legs: 14, eyes: 'flat' });
      if (cause === 'stamped') {
        g.strokeStyle = g.fillStyle = RED;
        g.lineWidth = 3;
        g.rotate(-0.2);
        g.strokeRect(-30, -44, 60, 24);
        g.font = '22px "Gochi Hand", cursive';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('NOPE', 0, -31);
      }
      break;
    }
    case 'blast': {
      const fall = cl(b / 0.25);
      if (fall < 1) {
        // hair on end, and the eyes
        g.strokeStyle = INK;
        g.lineWidth = 3.4;
        g.beginPath();
        for (let k = -3; k <= 3; k++) g.moveTo(k * 3.4, -62), g.lineTo(k * 8 + Math.sin(k * 5) * 3, -82 - 4 * Math.cos(k * 3));
        g.stroke();
        g.save();
        g.translate(0, fall * 40);
        g.scale(1 + fall * 0.4, 1 - fall * 0.85);
        doll(g, { arms: 'down', eyes: u < 0.34 ? 'shut' : 'wide', col: '#3A353F' });
        g.restore();
      } else {
        g.fillStyle = '#3A353F';
        g.beginPath();
        g.moveTo(-26, 0);
        g.quadraticCurveTo(-14, -8, 0, -21);
        g.quadraticCurveTo(14, -8, 26, 0);
        g.fill();
        face(g, 0, -9, b > 0.55 ? 'shut' : 'flat', INK);
        g.strokeStyle = SCARF;
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(-12, -3);
        g.lineTo(12, -4);
        g.stroke();
      }
      for (let k = 0; k < 3; k++) {
        const q = (t * 0.7 + k / 3) % 1;
        g.globalAlpha = 0.5 * (1 - q);
        g.fillStyle = '#6A6470';
        g.beginPath();
        g.arc(Math.sin(q * 6 + k * 2) * 8, -40 - q * 60 + fall * 28, 4 + 7 * q, 0, TAU);
        g.fill();
      }
      g.globalAlpha = 1;
      break;
    }
    case 'rubbed out':
    case 'erased': {
      // from the feet up, until only the eyes are left to notice
      const up = ease((u - 0.2) / 0.85) * 62;
      g.save();
      g.beginPath();
      g.rect(-60, -140, 120, 140 - up);
      g.clip();
      doll(g, { arms: 'up', eyes: u < 0.3 ? 'wide' : 'flat' });
      g.restore();
      if (b > 0.18 && b < 0.62) face(g, 0, -53, b > 0.42 ? 'shut' : 'flat', INK);
      if (cause === 'erased' && b < 0.3) for (const s of [-1, 1]) eraserAt(g, s * (22 + Math.sin(t * 24) * 4), -up - 6, s * 0.3, 0.12, -s, { x: 0, y: -60 });
      break;
    }
    default:
      if (b < 0.2) doll(g, { arms: 'up', eyes: 'wide' });
      if (cause === 'fuse') spark(g, 0, -60, 8, t);
  }
  g.restore();
}

function sign(g: Ctx, x: number, y: number, text: string) {
  g.strokeStyle = INK;
  g.lineWidth = 3.4;
  g.beginPath();
  g.moveTo(x, y + 6);
  g.lineTo(x, y - 14);
  g.stroke();
  g.fillStyle = '#FFFDF6';
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(x - 23, y - 42, 46, 28, 4);
  g.fill();
  g.stroke();
  g.fillStyle = INK;
  g.font = '24px "Gochi Hand", cursive';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y - 27);
}

function puff(g: Ctx, x: number, y: number, u: number) {
  if (u > 1) return;
  g.globalAlpha = 1 - u;
  g.fillStyle = '#fff';
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU;
    g.beginPath();
    g.arc(x + Math.cos(a) * 34 * ease(u), y - 10 + Math.sin(a) * 16 * ease(u), 13 * (1 - u * 0.5), 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
}
