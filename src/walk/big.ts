// The big surprises, painted (rules: sim/big.ts): a cat's paw as long as the screen, a moon that
// comes down to look, a cloud with a cold, and everyone running from something.
import { BIG_LIFE } from '../sim/big';
import type { World } from '../sim/world';
import { eraserAt } from './actors';
import { portrait } from './portrait';
import type { View } from './scenery';
import { inkOf } from './store';
import { strangers } from './strangers';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const INK = '#1B1B1F';
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (u: number) => 1 - Math.pow(1 - clamp(u), 3);
const inOut = (u: number) => ((u = clamp(u)), u * u * (3 - 2 * u));
const mix = (a: number, b: number, u: number) => a + (b - a) * u;

const live = (w: World) => {
  const B = w.walk?.big;
  return B ? { B, u: w.t - B.at } : null;
};

/** Up in the sky, behind the hills' edge and everybody. */
export function drawBigSky(g: Ctx, w: World, v: View, t: number, ground: number) {
  const q = live(w);
  if (!q) return;
  if (q.B.kind === 'moon') moon(g, v, t, q.u, ground);
  if (q.B.kind === 'sneeze') cloud(g, v, t, q.u, ground);
}

/** Behind the party, on the road. */
export function drawBigRoad(g: Ctx, w: World, v: View, t: number) {
  const q = live(w);
  if (q?.B.kind === 'stampede') stampede(g, w, v, t, q.u);
}

/** In front of everything. */
export function drawBigFront(g: Ctx, w: World, v: View, t: number, ground: number) {
  const q = live(w);
  if (q?.B.kind === 'cat') cat(g, v, t, q.u, ground);
}

/** The Eraser is busy being hit by a cat. */
export const eraserBusy = (w: World) => w.walk?.big?.kind === 'cat';

// ------------------------------------------------------------------------------- moon

function moon(g: Ctx, v: View, t: number, u: number, ground: number) {
  const L = BIG_LIFE.moon;
  const up = ease(u / 1.3) * (1 - inOut((u - L + 1.3) / 1.2));
  const r = v.w * 0.31;
  const x = v.x + v.w * 0.62,
    y = ground - 60 + r - up * (r * 2.15 + 90) + Math.sin(t * 1.4) * 7;
  g.save();
  g.translate(x, y);
  g.rotate(Math.sin(t * 0.8) * 0.05);
  const halo = g.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 1.7);
  halo.addColorStop(0, 'rgba(255,240,190,.6)');
  halo.addColorStop(1, 'rgba(255,240,190,0)');
  g.fillStyle = halo;
  g.fillRect(-r * 1.7, -r * 1.7, r * 3.4, r * 3.4);
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.fillStyle = '#FFF3CF';
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = 'rgba(196,160,110,.28)';
  for (const [a, b, c] of [[-0.55, -0.5, 0.2], [0.62, -0.38, 0.13], [0.5, 0.62, 0.22], [-0.7, 0.42, 0.11], [0.05, -0.82, 0.12]]) g.beginPath(), g.ellipse(a * r, b * r, c * r, c * r * 0.86, 0.2, 0, TAU), g.fill();
  g.beginPath();
  g.arc(-r * 0.28, -r * 0.22, r * 1.12, 0, TAU);
  g.rect(-r * 2, -r * 2, r * 4, r * 4);
  g.fillStyle = 'rgba(170,120,120,.2)';
  g.fill('evenodd');
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 6;
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.stroke();
  // it is delighted
  g.lineCap = 'round';
  g.lineWidth = 7;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(s * r * 0.3, -r * 0.06, r * 0.13, Math.PI * 1.08, Math.PI * 1.92);
    g.stroke();
    g.fillStyle = 'rgba(255,140,140,.45)';
    g.beginPath();
    g.ellipse(s * r * 0.52, r * 0.14, r * 0.13, r * 0.08, 0, 0, TAU);
    g.fill();
  }
  g.beginPath();
  g.arc(0, r * 0.1, r * 0.2, 0.15 * Math.PI, 0.85 * Math.PI);
  g.stroke();
  g.restore();
}

