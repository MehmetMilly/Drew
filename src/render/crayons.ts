// The crayon box (design.md §13). A crayon is a colour (and sometimes a pattern) a creature
// fills with; it never changes what a body can do. Red stays the colour of danger and
// highlighter yellow the colour of goals, so neither is in the box.
import { makeCanvas, vnoise } from './materials';

type Ctx = CanvasRenderingContext2D;

export interface Crayon {
  id: string;
  name: string;
  /** the wash */
  fill: string;
  /** where the wash pools: edges, shadows, lids */
  deep: string;
  /** wax line, for parts taped on later */
  wax: string;
  /** drawn over the wash */
  pattern?: 'rainbow' | 'galaxy' | 'melon' | 'dots' | 'tiger' | 'plaid' | 'glow' | 'foil';
  pack: 'start' | 'walk' | 'sweets' | 'wild' | 'rare';
}

export const CRAYONS: Crayon[] = [
  { id: 'tangerine', name: 'Tangerine', fill: '#FFA365', deep: '#E8713A', wax: '#F07A35', pack: 'start' },
  { id: 'lilac', name: 'Lilac', fill: '#BBA3F5', deep: '#8264D6', wax: '#8A63E6', pack: 'start' },
  { id: 'mint', name: 'Mint', fill: '#86DCC1', deep: '#3BA98B', wax: '#23A583', pack: 'start' },
  { id: 'gum', name: 'Bubblegum', fill: '#FFA6C1', deep: '#E8688F', wax: '#EE5F92', pack: 'start' },
  { id: 'sky', name: 'Puddle', fill: '#8CC4F8', deep: '#4389D2', wax: '#2F82E0', pack: 'start' },
  { id: 'pear', name: 'Pear', fill: '#BFE07A', deep: '#7FAE35', wax: '#74AC1E', pack: 'start' },
  { id: 'cocoa', name: 'Cocoa', fill: '#C79573', deep: '#8D5B3E', wax: '#8F5A3A', pack: 'walk' },
  { id: 'cloud', name: 'Rain Cloud', fill: '#AEBBCB', deep: '#74869B', wax: '#667B94', pack: 'walk' },
  { id: 'grape', name: 'Grape', fill: '#9B78E0', deep: '#6340AE', wax: '#6B3FC4', pack: 'walk' },
  { id: 'lagoon', name: 'Lagoon', fill: '#4FC3C4', deep: '#1E8C93', wax: '#0F8C95', pack: 'walk' },
  { id: 'moss', name: 'Moss', fill: '#9DB766', deep: '#66803A', wax: '#64832F', pack: 'walk' },
  { id: 'milk', name: 'Milk', fill: '#FBF6EA', deep: '#CFC3AC', wax: '#A89B82', pack: 'walk' },
  { id: 'melon', name: 'Watermelon', fill: '#FF9A9E', deep: '#4FA85A', wax: '#3F9A4C', pattern: 'melon', pack: 'sweets' },
  { id: 'dots', name: 'Sprinkles', fill: '#FFC3DD', deep: '#E57BAE', wax: '#E0609E', pattern: 'dots', pack: 'sweets' },
  { id: 'plaid', name: 'Picnic', fill: '#A9D3FA', deep: '#4C86C6', wax: '#3D7CC4', pattern: 'plaid', pack: 'sweets' },
  { id: 'tiger', name: 'Tiger', fill: '#FFB259', deep: '#D9772B', wax: '#D06A1E', pattern: 'tiger', pack: 'wild' },
  { id: 'glow', name: 'Firefly', fill: '#C9F76F', deep: '#5FC94A', wax: '#4CC23A', pattern: 'glow', pack: 'wild' },
  { id: 'foil', name: 'Foil', fill: '#D5DCE6', deep: '#8C9AAD', wax: '#7D8DA3', pattern: 'foil', pack: 'wild' },
  { id: 'rainbow', name: 'Rainbow', fill: '#FFC1C1', deep: '#8E7BE0', wax: '#8A63E6', pattern: 'rainbow', pack: 'rare' },
  { id: 'galaxy', name: 'Galaxy', fill: '#4B4796', deep: '#2A2560', wax: '#3B3590', pattern: 'galaxy', pack: 'rare' },
];

export const crayonById = (id: string) => Math.max(0, CRAYONS.findIndex((c) => c.id === id));
export const crayon = (i: number): Crayon => CRAYONS[((i % CRAYONS.length) + CRAYONS.length) % CRAYONS.length];

