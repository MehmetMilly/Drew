// The ground of the walk and everything standing on it: grass and flowers on the edge, little
// chalk things buried in the dark, sharpened pencils, signs, bottles of ink, flags where
// earlier walks ended.
import { HAZ, WALK } from '../tuning';
import { LAND_STEP, type Span } from '../sim/land';
import type { Hurdle, Pickup, Sign, WalkRun } from '../sim/walk';
import type { World } from '../sim/world';
import { hashNoise } from '../sim/rng';
import { boil1 } from '../render/boil';
import { CRAYONS } from '../render/crayons';
import { drawHouse } from './cottage';
import { PLACES, placeAt, type Place, type View } from './scenery';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const h01 = (a: number, b: number, c = 0) => 0.5 + 0.5 * hashNoise(a, b, c);

/** The dark of the ground: a rough edge that keeps still as it goes by. */
export function drawGround(g: Ctx, w: World, v: View, t: number, frame: number) {
  const L = w.land!;
  const x0 = v.x - 40,
    x1 = v.x + v.w + 40,
    bottom = v.y + v.h + 60;
  for (let q = 0; q < L.spans.length; q++) {
    const s = L.spans[q];
    if (s.x1 < x0 || s.x0 > x1) continue;
    // does the next stretch carry straight on? then there is no side to draw
    const prev = L.spans[q - 1],
      next = L.spans[q + 1];
    const joinL = !!prev && prev.x1 === s.x0,
      joinR = !!next && next.x0 === s.x1;
    const place = placeAt(Math.max(s.x0, x0));
    g.fillStyle = place.a.ground;
    const path = edgePath(s, x0, x1, bottom, joinL ? prev.ys[prev.ys.length - 1] : Infinity, joinR ? next.ys[0] : Infinity);
    g.fill(path);
    if (place.a.rim) {
      g.strokeStyle = place.a.rim;
      g.lineWidth = 2;
      g.stroke(topPath(s, x0, x1));
    }
    if (place.a.id === 'snow') {
      g.strokeStyle = '#FFFFFF';
      g.lineCap = 'round';
      g.lineWidth = 11;
      g.stroke(topPath(s, x0, x1));
    }
    buried(g, s, v, bottom, place.a);
    turf(g, s, x0, x1, t, frame);
  }
}

const rough = (x: number) => 1.6 * hashNoise(Math.round(x / 10), 3, 9) + 0.8 * hashNoise(Math.round(x / 5), 4, 9);

const topOf = (s: Span, x: number) => {
  const u = Math.max(0, Math.min(s.x1 - s.x0, x - s.x0)) / LAND_STEP;
  const i = Math.max(0, Math.min(s.ys.length - 2, Math.floor(u)));
  // rounded between samples so hills roll
  const a = s.ys[i],
    b = s.ys[Math.min(s.ys.length - 1, i + 1)];
  return a + (b - a) * Math.min(1, u - i);
};

/** `ly`, `ry`: where the ground beside it stands (a side is only drawn above that). */
function edgePath(s: Span, x0: number, x1: number, bottom: number, ly: number, ry: number): Path2D {
  const p = new Path2D();
  const a = Math.max(s.x0, x0),
    b = Math.min(s.x1, x1);
  p.moveTo(a, bottom);
  // the side of a pit or cliff, a little torn
  if (s.x0 >= x0) for (let y = Math.min(bottom, ly); y > topOf(s, a) + 10; y -= 14) p.lineTo(a + 1.6 * hashNoise(Math.round(y / 14), s.x0 | 0, 2), y);
  for (let x = a; x < b; x += 5) p.lineTo(x, topOf(s, x) + rough(x));
  p.lineTo(b, topOf(s, b));
  if (s.x1 <= x1) for (let y = topOf(s, b) + 10; y < Math.min(bottom, ry); y += 14) p.lineTo(b + 1.6 * hashNoise(Math.round(y / 14), s.x1 | 0, 3), y);
  if (isFinite(ry)) p.lineTo(b + 1, Math.max(topOf(s, b), ry)), p.lineTo(b + 1, bottom);
  else p.lineTo(b, bottom);
  p.closePath();
  return p;
}

