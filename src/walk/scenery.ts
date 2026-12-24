// The places the Long Walk goes through (look-and-feel.md §9): each is a page of watercolour,
// with its own sky, hills, weather and things growing on the edge. Hills and clouds are painted
// once into tiles and slid past at different speeds; only the ink in front is drawn live.
import { WALK } from '../tuning';
import { hashNoise } from '../sim/rng';
import { makeCanvas, vnoise } from '../render/materials';
import { hexRgb, mix } from '../render/crayons';

type Ctx = CanvasRenderingContext2D;

export interface Place {
  id: string;
  name: string;
  sky: [string, string, string];
  hills: [string, string, string];
  ground: string;
  /** light along the top of the ground, where the sky is dark */
  rim: string | null;
  turf: string;
  blooms: string[];
  chalk: string;
  sun: { color: string; x: number; y: number; r: number; moon?: boolean } | null;
  cloud: string | null;
  stars?: boolean;
  weather?: 'snow' | 'embers' | 'petals' | 'motes';
  grows: 'trees' | 'palms' | 'pines' | 'woods' | 'peaks' | 'rocks' | 'planets';
  night: boolean;
}

export const PLACES: Place[] = [
  { id: 'meadow', name: 'The Meadow', sky: ['#B4DDEE', '#D9EEE6', '#FAF3DC'], hills: ['#CDE5C9', '#A5D1A6', '#7FBB8B'], ground: '#1B1B1F', rim: null, turf: '#1B1B1F', blooms: ['#FF8FB1', '#FFFFFF', '#B79CF5'], chalk: '#F4F1E8', sun: { color: '#FFDF9A', x: 0.8, y: 0.16, r: 62 }, cloud: '#FFFFFF', weather: 'petals', grows: 'trees', night: false },
  { id: 'seaside', name: 'The Seaside', sky: ['#FFC7B0', '#FFE0C6', '#FFF4DF'], hills: ['#A9DBE3', '#7CC4D4', '#EFD3A0'], ground: '#1B1B1F', rim: null, turf: '#1B1B1F', blooms: ['#FF9E80', '#FFFFFF', '#7CC4D4'], chalk: '#F4F1E8', sun: { color: '#FF9F87', x: 0.24, y: 0.3, r: 74 }, cloud: '#FFF6EC', grows: 'palms', night: false },
  { id: 'woods', name: 'The Woods', sky: ['#A999DF', '#DDB3DA', '#FFDCC6'], hills: ['#C5A9DA', '#9A80C4', '#6E5AA2'], ground: '#191722', rim: null, turf: '#191722', blooms: ['#FFB3C7', '#FFE2B8', '#C9B2FF'], chalk: '#E9DFF7', sun: null, cloud: '#F9E3EE', weather: 'motes', grows: 'woods', night: false },
  { id: 'night', name: 'The Long Night', sky: ['#1B2050', '#363878', '#6D5C9F'], hills: ['#40427F', '#303268', '#232450'], ground: '#0E0E1A', rim: 'rgba(190,196,255,.55)', turf: '#0E0E1A', blooms: ['#9FB4FF', '#F6EBC9', '#E2A6E0'], chalk: '#AEB4EA', sun: { color: '#F6EBC9', x: 0.76, y: 0.17, r: 46, moon: true }, cloud: null, stars: true, weather: 'motes', grows: 'trees', night: true },
  { id: 'snow', name: 'The Cold Bit', sky: ['#BFD6EE', '#DCE9F5', '#F7FAFC'], hills: ['#DBE7F2', '#BDD3E8', '#98B8D6'], ground: '#1C2029', rim: null, turf: '#FFFFFF', blooms: ['#FF9FA5'], chalk: '#CFE0F2', sun: { color: '#FFF4DA', x: 0.5, y: 0.13, r: 44 }, cloud: '#FFFFFF', weather: 'snow', grows: 'pines', night: false },
  { id: 'volcano', name: 'The Hot Bit', sky: ['#5A2A40', '#B65550', '#F7AE74'], hills: ['#B25A50', '#833B45', '#572838'], ground: '#170E13', rim: 'rgba(255,176,120,.6)', turf: '#170E13', blooms: ['#FFB27A', '#FFD9A0'], chalk: '#E9A98B', sun: null, cloud: '#C9695C', weather: 'embers', grows: 'peaks', night: true },
  { id: 'space', name: 'Too Far Up', sky: ['#0E0B28', '#281D55', '#553383'], hills: ['#3E2F73', '#2D235B', '#1E1842'], ground: '#0A0816', rim: 'rgba(206,180,255,.55)', turf: '#0A0816', blooms: ['#9CF0DC', '#FFB3E0'], chalk: '#B9A6EE', sun: null, cloud: null, stars: true, weather: 'motes', grows: 'planets', night: true },
];

