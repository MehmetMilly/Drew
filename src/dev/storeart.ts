// The pictures outside the game (icon, store banner), painted by the game's own painters so they
// can't drift from it. Used by tools/store.mts.
import { portrait } from '../walk/portrait';
import { GuyPainter } from '../walk/guy';
import { eraserAt } from '../walk/actors';
import { World } from '../sim/world';
import { setMood, spawnGuy } from '../sim/littleguy';
import { crayonById } from '../render/crayons';
import type { Pt } from '../walk/codec';
import type { Mood } from '../render/face';

type Ctx = CanvasRenderingContext2D;

/** A hand-drawn line through these points. */
function line(p: number[][], closed = false): Pt[] {
  const o: Pt[] = [];
  const n = p.length;
  const at = (i: number) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 7; k++) {
      const t = k / 7;
      const f = (q: number) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      o.push({ x: f(0), y: f(1) });
    }
  }
  const e = closed ? p[0] : p[n - 1];
  o.push({ x: e[0], y: e[1] });
  return o;
}

export const CAST: Record<string, { strokes: Pt[][]; color: number }> = {
  // round, two soft ears, two stubby legs
  milo: {
    color: crayonById('tangerine'),
    strokes: [
      line([[-74, -30], [-86, -78], [-82, -128], [-84, -172], [-52, -150], [0, -160], [50, -152], [82, -176], [82, -128], [88, -76], [74, -30], [36, -14], [-34, -14]], true),
      line([[-36, -16], [-38, 0], [-52, 2]]),
      line([[36, -16], [38, 0], [54, 2]]),
    ],
  },
  gum: {
    color: crayonById('gum'),
    strokes: [
      line([[-84, -20], [-94, -80], [-70, -140], [-10, -164], [56, -148], [92, -92], [86, -22], [58, -2], [30, -22], [0, 0], [-28, -22], [-58, 0]], true),
      line([[-14, -162], [-22, -196], [-40, -206]]),
      line([[18, -162], [28, -198], [46, -204]]),
    ],
  },
  dino: {
    color: crayonById('mint'),
    strokes: [line([[-120, -30], [-70, -60], [-52, -100], [-20, -160], [30, -186], [78, -170], [92, -130], [66, -108], [44, -96], [54, -50], [52, 0], [26, 0], [18, -26], [-20, -24], [-26, 0], [-52, 0], [-60, -30]], true)],
  },
  sky: {
    color: crayonById('lilac'),
    strokes: [
      line([[-80, -70], [-60, -130], [0, -156], [62, -130], [82, -70], [60, -26], [0, -10], [-60, -26]], true),
      line([[-46, -20], [-60, 0], [-80, 4]]),
      line([[-16, -12], [-20, 4], [-34, 8]]),
      line([[16, -12], [20, 4], [34, 8]]),
      line([[46, -20], [60, 0], [80, 4]]),
    ],
  },
};

let w: World | null = null;
/** Little Guy, his feet at x, y, `size` px tall-ish. */
export function littleGuy(g: Ctx, x: number, y: number, k: number, mood: 'happy' | 'flail' | 'idle' | 'cower', look: [number, number], t = 3) {
  w ??= new World({ floor: false });
  const guy = spawnGuy(w, 400, 600);
  setMood(w, guy, mood);
  guy.facing = 1;
  guy.lookX = 400 + look[0];
  guy.lookY = 560 + look[1];
  const p = new GuyPainter();
  const dry = document.createElement('canvas').getContext('2d')!;
  for (let i = 0; i < 40; i++) p.draw(dry, w, guy, { alpha: 1, t: t + i / 60, dt: 1 / 60, frame: 1, wind: -420 });
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.translate(-400, -600);
  p.draw(g, w, guy, { alpha: 1, t: t + 0.7, dt: 0, frame: 1, wind: -420 });
  g.restore();
}