function topPath(s: Span, x0: number, x1: number): Path2D {
  const p = new Path2D();
  const a = Math.max(s.x0, x0),
    b = Math.min(s.x1, x1);
  for (let x = a; x <= b; x += 6) x === a ? p.moveTo(x, topOf(s, x) + rough(x)) : p.lineTo(x, topOf(s, x) + rough(x));
  return p;
}

/** Tufts and flowers, leaning in the wind. */
function turf(g: Ctx, s: Span, x0: number, x1: number, t: number, frame: number) {
  g.lineCap = 'round';
  const a = Math.ceil(Math.max(s.x0 + 6, x0) / 17),
    b = Math.floor(Math.min(s.x1 - 6, x1) / 17);
  for (let k = a; k <= b; k++) {
    const r = h01(k, 11);
    if (r < 0.5) continue;
    const x = k * 17 + 8 * hashNoise(k, 12);
    if (x < s.x0 + 5 || x > s.x1 - 5) continue;
    const p = placeAt(x).a;
    const y = topOf(s, x) + 3;
    const sway = Math.sin(t * 1.7 + x * 0.013) * 2.4 + Math.sin(t * 3.1 + x * 0.05) * 0.8;
    const tall = 5 + 10 * h01(k, 13);
    if (r > 0.93) {
      // a flower
      const H = 16 + 14 * h01(k, 14);
      const fx = x + sway * 1.6,
        fy = y - H;
      g.strokeStyle = p.turf;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x, y - H * 0.6, fx, fy);
      g.stroke();
      const c = p.blooms[Math.floor(h01(k, 15) * p.blooms.length)];
      const pet = 5;
      g.fillStyle = c;
      for (let q = 0; q < pet; q++) {
        const an = (q / pet) * TAU + k + sway * 0.05;
        g.beginPath();
        g.arc(fx + Math.cos(an) * 3.4, fy + Math.sin(an) * 3.4, 2.9, 0, TAU);
        g.fill();
      }
      g.fillStyle = p.ground;
      g.beginPath();
      g.arc(fx, fy, 1.9, 0, TAU);
      g.fill();
    } else {
      g.strokeStyle = p.turf;
      g.lineWidth = 2.2;
      g.beginPath();
      for (let q = -1; q <= 1; q++) {
        if (r < 0.6 && q === 0) continue;
        g.moveTo(x + q * 2.4, y);
        g.quadraticCurveTo(x + q * 3.4, y - tall * 0.6, x + q * 5 + sway, y - tall * (q ? 0.8 : 1.1));
      }
      g.stroke();
    }
  }
  void frame;
}

// ------------------------------------------------------------------ buried chalk