/** px of each place, and how long one fades into the next */
const PLACE_LEN = 100 * WALK.metre;
const FADE = 14 * WALK.metre;

/** which place a walk starts in: every day and every retry looks different */
let shift = 0;
export function startPlace(n: number) {
  shift = ((n % PLACES.length) + PLACES.length) % PLACES.length;
}

/** Home stays where it is; only the hour changes (look-and-feel.md §9). */
const HOURS: Record<Hour, Place> = {
  day: { ...PLACES[0], id: 'home-day', name: 'Home', weather: 'petals' },
  dusk: { ...PLACES[0], id: 'home-dusk', name: 'Home', sky: ['#F2A6A0', '#FFCFA8', '#FFEBC9'], hills: ['#E3BFC0', '#B79CB6', '#7F86A6'], sun: { color: '#FF9468', x: 0.2, y: 0.36, r: 66 }, cloud: '#FFE3D3', weather: 'motes' },
  night: { ...PLACES[3], id: 'home-night', name: 'Home', sky: ['#1E2658', '#3D4487', '#7C6FAE'], hills: ['#4A4F8E', '#363C74', '#272B58'] },
};
export type Hour = 'day' | 'dusk' | 'night';
export const hourNow = (h = new Date().getHours()): Hour => (h >= 21 || h < 6 ? 'night' : h >= 17 || h < 8 ? 'dusk' : 'day');

let home: Place | null = null;
export function atHome(h: Hour | null) {
  home = h && HOURS[h];
}

export function placeAt(x: number): { a: Place; b: Place; t: number; index: number } {
  if (home) return { a: home, b: home, t: 0, index: 0 };
  const u = Math.max(0, x) / PLACE_LEN;
  const i = Math.floor(u);
  const left = (i + 1) * PLACE_LEN - x;
  const a = PLACES[(i + shift) % PLACES.length],
    b = PLACES[(i + 1 + shift) % PLACES.length];
  return { a, b, t: left < FADE ? 1 - left / FADE : 0, index: i };
}

// ------------------------------------------------------------------- painted tiles

const TILE_W = 1600;
const TILE_H = 640;
/** tiles are painted at this resolution: they are soft anyway */
const TILE_K = 0.7;

const tiles = new Map<string, HTMLCanvasElement>();

function ridge(x: number, layer: number, seed: number, grows: Place['grows']): number {
  const p = TILE_W;
  const n = (wl: number, s: number) => vnoise(x / wl, s * 3.1, Math.round(p / wl), seed + s);
  if (grows === 'peaks' && layer < 2) {
    const u = ((x / 400) % 1) + 0;
    const v = 1 - Math.abs(u - 0.5) * 2;
    return 60 + (layer ? 130 : 190) * Math.pow(v, 1.5) + 40 * n(100, 2);
  }
  const amp = [150, 120, 80][layer];
  return 60 + amp * n(320, 1) + amp * 0.45 * n(160, 2) + 10 * n(40, 3);
}

/** A watercolour hill: three washes that never quite line up, pigment dark along the top edge,
 *  fading to nothing at the foot so each layer sits in mist. */