export function hexRgb(h: string): [number, number, number] {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
export function mix(a: string, b: string, t: number): string {
  const p = hexRgb(a),
    q = hexRgb(b);
  return `rgb(${p.map((v, k) => Math.round(v + (q[k] - v) * t)).join(',')})`;
}

const SIZE = 320;
const washes = new Map<string, HTMLCanvasElement>();

/** A tile of dried watercolour in this crayon's colour: pools, pale patches, paper grain. */
export function washTile(c: Crayon): HTMLCanvasElement {
  const hit = washes.get(c.id);
  if (hit) return hit;
  const cv = makeCanvas(SIZE, SIZE);
  const g = cv.getContext('2d')!;
  const img = g.createImageData(SIZE, SIZE);
  const f = hexRgb(c.fill),
    d = hexRgb(c.deep);
  const seed = c.id.length * 13 + c.id.charCodeAt(0);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const n = 0.6 * vnoise(x / 80, y / 80, SIZE / 80, seed) + 0.4 * vnoise(x / 32, y / 32, SIZE / 32, seed + 1);
      const grain = vnoise(x / 2, y / 2, SIZE / 2, seed + 2) - 0.5;
      // hard-edged blooms where one wash dried over another
      const e = Math.abs(n - 0.52);
      const rim = e < 0.018 ? (1 - e / 0.018) * 0.16 : 0;
      const pool = Math.max(0, Math.min(1, (n - 0.35) * 1.1)) * 0.34 + rim + grain * 0.07;
      const light = Math.max(0, 0.42 - n) * 0.9;
      const k = (y * SIZE + x) * 4;
      for (let q = 0; q < 3; q++) {
        const v = f[q] + (d[q] - f[q]) * pool;
        img.data[k + q] = Math.max(0, Math.min(255, v + (255 - v) * light));
      }
      img.data[k + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  if (c.pattern) paintPattern(g, c, seed);
  washes.set(c.id, cv);
  return cv;
}

function paintPattern(g: Ctx, c: Crayon, seed: number) {
  const rnd = (k: number) => vnoise(k * 7.31, k * 3.17, 97, seed + 5);
  g.save();
  g.lineCap = 'round';
  if (c.pattern === 'rainbow') {
    const hues = ['#FF9AA2', '#FFC48A', '#F7E08A', '#A9E0A0', '#93CDF6', '#C1A6F2'];
    g.globalAlpha = 0.92;
    const band = SIZE / hues.length;
    for (let k = -hues.length; k < hues.length * 2; k++) {
      g.fillStyle = hues[((k % hues.length) + hues.length) % hues.length];
      g.beginPath();
      g.moveTo(k * band, 0);
      g.lineTo(k * band + band + 1, 0);
      g.lineTo(k * band + band + 1 + SIZE, SIZE);
      g.lineTo(k * band + SIZE, SIZE);
      g.fill();
    }
  } else if (c.pattern === 'galaxy') {
    for (let k = 0; k < 9; k++) {
      const x = rnd(k) * SIZE,
        y = rnd(k + 20) * SIZE,
        r = 40 + rnd(k + 40) * 60;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, k % 2 ? 'rgba(226,110,190,.55)' : 'rgba(96,150,240,.55)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, SIZE, SIZE);
    }
    g.fillStyle = '#fff';
    for (let k = 0; k < 90; k++) {
      g.globalAlpha = 0.4 + 0.6 * rnd(k + 300);
      g.beginPath();
      g.arc((rnd(k + 100) * 977) % SIZE, (rnd(k + 200) * 1409) % SIZE, 0.8 + rnd(k + 400) * 1.8, 0, 7);
      g.fill();
    }
  } else if (c.pattern === 'melon' || c.pattern === 'dots') {
    const cols = c.pattern === 'melon' ? ['#4A2A2E'] : ['#7DBDF2', '#8FD9B6', '#B494F2', '#FFFFFF', '#FF9A62'];
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 6; x++) {
        const k = y * 6 + x;
        const cx = (x + 0.5 + (y % 2) * 0.5) * (SIZE / 6),
          cy = (y + 0.5) * (SIZE / 6);
        g.save();
        g.translate(cx % SIZE, cy);
        g.rotate(rnd(k) * 6.3);
        g.fillStyle = cols[k % cols.length];
        g.beginPath();
        if (c.pattern === 'melon') g.ellipse(0, 0, 3.4, 6, 0, 0, 7);
        else g.roundRect(-9, -2.6, 18, 5.2, 2.6);
        g.fill();
        g.restore();
      }
  } else if (c.pattern === 'tiger') {
    g.strokeStyle = '#4A2C1B';
    for (let k = 0; k < 11; k++) {
      const y = (k + 0.5) * (SIZE / 11);
      for (const x0 of [0, SIZE / 2]) {
        const x = x0 + (k % 2) * 60;
        g.lineWidth = 7 + rnd(k) * 5;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 40, y + 16, x + 84, y - 4 + rnd(k + 9) * 12);
        g.stroke();
      }
    }
  } else if (c.pattern === 'plaid') {
    for (let k = 0; k < 8; k++) {
      g.fillStyle = k % 2 ? 'rgba(255,255,255,.55)' : 'rgba(60,120,195,.35)';
      g.fillRect((k * SIZE) / 8, 0, SIZE / 16, SIZE);
      g.fillRect(0, (k * SIZE) / 8, SIZE, SIZE / 16);
    }
  } else if (c.pattern === 'foil') {
    for (let k = 0; k < 26; k++) {
      g.fillStyle = k % 2 ? 'rgba(255,255,255,.5)' : 'rgba(120,136,160,.35)';
      const x = (rnd(k) * 977) % SIZE,
        y = (rnd(k + 50) * 1409) % SIZE;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 60 * rnd(k + 2), y + 20);
      g.lineTo(x + 20, y + 70 * rnd(k + 3));
      g.fill();
    }
  } else if (c.pattern === 'glow') {
    for (let k = 0; k < 30; k++) {
      const x = (rnd(k) * 977) % SIZE,
        y = (rnd(k + 50) * 1409) % SIZE;
      const gr = g.createRadialGradient(x, y, 0, x, y, 16);
      gr.addColorStop(0, 'rgba(255,255,235,.9)');
      gr.addColorStop(1, 'rgba(255,255,235,0)');
      g.fillStyle = gr;
      g.fillRect(x - 16, y - 16, 32, 32);
    }
  }
  g.restore();
}

const pats = new WeakMap<Ctx, Map<string, CanvasPattern>>();
export function washPattern(g: Ctx, c: Crayon): CanvasPattern {
  let m = pats.get(g);
  if (!m) pats.set(g, (m = new Map()));
  let p = m.get(c.id);
  if (!p) m.set(c.id, (p = g.createPattern(washTile(c), 'repeat')!));
  return p;
}