type Bury = (g: Ctx, k: number) => void;
const BURIED: Bury[] = [
  // a bone
  (g) => {
    g.moveTo(-15, 0);
    g.lineTo(15, 0);
    for (const s of [-1, 1]) g.moveTo(s * 15 + 4.5, -4), g.arc(s * 15 + s * 1, -4, 4.5, 0, TAU), g.moveTo(s * 15 + 4.5, 4), g.arc(s * 15 + s * 1, 4, 4.5, 0, TAU);
  },
  // a shell
  (g) => {
    for (let a = 0; a < 15; a += 0.3) {
      const r = 1.5 + a * 1.1;
      a ? g.lineTo(Math.cos(a) * r, Math.sin(a) * r) : g.moveTo(1.5, 0);
    }
  },
  // a worm with a face
  (g) => {
    g.moveTo(-22, 4);
    g.bezierCurveTo(-14, -14, -6, 18, 4, 2);
    g.bezierCurveTo(8, -8, 16, -8, 20, 0);
    g.moveTo(18.5, -4);
    g.arc(18, -4, 0.8, 0, TAU);
  },
  // a lost sock
  (g) => {
    g.moveTo(-6, -16);
    g.lineTo(6, -16);
    g.lineTo(6, 2);
    g.quadraticCurveTo(18, 6, 16, 12);
    g.quadraticCurveTo(4, 18, -4, 10);
    g.quadraticCurveTo(-7, 4, -6, -16);
    g.moveTo(-6, -10);
    g.lineTo(6, -10);
  },
  // a fish that made it to bones
  (g) => {
    g.moveTo(-18, 0);
    g.lineTo(12, 0);
    for (let x = -10; x < 10; x += 6) g.moveTo(x, -7), g.lineTo(x + 3, 0), g.lineTo(x, 7);
    g.moveTo(12, -7);
    g.quadraticCurveTo(24, 0, 12, 7);
    g.closePath();
    g.moveTo(-18, 0);
    g.lineTo(-26, -7);
    g.moveTo(-18, 0);
    g.lineTo(-26, 7);
  },
  // treasure
  (g) => {
    g.rect(-14, -4, 28, 14);
    g.moveTo(-14, -4);
    g.quadraticCurveTo(0, -20, 14, -4);
    g.moveTo(-3, 1);
    g.rect(-3, 0, 6, 6);
  },
  // a key
  (g) => {
    g.arc(-10, 0, 6, 0, TAU);
    g.moveTo(-4, 0);
    g.lineTo(16, 0);
    g.lineTo(16, 6);
    g.moveTo(10, 0);
    g.lineTo(10, 5);
  },
  // someone digging the other way
  (g) => {
    g.arc(0, -8, 5, 0, TAU);
    g.moveTo(0, -3);
    g.lineTo(0, 8);
    g.lineTo(-5, 16);
    g.moveTo(0, 8);
    g.lineTo(5, 16);
    g.moveTo(0, 1);
    g.lineTo(10, 4);
    g.lineTo(18, -2);
    g.moveTo(14, -8);
    g.quadraticCurveTo(22, -6, 20, 4);
  },
  // an old boot of stars
  (g) => {
    for (let q = 0; q < 4; q++) {
      const x = -18 + q * 12,
        y = (q % 2 ? -5 : 6);
      for (let i = 0; i <= 5; i++) {
        const a = (i * 2 * TAU) / 5 - Math.PI / 2;
        i ? g.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5) : g.moveTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5);
      }
    }
  },
];