function hillTile(p: Place, layer: number): HTMLCanvasElement {
  const key = p.id + layer;
  const hit = tiles.get(key);
  if (hit) return tiles.delete(key), tiles.set(key, hit), hit;
  // two places on screen at most, and the one just left: older ones give their memory back
  while (tiles.size >= 9) tiles.delete(tiles.keys().next().value!);
  const c = makeCanvas(TILE_W * TILE_K, TILE_H * TILE_K);
  const g = c.getContext('2d')!;
  g.scale(TILE_K, TILE_K);
  const col = p.hills[layer];
  const seed = 40 + layer * 11 + p.id.length * 7 + p.id.charCodeAt(0);
  const top = (x: number, pass: number) => TILE_H - 170 - ridge(((x % TILE_W) + TILE_W) % TILE_W, layer, seed, p.grows) - (pass - 1) * 9 + 8 * Math.sin((x / TILE_W) * Math.PI * 2 * (3 + pass) + pass * 2);
  grow(g, p, layer, seed, (x) => top(x, 1));
  const [r, gr, b] = hexRgb(col);
  for (let pass = 0; pass < 3; pass++) {
    const grad = g.createLinearGradient(0, 120, 0, TILE_H);
    grad.addColorStop(0, `rgba(${r},${gr},${b},.62)`);
    grad.addColorStop(0.7, `rgba(${r},${gr},${b},.42)`);
    grad.addColorStop(1, `rgba(${r},${gr},${b},.3)`);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(-10, TILE_H);
    for (let x = -10; x <= TILE_W + 10; x += 8) g.lineTo(x, top(x, pass) + 3 * hashNoise(Math.round((((x % TILE_W) + TILE_W) % TILE_W) / 8), pass, seed));
    g.lineTo(TILE_W + 10, TILE_H);
    g.closePath();
    g.fill();
    // where a wash dried: a darker line just inside its edge
    g.strokeStyle = mix(col, '#2A2440', 0.35);
    g.globalAlpha = 0.16;
    g.lineWidth = 2.4;
    g.stroke();
    g.globalAlpha = 1;
  }
  // blooms: pale rounds where water sat
  g.globalCompositeOperation = 'source-atop';
  for (let k = 0; k < 16; k++) {
    const x = (0.5 + 0.5 * hashNoise(k, 7, seed)) * TILE_W,
      y = TILE_H - 40 - (0.5 + 0.5 * hashNoise(k, 8, seed)) * 260,
      R = 30 + 70 * (0.5 + 0.5 * hashNoise(k, 9, seed));
    const gr2 = g.createRadialGradient(x, y, R * 0.2, x, y, R);
    gr2.addColorStop(0, 'rgba(255,255,255,.14)');
    gr2.addColorStop(0.86, 'rgba(255,255,255,.06)');
    gr2.addColorStop(0.9, `rgba(${r * 0.6},${gr * 0.6},${b * 0.6},.12)`);
    gr2.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr2;
    // over the tile's edge and in again on the other side, or the join shows as a straight line
    for (const d of [-TILE_W, 0, TILE_W]) {
      g.save();
      g.translate(d, 0);
      g.fillRect(x - R, y - R, 2 * R, 2 * R);
      g.restore();
    }
  }
  g.globalCompositeOperation = 'source-over';
  tiles.set(key, c);
  return c;
}

/** Trees, palms, pines, peaks: soft shapes standing behind the ridge line. */
function grow(g: Ctx, p: Place, layer: number, seed: number, top: (x: number) => number) {
  if (p.grows === 'planets' || p.grows === 'peaks') return;
  const n = [9, 8, 7][layer];
  const col = p.hills[Math.min(2, layer + (p.grows === 'pines' ? 1 : 0))];
  const deep = mix(col, p.night ? '#0E0E22' : '#33305A', p.night ? 0.25 : 0.3);
  for (let k = 0; k < n; k++) {
    const x = 60 + ((k + 0.35 * hashNoise(k, 1, seed)) / n) * (TILE_W - 120);
    const s = (p.grows === 'woods' ? 0.74 : 1) * (0.55 + 0.35 * layer) * (0.8 + 0.4 * (0.5 + 0.5 * hashNoise(k, 2, seed)));
    const y = top(x) + 14;
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    g.strokeStyle = deep;
    g.fillStyle = deep;
    g.lineCap = 'round';
    const blob = (cx: number, cy: number, r: number, q: number) => {
      // two washes, soft-edged, the second a little smaller
      for (const [m, al] of [[1, 0.75], [0.8, 0.6]] as const) {
        const keep = g.globalAlpha;
        g.globalAlpha = keep * al;
        softBlob(g, cx, cy, r * m, seed + k * 7 + q);
        g.globalAlpha = keep;
      }
    };
    if (p.grows === 'trees') {
      g.globalAlpha = 0.6;
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(4, -40, -2, -74);
      g.stroke();
      g.globalAlpha = 0.42;
      blob(0, -92, 38, 1);
      blob(-20, -78, 26, 2);
      blob(22, -80, 28, 3);
    } else if (p.grows === 'woods') {
      g.globalAlpha = 0.5;
      g.lineWidth = 12;
      g.beginPath();
      g.moveTo(0, 20);
      g.lineTo(3, -260);
      g.stroke();
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(1, -110);
      g.quadraticCurveTo(26, -140, 40, -180);
      g.moveTo(2, -150);
      g.quadraticCurveTo(-24, -176, -34, -214);
      g.stroke();
      g.globalAlpha = 0.3;
      blob(0, -262, 46, 1);
      blob(42, -186, 26, 2);
      blob(-38, -220, 28, 3);
    } else if (p.grows === 'palms') {
      if (layer === 2 && k % 2) {
        g.globalAlpha = 0.6;
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(26, -60, 14, -120);
        g.stroke();
        for (let q = 0; q < 6; q++) {
          const a = -Math.PI * (0.05 + 0.18 * q);
          g.lineWidth = 7;
          g.beginPath();
          g.moveTo(14, -120);
          g.quadraticCurveTo(14 + Math.cos(a) * 34, -120 + Math.sin(a) * 34 - 6, 14 + Math.cos(a) * 58, -120 + Math.sin(a) * 34 + 16);
          g.stroke();
        }
      } else if (layer === 1 && k % 3 === 0) {
        // a little sail out at sea
        g.globalAlpha = 0.7;
        g.fillStyle = '#FFFDF6';
        g.beginPath();
        g.moveTo(0, -20);
        g.lineTo(0, -64);
        g.lineTo(30, -24);
        g.fill();
      }
    } else if (p.grows === 'pines') {
      g.globalAlpha = 0.55;
      for (let q = 0; q < 4; q++) {
        const w = 34 - q * 7,
          yy = -14 - q * 22;
        g.beginPath();
        g.moveTo(-w, yy);
        g.lineTo(0, yy - 36);
        g.lineTo(w, yy);
        g.quadraticCurveTo(0, yy + 8, -w, yy);
        g.fill();
      }
      g.fillStyle = '#FFFFFF';
      g.globalAlpha = 0.7;
      g.beginPath();
      g.moveTo(-9, -98);
      g.lineTo(0, -116);
      g.lineTo(10, -98);
      g.quadraticCurveTo(0, -94, -9, -98);
      g.fill();
    }
    g.restore();
  }
}