/** The sky as it is at Home: paper, a crayon sun, two hills. */
export function backdrop(g: Ctx, W: number, H: number, ground: number, sun: [number, number, number]) {
  const s = g.createLinearGradient(0, 0, 0, H);
  s.addColorStop(0, '#8FD0F2');
  s.addColorStop(0.75, '#D6EFD9');
  g.fillStyle = s;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#FFE08A';
  g.beginPath();
  for (let k = 0; k < 40; k++) {
    const a = (k / 40) * Math.PI * 2,
      r = sun[2] * (1 + 0.012 * Math.sin(k * 7.3));
    g.lineTo(sun[0] + Math.cos(a) * r, sun[1] + Math.sin(a) * r);
  }
  g.fill();
  const hill = (c: string, y: number, amp: number, ph: number) => {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W * 1.05; x += W / 60) g.lineTo(x, y + amp * Math.sin((x / W) * 4 + ph) + amp * 0.3 * Math.sin((x / W) * 11 + ph));
    g.lineTo(W, H);
    g.fill();
  };
  hill('#A9DDBB', ground - H * 0.2, H * 0.05, 1);
  hill('#7FC79C', ground - H * 0.08, H * 0.04, 3.4);
  g.fillStyle = '#17171B';
  g.beginPath();
  g.moveTo(0, H);
  for (let x = 0; x <= W * 1.05; x += W / 90) g.lineTo(x, ground + H * 0.006 * Math.sin((x / W) * 23));
  g.lineTo(W, H);
  g.fill();
}

export function doodle(g: Ctx, who: string, x: number, y: number, size: number, mood: Mood, turn = 0) {
  const c = CAST[who];
  const pic = portrait(`art-${who}`, c, size, mood, 2, 20);
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.drawImage(pic, -size / 2, -size, size, size);
  g.restore();
}

/** `part`: the whole icon, or the two layers Android moves about on its own. */
export function icon(size: number, part: 'all' | 'back' | 'front' = 'all'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.scale(size / 512, size / 512);
  if (part !== 'front') backdrop(g, 512, 512, part === 'back' ? 392 : 458, part === 'back' ? [352, 176, 56] : [430, 84, 78]);
  if (part !== 'back') {
    // Android shows only the middle two thirds of a layer, cut to a circle or a square
    if (part === 'front') g.translate(256, 264), g.scale(0.6, 0.6), g.translate(-256, -262);
    doodle(g, 'milo', 250, 506, 418, 'happy', -0.04);
    littleGuy(g, 250, 152, 1.95, 'happy', [0, 0]);
  }
  return c;
}

/** The wide picture at the top of the store page (1024 x 500), and of a shared link. */
export function banner(W: number, H: number, words: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const k = H / 500;
  const floor = H * 0.85;
  backdrop(g, W, H, floor, [W * 0.9, H * 0.2, 62 * k]);
  // the paper it has already rubbed away
  g.fillStyle = '#F7F1E4';
  g.beginPath();
  g.moveTo(0, 0);
  for (let y = 0; y <= H * 1.1; y += H / 14) g.lineTo(W * 0.085 + 9 * k * Math.sin(y * 0.09) + 6 * k * Math.sin(y * 0.031), y);
  g.lineTo(0, H);
  g.fill();
  eraserAt(g, W * 0.1, floor - 142 * k, 0.16, 0.92 * k, 1, { x: W, y: H * 0.5 });
  const row: [string, number, number, Mood, number][] = [
    ['sky', 0.33, 170, 'scared', 0.05],
    ['gum', 0.52, 196, 'worried', -0.05],
    ['dino', 0.695, 216, 'determined', 0.03],
    ['milo', 0.885, 236, 'joy', -0.05],
  ];
  for (const [who, x, size, mood, turn] of row) doodle(g, who, W * x, floor + 7 * k, size * k, mood, turn);
  littleGuy(g, W * 0.888, floor - 197 * k, 1.45 * k, 'happy', [0, 0]);
  g.fillStyle = '#17171B';
  g.strokeStyle = '#FFFFFF';
  g.lineJoin = 'round';
  g.textAlign = 'center';
  const text = (s: string, x: number, y: number, size: number, font: string, edge: number) => {
    g.font = `${size}px ${font}`;
    g.lineWidth = edge;
    g.strokeText(s, x, y);
    g.fillText(s, x, y);
  };
  text('Drew', W * 0.52, H * 0.31, 150 * k, '"Gochi Hand"', 16 * k);
  text(words, W * 0.52, H * 0.4, 33 * k, '"Patrick Hand"', 9 * k);
  return c;
}