function buried(g: Ctx, s: Span, v: View, bottom: number, p: Place) {
  const step = 150;
  const a = Math.ceil(Math.max(s.x0 + 30, v.x - 40) / step),
    b = Math.floor(Math.min(s.x1 - 30, v.x + v.w + 40) / step);
  g.strokeStyle = p.chalk;
  g.lineWidth = 2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let k = a; k <= b; k++) {
    if (h01(k, 21) < 0.25) continue;
    const x = k * step + 40 * hashNoise(k, 22);
    if (x < s.x0 + 30 || x > s.x1 - 30) continue;
    const y = topOf(s, x) + 70 + 190 * h01(k, 23);
    if (y > bottom) continue;
    g.save();
    g.globalAlpha = 0.2;
    g.translate(x, y);
    g.rotate(hashNoise(k, 24) * 0.9);
    g.beginPath();
    BURIED[Math.floor(h01(k, 25) * BURIED.length) % BURIED.length](g, k);
    g.stroke();
    g.restore();
  }
  // pebbles
  g.fillStyle = p.chalk;
  g.globalAlpha = 0.12;
  for (let k = Math.ceil(Math.max(s.x0 + 10, v.x) / 46); k * 46 < Math.min(s.x1 - 10, v.x + v.w); k++) {
    const x = k * 46 + 18 * hashNoise(k, 31),
      y = topOf(s, x) + 24 + 250 * h01(k, 32);
    g.beginPath();
    g.ellipse(x, y, 2 + 3 * h01(k, 33), 1.6 + 1.6 * h01(k, 34), hashNoise(k, 35), 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
}

// --------------------------------------------------------------- things on the road

export function drawRoad(g: Ctx, w: World, R: WalkRun, v: View, t: number, frame: number) {
  const seen = (x: number, m = 80) => x > v.x - m && x < v.x + v.w + m;
  for (const s of R.signs) if (seen(s.x)) sign(g, s);
  for (const h of R.hurdles) if (h.kind === 'spikes' && h.x1 > v.x && h.x0 < v.x + v.w) pencils(g, w, h);
  for (const p of R.pickups) if (seen(p.x)) pickup(g, w, p, t);
  void frame;
}

/** Spikes are sharpened pencils set point-up; the points are red, like everything that hurts. */
function pencils(g: Ctx, w: World, h: Hurdle) {
  const cols = ['#F0B75B', '#7FB8E6', '#8CCF9C', '#D79BE0'];
  const n = Math.max(3, Math.round((h.x1 - h.x0) / 17));
  g.lineJoin = 'round';
  for (let k = 0; k < n; k++) {
    const x = h.x0 + ((k + 0.5) / n) * (h.x1 - h.x0) + 2 * hashNoise(k, h.id, 3);
    const y = w.land!.y(x) + 6;
    if (!isFinite(y)) continue;
    const H = HAZ.spikeH + 14 + 9 * hashNoise(k, h.id, 4),
      W = 6.4;
    g.save();
    g.translate(x, y);
    g.rotate(0.13 * hashNoise(k, h.id, 5));
    g.fillStyle = cols[(k + h.id) % cols.length];
    g.fillRect(-W, -H + 15, W * 2, H - 15);
    g.fillStyle = 'rgba(0,0,0,.16)';
    g.fillRect(W * 0.3, -H + 15, W * 0.7, H - 15);
    g.fillStyle = '#F6DDB4';
    g.beginPath();
    g.moveTo(-W, -H + 16);
    g.lineTo(0, -H - 2);
    g.lineTo(W, -H + 16);
    g.quadraticCurveTo(W * 0.5, -H + 12, 0, -H + 16);
    g.quadraticCurveTo(-W * 0.5, -H + 12, -W, -H + 16);
    g.fill();
    g.fillStyle = '#E23B2E';
    g.beginPath();
    g.moveTo(-2.7, -H + 5);
    g.lineTo(0, -H - 3);
    g.lineTo(2.7, -H + 5);
    g.fill();
    g.strokeStyle = '#1B1B1F';
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(-W, 0);
    g.lineTo(-W, -H + 16);
    g.lineTo(0, -H - 3);
    g.lineTo(W, -H + 16);
    g.lineTo(W, 0);
    g.stroke();
    g.restore();
  }
}

function sign(g: Ctx, s: Sign) {
  g.save();
  g.translate(s.x, s.y);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  if (s.kind === 'home') {
    g.scale(1.5, 1.5);
    drawHouse(g, 0, 2, 2, 0, 0, false);
    // a board nailed across the door
    g.rotate(-0.07);
    g.fillStyle = '#F2C230';
    g.strokeStyle = '#1B1B1F';
    g.lineWidth = 4;
    g.beginPath();
    g.roundRect(-72, -80, 144, 48, 6);
    g.fill();
    g.stroke();
    g.fillStyle = '#1B1B1F';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '27px "Gochi Hand", cursive';
    g.fillText(s.text, 0, -62);
    g.font = '16px "Gochi Hand", cursive';
    g.fillText('1000 m that way \u2192', 0, -42);
    g.restore();
    return;
  }
  if (s.kind === 'metres') {
    g.rotate(0.05 * hashNoise(s.x | 0, 2));
    g.strokeStyle = '#1B1B1F';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(0, 6);
    g.lineTo(0, -58);
    g.stroke();
    g.fillStyle = '#FFFDF6';
    g.lineWidth = 3.4;
    g.beginPath();
    g.moveTo(-32, -82);
    g.lineTo(30, -84);
    g.lineTo(44, -67);
    g.lineTo(31, -50);
    g.lineTo(-32, -52);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#1B1B1F';
    g.font = '27px "Gochi Hand", cursive';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s.text, 2, -65);
  } else {
    // a paper flag on a stick
    g.rotate(0.12 * hashNoise(s.x | 0, 3));
    g.strokeStyle = '#1B1B1F';
    g.lineWidth = 3.6;
    g.beginPath();
    g.moveTo(0, 6);
    g.lineTo(0, -66);
    g.stroke();
    g.fillStyle = s.kind === 'best' ? '#F2C230' : '#E9E4D6';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(0, -66);
    g.quadraticCurveTo(24, -72, 46, -62);
    g.lineTo(44, -36);
    g.quadraticCurveTo(22, -46, 0, -38);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#1B1B1F';
    g.font = `${s.kind === 'best' ? 19 : 15}px "Gochi Hand", cursive`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s.text, 23, -53);
  }
  g.restore();
}