/** A round of wet paint: a smooth closed curve through a few uneven points. */
function softBlob(g: Ctx, cx: number, cy: number, r: number, seed: number, squash = 1) {
  const n = 9;
  const pt = (i: number): [number, number] => {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (1 + 0.13 * hashNoise(((i % n) + n) % n, 3, seed));
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * squash];
  };
  g.beginPath();
  let [px, py] = pt(0);
  const [lx, ly] = pt(-1);
  g.moveTo((px + lx) / 2, (py + ly) / 2);
  for (let i = 1; i <= n; i++) {
    const [x, y] = pt(i);
    g.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
    px = x;
    py = y;
  }
  g.fill();
}

let puffs: HTMLCanvasElement[] | null = null;
const PUFF = 300;
/** Four watercolour clouds in white; tinted by alpha only. */
function clouds(): HTMLCanvasElement[] {
  if (puffs) return puffs;
  puffs = [0, 1, 2, 3].map((q) => {
    const c = makeCanvas(PUFF, PUFF * 0.7);
    const g = c.getContext('2d')!;
    const n = 4 + q;
    for (let pass = 0; pass < 4; pass++)
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) / n;
        const r = (34 + 26 * Math.sin(u * Math.PI)) * (1 + 0.14 * hashNoise(k, pass, q + 3));
        const cx = 45 + u * (PUFF - 90) + 8 * hashNoise(k, pass + 9, q),
          cy = 120 - 34 * Math.sin(u * Math.PI) + 8 * hashNoise(k, pass + 5, q);
        g.fillStyle = 'rgba(255,255,255,.3)';
        softBlob(g, cx, cy, r, k + pass * 7 + q * 31, 0.86);
      }
    return c;
  });
  return puffs;
}

let grain: HTMLCanvasElement | null = null;
/** Paper tooth over everything behind the ink. */
function grainTile(): HTMLCanvasElement {
  if (grain) return grain;
  const S = 256;
  const c = (grain = makeCanvas(S, S));
  const g = c.getContext('2d')!;
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const v = 0.6 * vnoise(x / 2, y / 2, S / 2, 5) + 0.4 * vnoise(x / 6, y / 6, Math.round(S / 6), 6) - 0.5;
      const k = (y * S + x) * 4;
      const d = v < 0;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = d ? 60 : 255;
      img.data[k + 3] = Math.min(255, Math.abs(v) * (d ? 36 : 70));
    }
  g.putImageData(img, 0, 0);
  return c;
}