// ----------------------------------------------------------------------- a cloud with a cold

function cloud(g: Ctx, v: View, t: number, u: number, ground: number) {
  const inn = ease(u / 0.5),
    out = inOut((u - 2.75) / 0.6);
  const wind = clamp((u - 0.45) / 1.25); // breathing in
  const blow = u > 1.75 ? Math.max(0, 1 - (u - 1.75) / 0.55) : 0;
  const k = v.w / 520;
  const x = v.x + v.w * (0.27 - 0.62 * (1 - inn) - 0.7 * out) - wind * 22 * (blow || u > 1.75 ? 0 : 1) + blow * 58;
  const y = ground - 430 * k + Math.sin(t * 2) * 5 - (u < 1.75 ? wind * 26 : 0);
  const fat = 1 + (u < 1.75 ? 0.2 * wind * wind : -0.1 * blow);
  g.save();
  g.translate(x, y);
  g.rotate((u < 1.75 ? -0.2 * wind : 0.2 * blow) + (u < 1.75 && wind > 0.5 ? Math.sin(t * 50) * 0.012 : 0));
  g.scale(k * fat, k * fat);
  // the gust, and what flies in it
  if (blow > 0) {
    g.strokeStyle = '#FFFFFF';
    g.lineCap = 'round';
    for (let q = 0; q < 11; q++) {
      const a = 0.32 + (q - 5) * 0.085;
      const d = 110 + (1 - blow) * 620 + ((q * 53) % 90);
      g.globalAlpha = blow;
      g.lineWidth = 7 - (q % 3) * 1.6;
      g.beginPath();
      g.moveTo(Math.cos(a) * d, Math.sin(a) * d);
      g.lineTo(Math.cos(a) * (d + 90), Math.sin(a) * (d + 90));
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  const puff: [number, number, number][] = [[-92, 18, 44], [-52, -30, 54], [14, -48, 62], [74, -12, 52], [96, 28, 36], [38, 40, 48], [-30, 42, 50]];
  const shape = (extra: number) => {
    g.beginPath();
    for (const [a, b, r] of puff) g.moveTo(a + r + extra, b), g.arc(a, b, r + extra, 0, TAU);
  };
  g.fillStyle = INK;
  shape(5);
  g.fill();
  g.fillStyle = '#FFFFFF';
  shape(0);
  g.fill();
  g.fillStyle = 'rgba(120,150,200,.16)';
  g.beginPath();
  g.ellipse(0, 62, 96, 22, 0, 0, TAU);
  g.fill();
  // the face, towards the party
  g.strokeStyle = g.fillStyle = INK;
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = 6;
  const shut = u > 0.5 && u < 2.35;
  for (const s of [-1, 1]) {
    const ex = 22 + s * 30;
    g.beginPath();
    if (shut) {
      // squeezed: > <
      g.moveTo(ex + s * 11, -26 - 5 * wind);
      g.lineTo(ex - s * 8, -16);
      g.lineTo(ex + s * 11, -7 + 3 * wind);
      g.stroke();
    } else g.ellipse(ex, -16, 6, 8.5, 0, 0, TAU), g.fill();
  }
  // a very red nose
  g.fillStyle = '#FF9BB0';
  g.beginPath();
  g.ellipse(30, 6, 15 + 5 * wind * (u < 1.75 ? 1 : 0), 12 + 4 * wind * (u < 1.75 ? 1 : 0), 0, 0, TAU);
  g.fill();
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = INK;
  g.beginPath();
  if (u < 0.5) g.ellipse(26, 34, 7, 3, 0, 0, TAU);
  else if (u < 1.75) g.ellipse(24, 38, 9 + 9 * wind, 5 + 17 * wind, 0, 0, TAU);
  else if (blow > 0.1) g.ellipse(44, 36, 26, 20, 0.3, 0, TAU);
  else {
    g.lineWidth = 5;
    g.moveTo(12, 34);
    g.quadraticCurveTo(26, 28, 40, 35);
    g.stroke();
    g.beginPath();
  }
  g.fill();
  if (u > 2.1) {
    // so embarrassed
    g.fillStyle = 'rgba(255,120,140,.4)';
    for (const s of [-1, 1]) g.beginPath(), g.ellipse(24 + s * 46, 12, 13, 8, 0, 0, TAU), g.fill();
  }
  g.restore();
}

// -------------------------------------------------------------------------------- the cat

/** s until the paw lands */
const HIT = 0.95;
const FUR = '#F2A65A',
  STRIPE = '#C9752E';

function flight(g: Ctx, v: View, u: number, k: number, sx: number, sy: number) {
  const f = (u - HIT) / 1.05;
  if (f <= 0) return;
  if (f >= 1) return twinkle(g, v.x + v.w * 0.84, v.y + v.h * 0.2, clamp((f - 1) / 0.42), k);
  const e = 1 - Math.pow(1 - f, 2.2);
  const x = mix(sx, v.x + v.w * 0.84, e),
    y = mix(sy, v.y + v.h * 0.2, e) - Math.sin(Math.PI * Math.min(1, f * 1.1)) * 150 * k;
  const s = mix(0.94, 0.03, Math.pow(f, 0.7));
  g.globalAlpha = 0.5 * (1 - f);
  g.strokeStyle = '#FF9BB0';
  g.lineWidth = 26 * s + 2;
  g.lineCap = 'round';
  g.beginPath();
  for (let q = 0; q <= 8; q++) {
    const a = Math.max(0, f - 0.22 * (q / 8)),
      b = 1 - Math.pow(1 - a, 2.2);
    g.lineTo(mix(sx, v.x + v.w * 0.84, b), mix(sy, v.y + v.h * 0.2, b) - Math.sin(Math.PI * Math.min(1, a * 1.1)) * 150 * k);
  }
  g.stroke();
  g.globalAlpha = 1;
  eraserAt(g, x, y, f * 19, s, 1, { x: x + 100, y: y - 50 }, true);
}

function cat(g: Ctx, v: View, t: number, u: number, ground: number) {
  const k = v.w / 520;
  const sx = v.x + v.w * 0.02,
    sy = ground - 180;
  // ---- the Eraser leans in, sees it, and is batted into the sky
  if (u < HIT) {
    const lean = ease(u / 0.3);
    const scared = clamp((u - 0.45) / 0.3);
    eraserAt(g, v.x - 120 + lean * 122 + Math.sin(t * 60) * 3 * scared, sy, 0.12 - 0.1 * scared, 0.94, 1, { x: v.x + v.w * 0.55, y: ground - 520 * k }, scared > 0.2);
  }
  // ---- the paw: in from above, a wiggle, a swipe, a stretch of the toes, gone
  type P = [number, number, number];
  const keys: P[] = [
    [0, 0.66, -230],
    [0.42, 0.6, 0.72],
    [0.74, 0.69, 0.66],
    [HIT, 0.1, 1.42],
    [1.12, -0.02, 1.2],
    [1.5, 0.34, 0.74],
    [2.05, 0.38, 0.7],
    [2.6, 0.52, -230],
  ];
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const [a, b] = [keys[i], keys[i + 1]];
  let q = clamp((u - a[0]) / (b[0] - a[0]));
  q = i === 2 ? q * q * q : i === 0 || i === 3 ? ease(q) : inOut(q);
  const at = (p: P) => ({ x: v.x + v.w * p[1], y: p[2] < -100 ? v.y - 260 * k : ground - 560 * k + 300 * k * p[2] });
  const A = at(a),
    B = at(b);
  const wig = i === 1 ? Math.sin(t * 26) * 9 : 0;
  const px = mix(A.x, B.x, q) + wig,
    py = mix(A.y, B.y, q) - (i === 2 ? Math.sin(Math.PI * q) * -40 * k : 0);
  const ax = v.x + v.w * 0.86,
    ay = v.y - 190 * k;
  paw(g, ax, ay, px, py, k, i === 5 ? 0.5 + 0.5 * Math.sin(t * 9) : i === 2 ? 1 : 0);
  flight(g, v, u, k, sx, sy); // over the arm, or nobody would see it go
  // the smack itself
  const s = (u - HIT) / 0.2;
  if (s > 0 && s < 1) {
    g.save();
    g.translate(sx + 46 * k, sy - 20);
    g.scale(0.6 + s * 0.8, 0.6 + s * 0.8);
    g.globalAlpha = 1 - s * s;
    g.beginPath();
    for (let n = 0; n < 22; n++) {
      const c = (n / 22) * TAU,
        r = (n % 2 ? 62 : 128 + 24 * ((n * 7) % 3)) * k;
      g.lineTo(Math.cos(c) * r, Math.sin(c) * r);
    }
    g.closePath();
    g.fillStyle = '#FFFFFF';
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.stroke();
    g.restore();
  }
}

function twinkle(g: Ctx, x: number, y: number, u: number, k: number) {
  if (u >= 1) return;
  const r = 46 * k * Math.sin(Math.PI * u);
  g.save();
  g.translate(x, y);
  g.rotate(u * 1.2);
  g.fillStyle = '#FFFFFF';
  g.strokeStyle = 'rgba(27,27,31,.7)';
  g.lineWidth = 3;
  g.beginPath();
  for (let n = 0; n < 8; n++) {
    const a = (n / 8) * TAU,
      q = n % 2 ? r * 0.16 : r;
    g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  g.closePath();
  g.stroke();
  g.fill();
  g.restore();
}

function paw(g: Ctx, ax: number, ay: number, x: number, y: number, k: number, spread: number) {
  const L = Math.hypot(x - ax, y - ay);
  g.save();
  g.translate(x, y);
  g.rotate(Math.atan2(y - ay, x - ax) - Math.PI / 2);
  g.scale(k, k);
  const len = L / k + 60;
  const arm = () => {
    g.beginPath();
    g.moveTo(-86, -len);
    g.bezierCurveTo(-78, -len * 0.5, -58, -170, -62, -70);
    g.bezierCurveTo(-104, -40, -98, 46, -52, 58);
    g.bezierCurveTo(-30, 76, 30, 76, 52, 58);
    g.bezierCurveTo(98, 46, 104, -40, 62, -70);
    g.bezierCurveTo(58, -170, 78, -len * 0.5, 86, -len);
    g.closePath();
  };
  g.lineJoin = g.lineCap = 'round';
  arm();
  g.strokeStyle = '#FFFFFF';
  g.lineWidth = 24;
  g.stroke();
  g.fillStyle = FUR;
  g.fill();
  g.save();
  arm();
  g.clip();
  // stripes all the way up
  g.strokeStyle = STRIPE;
  g.lineWidth = 20;
  for (let q = 0; q < len / 74; q++) {
    const yy = -128 - q * 74;
    g.beginPath();
    g.moveTo(-104, yy - 14);
    g.quadraticCurveTo(-60, yy + 14, -18, yy + (q % 2 ? 2 : 12));
    g.moveTo(104, yy - 34);
    g.quadraticCurveTo(66, yy - 8, 30, yy - (q % 2 ? 6 : 16));
    g.stroke();
  }
  // a white sock
  g.fillStyle = '#FFFDF6';
  g.beginPath();
  g.moveTo(-120, -46);
  for (let q = 0; q <= 6; q++) g.lineTo(-100 + q * 33.3, q % 2 ? -72 : -44);
  g.lineTo(120, 100);
  g.lineTo(-120, 100);
  g.fill();
  g.fillStyle = 'rgba(120,70,60,.14)';
  g.fillRect(38, -len, 80, len + 100);
  g.restore();
  arm();
  g.strokeStyle = INK;
  g.lineWidth = 8;
  g.stroke();
  // toes
  g.lineWidth = 6.5;
  g.beginPath();
  for (const s of [-1, 0, 1]) {
    g.moveTo(s * 30, 64 - Math.abs(s) * 5 + 5 * spread);
    g.quadraticCurveTo(s * 31, 34, s * (25 + 5 * spread), 14 - 8 * spread);
  }
  g.stroke();
  g.restore();
}

// ------------------------------------------------------------------------------- stampede

interface Runner {
  away: HTMLCanvasElement | null;
  back: HTMLCanvasElement | null;
  size: number;
}
let herd: Runner[] = [];
let herdAt = -1;

function stampede(g: Ctx, w: World, v: View, t: number, u: number) {
  const all = strangers();
  if (herdAt !== w.walk!.big!.at) {
    herdAt = w.walk!.big!.at;
    herd = Array.from({ length: 9 }, (_, k) => ({ away: null, back: null, size: 128 + ((k * 37) % 5) * 18 }));
  }
  // one picture a frame: nobody notices the painting
  const todo = herd.findIndex((r) => !r.away) >= 0 ? herd.findIndex((r) => !r.away) : u > 1.5 ? herd.findIndex((r) => !r.back) : -1;
  if (todo >= 0) {
    const r = herd[todo];
    const d = all[(Math.floor(herdAt * 7) + todo * 5) % all.length];
    const pic = portrait('herd' + d.id, { strokes: inkOf(d), color: d.color }, r.size, r.away ? 'scared' : 'joy', 2);
    r.away ? (r.back = pic) : (r.away = pic);
  }
  const L = w.land!;
  const BACK = 4.6;
  herd.forEach((r, k) => {
    const back = u > BACK;
    const pic = back ? r.back : r.away;
    if (!pic) return;
    const late = k * 0.17 + ((k * 13) % 7) * 0.025;
    const q = back ? (u - BACK - late * 0.7) * 1050 : (u - 0.5 - late) * 880;
    const x = back ? v.x + v.w + 120 - q : v.x - 140 + q;
    if (q < 0 || x < v.x - 160 || x > v.x + v.w + 160) return;
    const y = L.floor(x);
    if (!isFinite(y)) return;
    const hop = Math.abs(Math.sin(t * (back ? 15 : 12) + k * 1.7));
    g.save();
    g.fillStyle = 'rgba(30,24,50,.18)';
    g.beginPath();
    g.ellipse(x, y - 1, r.size * 0.34, 5, 0, 0, TAU);
    g.fill();
    // dust
    g.fillStyle = 'rgba(255,255,255,.75)';
    for (let n = 0; n < 3; n++) g.beginPath(), g.arc(x - (back ? -1 : 1) * (r.size * 0.45 + n * 24), y - 8 - n * 7, 13 - n * 3 + 3 * hop, 0, TAU), g.fill();
    g.translate(x, y - 4 - hop * 34);
    g.rotate((back ? -1 : 1) * (0.1 + 0.13 * Math.cos(t * 12 + k * 1.7)));
    g.scale(1 + 0.06 * hop, 1 - 0.04 * hop);
    g.drawImage(pic, -r.size / 2, -r.size, r.size, r.size);
    g.restore();
  });
  // and what they are all running from
  const q = (u - 6.35) * 330;
  if (q > 0) {
    const x = v.x + v.w + 40 - q,
      y = L.floor(x);
    if (isFinite(y) && x > v.x - 60) bug(g, x, y, t);
  }
}

/** One ladybird, on its way somewhere. */
function bug(g: Ctx, x: number, y: number, t: number) {
  const s = Math.abs(Math.sin(t * 16)) * 3;
  g.save();
  g.translate(x, y - 16 - s);
  g.scale(1.25, 1.25);
  g.lineCap = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.beginPath();
  for (const q of [-9, 0, 9]) g.moveTo(q, 6), g.lineTo(q + Math.sin(t * 30 + q) * 4, 13 + s * 0.6);
  g.moveTo(-15, -5);
  g.quadraticCurveTo(-22, -15, -28, -13);
  g.stroke();
  g.beginPath();
  g.arc(-15, 1, 8, 0, TAU);
  g.fillStyle = INK;
  g.fill();
  g.beginPath();
  g.arc(0, 7, 16, Math.PI, 0);
  g.closePath();
  g.fillStyle = '#E23B2E';
  g.fill();
  g.lineWidth = 3.4;
  g.stroke();
  g.fillStyle = INK;
  for (const [a, b] of [[-6, 0], [5, -3], [9, 3], [0, 4]]) g.beginPath(), g.arc(a, b, 2.4, 0, TAU), g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(-18, -1, 2.6, 0, TAU);
  g.fill();
  g.restore();
}