function pickup(g: Ctx, w: World, p: Pickup, t: number) {
  const gone = p.taken >= 0 ? w.t - p.taken : 0;
  if (p.taken >= 0 && gone > 0.25) return;
  const bob = Math.sin(t * 2.6 + p.x) * 5;
  g.save();
  g.translate(p.x, p.y + bob);
  if (p.to !== undefined) parachute(g, t, p.x);
  if (p.high && p.taken < 0) balloon(g, t, p.x);
  const s = p.taken >= 0 ? 1 + gone * 3 : 1;
  g.globalAlpha = p.taken >= 0 ? 1 - gone / 0.25 : 1;
  g.scale(s, s);
  // a halo in the colour of things that matter
  const halo = g.createRadialGradient(0, 0, 6, 0, 0, 44);
  halo.addColorStop(0, 'rgba(255,226,120,.75)');
  halo.addColorStop(1, 'rgba(255,226,120,0)');
  g.fillStyle = halo;
  g.fillRect(-46, -46, 92, 92);
  g.rotate(Math.sin(t * 1.9 + p.x) * 0.12);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.strokeStyle = '#1B1B1F';
  if (p.kind === 'ink') {
    g.lineWidth = 7;
    g.strokeStyle = '#FFFFFF';
    bottle(g);
    g.stroke();
    g.fillStyle = '#FFFFFF';
    bottle(g);
    g.fill();
    g.save();
    bottle(g);
    g.clip();
    g.fillStyle = '#2B2B33';
    g.beginPath();
    g.moveTo(-20, 0);
    for (let x = -20; x <= 20; x += 4) g.lineTo(x, -1 + Math.sin(t * 5 + x * 0.3) * 1.6);
    g.lineTo(20, 24);
    g.lineTo(-20, 24);
    g.fill();
    g.restore();
    g.strokeStyle = '#1B1B1F';
    g.lineWidth = 3;
    bottle(g);
    g.stroke();
    g.fillStyle = '#F2C230';
    g.beginPath();
    g.roundRect(-8, -25, 16, 9, 2.5);
    g.fill();
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.7)';
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(-9, 5);
    g.lineTo(-9, 11);
    g.stroke();
  } else {
    const c = CRAYONS[12 + (p.id % 8)];
    g.rotate(-0.7);
    crayonShape(g, 46, 13, c.fill, c.deep);
  }
  g.restore();
}