/** One place's sky with its paper, painted when needed onto the static backdrop. */
export function paintSky(g: Ctx, w: number, h: number, dpr: number, a: Place, b: Place, t: number) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  const grad = g.createLinearGradient(0, 0, 0, h * 0.8);
  a.sky.forEach((c, k) => grad.addColorStop(k / 2, t > 0 ? mix(c, b.sky[k], t) : c));
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  for (const [p, alpha] of [[a, 1 - t], [b, t]] as const) {
    if (alpha <= 0.01) continue;
    if (p.stars) {
      for (let k = 0; k < 90; k++) {
        const x = (0.5 + 0.5 * hashNoise(k, 1, 77)) * w,
          y = Math.pow(0.5 + 0.5 * hashNoise(k, 2, 77), 1.3) * h * 0.66,
          r = (0.6 + 1.1 * Math.pow(0.5 + 0.5 * hashNoise(k, 3, 77), 3)) * dpr;
        g.globalAlpha = alpha * (0.35 + 0.6 * (0.5 + 0.5 * hashNoise(k, 4, 77)));
        g.fillStyle = k % 7 ? '#FFFDF2' : '#FFD9F0';
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fill();
      }
    }
    if (p.grows === 'planets') {
      for (const [px, py, r, c] of [[0.75, 0.2, 54, '#F29BC4'], [0.2, 0.34, 26, '#8EE3D3']] as const) {
        const R = r * dpr,
          x = px * w,
          y = py * h;
        for (let k = 0; k < 4; k++) blotch(g, x, y, R * (1 - 0.03 * k), c, 0.3 * alpha, k);
        g.globalAlpha = 0.55 * alpha;
        g.strokeStyle = '#FFF3D6';
        g.lineWidth = 4 * dpr;
        g.beginPath();
        if (r > 40) g.ellipse(x, y, R * 1.7, R * 0.36, -0.3, 0.35, Math.PI - 0.1);
        g.stroke();
      }
    }
    if (p.sun) {
      // one sun at a time: the old one goes down behind the hills before the next comes up
      const down = p === a ? Math.min(1, t * 2) : Math.min(1, (1 - t) * 2);
      if (down >= 1) continue;
      const x = p.sun.x * w,
        y = p.sun.y * h + down * down * (0.72 - p.sun.y) * h,
        R = p.sun.r * dpr;
      const glow = g.createRadialGradient(x, y, R * 0.6, x, y, R * 3.4);
      glow.addColorStop(0, p.sun.color);
      glow.addColorStop(1, p.sun.color + '00');
      g.globalAlpha = 0.42 * (1 - down);
      g.fillStyle = glow;
      g.fillRect(x - R * 4, y - R * 4, R * 8, R * 8);
      for (let k = 0; k < 5; k++) blotch(g, x, y, R * (1.04 - 0.035 * k), p.sun.color, 0.4, k);
      if (p.sun.moon) {
        g.globalAlpha = 0.2;
        g.fillStyle = '#8D84B8';
        for (const [dx, dy, r] of [[-0.3, -0.2, 0.2], [0.25, 0.1, 0.28], [-0.1, 0.45, 0.14]]) g.beginPath(), g.arc(x + dx * R, y + dy * R, r * R, 0, 7), g.fill();
      }
    }
  }
  g.globalAlpha = 1;
  const pat = g.createPattern(grainTile(), 'repeat')!;
  pat.setTransform(new DOMMatrix().scaleSelf(dpr * 0.8, dpr * 0.8));
  g.fillStyle = pat;
  g.fillRect(0, 0, w, h);
}

function blotch(g: Ctx, x: number, y: number, r: number, color: string, alpha: number, k: number) {
  g.globalAlpha = alpha;
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i <= 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const rr = r * (1 + 0.055 * hashNoise(i % 30, k, 9));
    i ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.fill();
}

export interface View {
  /** world x,y at the canvas's top left, px of canvas per world px, canvas size in world px */
  x: number;
  y: number;
  k: number;
  w: number;
  h: number;
}

/** Clouds and hills, in world units with the view's origin at 0,0. `base` is the screen height
 *  (world px from the top of the view) the ground runs at. */