/** A hankie on four strings, for things that fall out of the sky. */
/** Two balloons and a string: somebody tall might get it. */
function balloon(g: Ctx, t: number, seed: number) {
  const s = Math.sin(t * 1.4 + seed) * 5;
  g.lineJoin = g.lineCap = 'round';
  for (const [x, y, c] of [[-13, -76, '#C9B2FF'], [13, -86, '#9ADBC5']] as const) {
    g.strokeStyle = '#1B1B1F';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(0, -16);
    g.quadraticCurveTo(x * 0.3, -38, x + s, y + 23);
    g.stroke();
    const p = new Path2D();
    p.ellipse(x + s, y, 17, 21, s * 0.02, 0, 7);
    p.moveTo(x + s - 4, y + 26);
    p.lineTo(x + s, y + 20);
    p.lineTo(x + s + 4, y + 26);
    p.closePath();
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = 9;
    g.stroke(p);
    g.fillStyle = c;
    g.fill(p);
    g.strokeStyle = '#1B1B1F';
    g.lineWidth = 3.4;
    g.stroke(p);
    g.strokeStyle = 'rgba(255,255,255,.8)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(x + s, y, 11, Math.PI * 1.05, Math.PI * 1.4);
    g.stroke();
  }
}

function parachute(g: Ctx, t: number, seed: number) {
  g.save();
  g.rotate(Math.sin(t * 2.3 + seed) * 0.14);
  g.strokeStyle = '#1B1B1F';
  g.lineWidth = 2;
  g.beginPath();
  for (const x of [-34, -12, 12, 34]) g.moveTo(0, -18), g.lineTo(x, -62);
  g.stroke();
  g.beginPath();
  g.moveTo(-38, -60);
  g.bezierCurveTo(-36, -104, 36, -104, 38, -60);
  g.quadraticCurveTo(26, -68, 13, -60);
  g.quadraticCurveTo(0, -68, -13, -60);
  g.quadraticCurveTo(-26, -68, -38, -60);
  g.closePath();
  g.fillStyle = '#FFFFFF';
  g.fill();
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = '#F2C230';
  g.beginPath();
  g.moveTo(-13, -61);
  g.quadraticCurveTo(-16, -84, 0, -93);
  g.quadraticCurveTo(16, -84, 13, -61);
  g.quadraticCurveTo(0, -68, -13, -61);
  g.fill();
  g.restore();
}

function bottle(g: Ctx) {
  g.beginPath();
  g.moveTo(-6, -17);
  g.lineTo(-6, -10);
  g.quadraticCurveTo(-16, -8, -16, 2);
  g.lineTo(-15, 17);
  g.quadraticCurveTo(0, 21, 15, 17);
  g.lineTo(16, 2);
  g.quadraticCurveTo(16, -8, 6, -10);
  g.lineTo(6, -17);
  g.closePath();
}

/** A wax crayon lying along x, tip to the right. Shared with the HUD. */
export function crayonShape(g: Ctx, len: number, h: number, fill: string, deep: string, outline = '#1B1B1F') {
  const a = -len / 2,
    b = len / 2 - h * 0.95;
  const r = h / 2;
  g.beginPath();
  g.roundRect(a, -r, b - a, h, 3);
  g.fillStyle = fill;
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.28)';
  g.fillRect(a, -r + h * 0.14, b - a, h * 0.2);
  g.fillStyle = deep;
  for (const u of [0.1, 0.86]) if (len > 40) g.fillRect(a + (b - a) * u, -r, 3, h);
  g.beginPath();
  g.moveTo(b, -r * 0.82);
  g.lineTo(len / 2 - 2, -r * 0.32);
  g.quadraticCurveTo(len / 2 + 1, 0, len / 2 - 2, r * 0.32);
  g.lineTo(b, r * 0.82);
  g.closePath();
  g.fillStyle = deep;
  g.fill();
  g.strokeStyle = outline;
  g.lineWidth = 2.6;
  g.stroke();
  g.beginPath();
  g.roundRect(a, -r, b - a, h, 3);
  g.stroke();
}

export { PLACES, boil1, WALK };