export function drawFar(g: Ctx, v: View, base: number, t: number, place: { a: Place; b: Place; t: number }) {
  for (const [p, alpha] of [[place.a, 1 - place.t], [place.b, place.t]] as const) {
    if (alpha <= 0.01) continue;
    if (p.cloud) {
      const cs = clouds();
      for (let k = 0; k < 6; k++) {
        const s = 0.55 + 0.5 * (0.5 + 0.5 * hashNoise(k, 1, 5));
        const span = v.w + PUFF * 2;
        const x = ((((k * 331 + hashNoise(k, 2, 5) * 80 - v.x * (0.05 + 0.05 * s) + t * 5 * s) % span) + span) % span) - PUFF;
        const y = base - 560 + (k % 3) * 118 + hashNoise(k, 3, 5) * 30;
        g.globalAlpha = alpha * (p.night ? 0.35 : 0.78);
        g.drawImage(cs[k % 4], x, y, PUFF * s, PUFF * 0.7 * s);
      }
    }
    for (let layer = 0; layer < 3; layer++) {
      const tile = hillTile(p, layer);
      const par = [0.12, 0.26, 0.45][layer];
      const s = 1;
      const w = TILE_W * s;
      let x = -((((v.x * par) % w) + w) % w);
      const y = base - TILE_H + [30, 78, 130][layer] - (v.y - (v.y + 0)) * 0;
      g.globalAlpha = alpha;
      for (; x < v.w; x += w) if (x + w > 0) g.drawImage(tile, x, y, w + 0.5, TILE_H);
    }
  }
  g.globalAlpha = 1;
  // what shows down a hole: the page falling away into shade
  const near = place.t > 0 ? mix(place.a.hills[2], place.b.hills[2], place.t) : mix(place.a.hills[2], place.a.hills[2], 0);
  const deep = mix(place.a.ground, place.a.hills[2], 0.45);
  const y0 = base + 128;
  const grad = g.createLinearGradient(0, base + 20, 0, v.h);
  grad.addColorStop(0, near.replace('rgb', 'rgba').replace(')', ',0)'));
  grad.addColorStop(0.35, near);
  grad.addColorStop(1, deep);
  g.fillStyle = grad;
  g.fillRect(0, base + 20, v.w, v.h - base);
  void y0;
}

/** Snow, embers, petals, motes: a few dozen specks in screen space, blown past by the walk. */
export function drawWeather(g: Ctx, v: View, t: number, place: { a: Place; b: Place; t: number }) {
  for (const [p, alpha] of [[place.a, 1 - place.t], [place.b, place.t]] as const) {
    if (alpha <= 0.01 || !p.weather) continue;
    const n = p.weather === 'snow' ? 60 : p.weather === 'embers' ? 34 : p.weather === 'petals' ? 9 : 18;
    for (let k = 0; k < n; k++) {
      const z = 0.5 + 0.5 * hashNoise(k, 1, 31);
      const W = v.w + 60,
        H = v.h + 60;
      const fall = p.weather === 'snow' ? 40 + 60 * z : p.weather === 'embers' ? -(30 + 70 * z) : p.weather === 'petals' ? 22 + 20 * z : -6 - 8 * z;
      const x = ((((hashNoise(k, 2, 31) * 5000 - v.x * (0.5 + 0.6 * z) + Math.sin(t * (0.6 + z) + k) * 26) % W) + W) % W) - 30;
      const y = ((((hashNoise(k, 3, 31) * 5000 + t * fall - v.y * 0.5) % H) + H) % H) - 30;
      if (p.weather === 'snow') {
        g.globalAlpha = alpha * (0.55 + 0.45 * z);
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(x, y, 1.6 + 2.6 * z, 0, 7);
        g.fill();
      } else if (p.weather === 'embers') {
        g.globalAlpha = alpha * (0.4 + 0.6 * Math.abs(Math.sin(t * 3 + k)));
        g.fillStyle = k % 3 ? '#FFC27A' : '#FF8A5C';
        g.beginPath();
        g.arc(x, y, 1.2 + 2 * z, 0, 7);
        g.fill();
      } else if (p.weather === 'petals') {
        g.globalAlpha = alpha * 0.85;
        g.fillStyle = p.blooms[k % p.blooms.length];
        g.save();
        g.translate(x, y);
        g.rotate(t * (0.8 + z) + k);
        g.beginPath();
        g.ellipse(0, 0, 5 + 3 * z, 2.6 + 1.5 * z, 0, 0, 7);
        g.fill();
        g.restore();
      } else {
        g.globalAlpha = alpha * (0.25 + 0.6 * Math.abs(Math.sin(t * (0.8 + z) + k * 2)));
        g.fillStyle = p.night ? '#FFF6C9' : '#FFFFFF';
        g.beginPath();
        g.arc(x, y, 1.6 + 1.8 * z, 0, 7);
        g.fill();
      }
    }
  }
  g.globalAlpha = 1;
}
