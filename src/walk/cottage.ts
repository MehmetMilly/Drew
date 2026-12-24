// Little Guy's house at Home, in ink and wash. It starts as a cardboard box and gets grander
// with every metre anyone has ever carried him; the letterbox stands beside it.
import { META } from '../tuning';
import { boil1 } from '../render/boil';
import { mix } from '../render/crayons';

type Ctx = CanvasRenderingContext2D;
type P2 = [number, number];
const INK = '#1B1B1F';
const YELLOW = '#F2C230';

export const houseLevel = (metres: number) => META.house.filter((m) => metres >= m).length;
export const HOUSE_NAMES = ['a box', 'a cottage', 'a cottage with a chimney', 'a house with an upstairs', 'a house with a tower', 'a palace. sort of'];

/** A hand-drawn shape: white paper edge, wash inside, a wobbling ink line. */
export function shape(g: Ctx, pts: P2[], fill: string | null, frame: number, key: number, o: { lw?: number; open?: boolean; edge?: boolean; curve?: boolean } = {}) {
  const path = new Path2D();
  const n = pts.length;
  let s = 0;
  const put = (x: number, y: number) => {
    const X = x + boil1(key, s, frame) * 0.9,
      Y = y + boil1(key + 1, s, frame) * 0.9;
    s ? path.lineTo(X, Y) : path.moveTo(X, Y);
    s += 12;
  };
  for (let k = 0; k < (o.open ? n - 1 : n); k++) {
    const a = pts[k],
      b = pts[(k + 1) % n];
    const m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 14));
    for (let q = 0; q < m; q++) put(a[0] + ((b[0] - a[0]) * q) / m, a[1] + ((b[1] - a[1]) * q) / m);
  }
  if (o.open) put(...pts[n - 1]);
  else path.closePath();
  g.lineJoin = g.lineCap = 'round';
  const lw = o.lw ?? 5.4;
  if (o.edge !== false) (g.strokeStyle = '#FFFFFF'), (g.lineWidth = lw + 6), g.stroke(path);
  if (fill) {
    g.fillStyle = fill;
    g.fill(path);
    g.save();
    g.clip(path);
    g.strokeStyle = mix(fill, '#3A2A50', 0.4);
    g.globalAlpha = 0.24;
    g.lineWidth = 16;
    g.stroke(path);
    g.restore();
  }
  g.strokeStyle = INK;
  g.lineWidth = lw;
  g.stroke(path);
}

const round = (x: number, y: number, r: number, n = 14, ry = r): P2[] => Array.from({ length: n }, (_, k) => [x + Math.cos((k / n) * Math.PI * 2) * r, y + Math.sin((k / n) * Math.PI * 2) * ry]);

/** Drawn with its doorstep at (0, 0). `pop` 0..1: just grew. */
export function drawHouse(g: Ctx, x: number, y: number, level: number, t: number, frame: number, night: boolean, pop = 1) {
  g.save();
  g.translate(x, y);
  const e = pop < 1 ? 1 + 0.35 * Math.sin(pop * Math.PI * 3) * (1 - pop) : 1;
  g.scale(2 - e, e);
  const lit = night ? '#FFE08A' : '#CDE9F4';
  const win = (cx: number, cy: number, r: number, key: number) => {
    if (night) {
      const gl = g.createRadialGradient(cx, cy, 2, cx, cy, r * 4);
      gl.addColorStop(0, 'rgba(255,216,120,.55)');
      gl.addColorStop(1, 'rgba(255,216,120,0)');
      g.fillStyle = gl;
      g.fillRect(cx - r * 4, cy - r * 4, r * 8, r * 8);
    }
    shape(g, round(cx, cy, r, 12), lit, frame, key, { lw: 4, edge: false });
    g.beginPath();
    g.moveTo(cx - r, cy);
    g.lineTo(cx + r, cy);
    g.moveTo(cx, cy - r);
    g.lineTo(cx, cy + r);
    g.lineWidth = 2.6;
    g.stroke();
  };
  const smoke = (cx: number, cy: number) => {
    for (let k = 0; k < 4; k++) {
      const u = (t * 0.22 + k / 4) % 1;
      g.globalAlpha = 0.8 * Math.sin(Math.PI * Math.min(1, u * 1.05));
      g.strokeStyle = '#FFFFFF';
      g.lineWidth = 5;
      g.beginPath();
      const sx = cx + Math.sin(u * 5 + k) * 9 + u * 16,
        sy = cy - 8 - u * 86,
        r = 5 + 11 * u;
      g.arc(sx, sy, r, 0.6, 5.4);
      g.stroke();
    }
    g.globalAlpha = 1;
  };

  if (!level) {
    // the box he starts in
    shape(g, [[-66, -78], [-88, -104], [-30, -98], [-12, -80]], '#D9B384', frame, 10);
    shape(g, [[-8, -80], [18, -106], [70, -96], [58, -78]], '#D9B384', frame, 14);
    shape(g, [[-66, 6], [-68, -80], [60, -78], [58, 6]], '#E6C598', frame, 18);
    shape(g, [[8, 6], [6, -50], [40, -50], [41, 6]], '#3A2F2A', frame, 24, { lw: 4, edge: false });
    // a scarf for a curtain
    g.fillStyle = YELLOW;
    g.beginPath();
    g.moveTo(6, -51);
    g.quadraticCurveTo(14 + Math.sin(t * 1.4) * 2, -30, 6 + Math.sin(t * 1.4) * 4, -14);
    g.lineTo(18 + Math.sin(t * 1.4) * 4, -12);
    g.quadraticCurveTo(24, -34, 24, -51);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.fillStyle = INK;
    g.font = '25px "Gochi Hand", cursive';
    g.textAlign = 'center';
    g.save();
    g.translate(-30, -32);
    g.rotate(-0.08);
    g.fillText('HOME', 0, 0);
    g.restore();
    g.strokeStyle = 'rgba(120,84,44,.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-64, -58);
    g.lineTo(-4, -57);
    g.stroke();
    g.restore();
    return;
  }

  const roof = '#F0986E',
    wall = '#FFF1D8';
  if (level >= 4) {
    // the tower, behind
    shape(g, [[-74, 0], [-78, -176], [-34, -178], [-32, 0]], '#E9DFF7', frame, 60);
    shape(g, [[-86, -174], [-56, -236], [-24, -176]], '#B79CF5', frame, 64);
    win(-56, -146, 11, 68);
    const f = Math.sin(t * 3) * 4;
    shape(g, [[-56, -236], [-56, -268]], null, frame, 70, { open: true, lw: 4 });
    shape(g, [[-55, -268], [-26, -262 + f], [-55, -250]], YELLOW, frame, 72, { lw: 3.4 });
  }
  if (level >= 2) {
    // the chimney leans
    const h = level >= 3 ? -84 : 0;
    shape(g, [[26, -104 + h], [22, -150 + h], [44, -152 + h], [46, -92 + h]], '#C79573', frame, 80);
    smoke(33, -152 + h);
  }
  if (level >= 3) {
    shape(g, [[-40, -86], [-44, -160], [52, -156], [48, -86]], '#DDEFD9', frame, 90);
    shape(g, [[-60, -152], [4, -206], [68, -150]], roof, frame, 94);
    win(2, -122, 13, 98);
    if (level >= 5) {
      shape(g, [[-20, -196], [-28, -236], [-10, -216], [4, -244], [18, -216], [36, -236], [28, -196]], YELLOW, frame, 102, { lw: 4 });
    }
  }
  shape(g, [[-62, 6], [-66, -84], [62, -82], [60, 6]], wall, frame, 30);
  shape(g, level >= 3 ? [[-82, -78], [-66, -100], [66, -98], [80, -76]] : [[-86, -78], [-4, -138], [82, -76]], roof, frame, 34);
  // roof tiles, a few scallops
  g.strokeStyle = 'rgba(120,50,30,.45)';
  g.lineWidth = 2.4;
  for (let k = 0; k < 5; k++) g.beginPath(), g.arc(-44 + k * 22, -86, 9, 0.2, Math.PI - 0.2), g.stroke();
  // the door is yellow: it is what this is all for
  shape(g, [[6, 6], [5, -42], [12, -56], [26, -60], [38, -55], [44, -42], [43, 6]], YELLOW, frame, 40, { lw: 4.4, edge: false });
  g.fillStyle = INK;
  g.beginPath();
  g.arc(36, -24, 3, 0, 7);
  g.fill();
  win(-32, -44, 15, 46);
  if (level >= 2) {
    shape(g, [[-50, -24], [-14, -24], [-18, -14], [-46, -14]], '#C79573', frame, 50, { lw: 3.4, edge: false });
    for (let k = 0; k < 3; k++) {
      g.fillStyle = ['#FF8FB1', '#B79CF5', '#FF8FB1'][k];
      g.beginPath();
      g.arc(-43 + k * 11, -29 - (k % 2) * 3 + Math.sin(t * 2 + k), 4.6, 0, 7);
      g.fill();
    }
  }
  g.restore();
}

/** The letterbox: its flag is up while there is post. */
export function drawLetterbox(g: Ctx, x: number, y: number, post: boolean, t: number, frame: number) {
  g.save();
  g.translate(x, y);
  if (post) g.rotate(Math.sin(t * 9) * 0.05 * Math.max(0, Math.sin(t * 1.6)));
  shape(g, [[0, 4], [1, -44]], null, frame, 120, { open: true, lw: 7 });
  const flag = post ? -1.5 : 0;
  g.save();
  g.translate(17, -58);
  g.rotate(flag);
  shape(g, [[0, 0], [22, 0], [22, -9], [11, -9], [11, -3]], YELLOW, frame, 130, { lw: 3 });
  g.restore();
  shape(g, [[-22, -44], [-23, -66], [-14, -78], [14, -78], [24, -66], [23, -44]], '#8CC4F8', frame, 124);
  shape(g, [[-12, -62], [10, -62]], null, frame, 128, { open: true, lw: 4, edge: false });
  if (post) {
    shape(g, [[-10, -62], [-14, -84], [10, -88], [12, -62]], '#FFFDF6', frame, 134, { lw: 3, edge: false });
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-13, -83);
    g.lineTo(-1, -73);
    g.lineTo(10, -87);
    g.stroke();
  }
  g.restore();
}

/** The hill behind the house, with grass along its back. */
export function drawHill(g: Ctx, x0: number, x1: number, bottom: number, y: (x: number) => number, near: string, dark: string, t: number) {
  const a = Math.floor(x0 / 12) * 12;
  const path = new Path2D();
  path.moveTo(a, bottom);
  for (let x = a; x <= x1 + 12; x += 12) path.lineTo(x, y(x));
  path.lineTo(x1 + 12, bottom);
  path.closePath();
  const fill = mix(near, dark, 0.13);
  g.fillStyle = fill;
  g.fill(path);
  // pigment gathers along the edge, as in the hills further off
  g.save();
  g.clip(path);
  g.strokeStyle = mix(near, dark, 0.34);
  for (const [w, o] of [[46, 0.12], [20, 0.2], [7, 0.5]] as const) (g.lineWidth = w), (g.globalAlpha = o), g.stroke(path);
  g.restore();
  g.strokeStyle = mix(near, dark, 0.45);
  g.lineCap = 'round';
  g.lineWidth = 2.6;
  g.beginPath();
  for (let k = Math.ceil(x0 / 23); k * 23 < x1; k++) {
    const h = Math.sin(k * 12.9898) * 43758.5453;
    const r = h - Math.floor(h);
    if (r < 0.45) continue;
    const x = k * 23 + r * 12;
    const lean = Math.sin(t * 1.5 + x * 0.013) * 2.4;
    for (const d of [-4, 0, 4]) g.moveTo(x + d, y(x) + 3), g.quadraticCurveTo(x + d, y(x) - 5, x + d * 1.7 + lean, y(x) - 7 - 8 * r);
  }
  g.stroke();
}

/** The washing line: two sticks, a sock, his other scarf, and whoever is drying. */
export function drawWashing(g: Ctx, x0: number, x1: number, at: (x: number) => number, foot: (x: number) => number, pins: { x: number; y: number }[], t: number, frame: number) {
  for (const x of [x0, x1]) shape(g, [[x + (x === x0 ? 5 : -5), foot(x) + 8], [x, at(x) - 12]], null, frame, 300 + (x === x0 ? 0 : 5), { open: true, lw: 7 });
  const pts: P2[] = [];
  const path = new Path2D();
  const all = [{ x: x0, y: at(x0) }, ...pins.slice().sort((a, b) => a.x - b.x), { x: x1, y: at(x1) }];
  all.forEach((q, k) => {
    pts.push([q.x, q.y]);
    if (!k) return path.moveTo(q.x, q.y);
    const p = all[k - 1];
    path.quadraticCurveTo((p.x + q.x) / 2, (p.y + q.y) / 2 + (pins.length ? 3 : 24), q.x, q.y);
  });
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = '#FFFFFF';
  g.lineWidth = 7;
  g.stroke(path);
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke(path);
  const blow = Math.sin(t * 1.3) * 0.12 + Math.sin(t * 2.9) * 0.05;
  const hang = (x: number, f: () => void) => {
    if (pins.some((p) => Math.abs(p.x - x) < 26)) return;
    g.save();
    g.translate(x, at(x) + (pins.length ? 0 : 6));
    g.rotate(blow + Math.sin(t * 1.7 + x) * 0.05);
    f();
    peg(g, 0, 0);
    g.restore();
  };
  hang(x0 + 26, () => {
    // one sock. there was never another
    shape(g, [[-7, 0], [8, 0], [9, 26], [22, 33], [20, 42], [2, 42], [-7, 32]], '#FFFDF6', frame, 320, { lw: 3.6 });
    shape(g, [[-7, 8], [8, 8]], null, frame, 324, { open: true, lw: 3, edge: false });
  });
  hang(x1 - 26, () => shape(g, [[-9, 0], [9, 0], [13, 24], [8, 46], [-1, 44], [-7, 50], [-12, 26]], YELLOW, frame, 330, { lw: 3.6 }));
}

/** A clothes peg at (x, y). */
export function peg(g: Ctx, x: number, y: number) {
  g.lineCap = 'round';
  for (const [c, w] of [['#FFFFFF', 13], [INK, 9], ['#E6C598', 4]] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y - 9);
    g.lineTo(x, y + 9);
    g.stroke();
  }
}

/** Bunting and lamps over the band. */
export function drawBunting(g: Ctx, x0: number, x1: number, y: number, t: number, beat: number, on: number) {
  if (on <= 0) return;
  g.save();
  g.globalAlpha = Math.min(1, on);
  g.translate(0, (1 - on) * -80);
  const n = Math.max(6, Math.round((x1 - x0) / 46));
  const sag = (u: number) => 34 * 4 * u * (1 - u) * (1 + 0.04 * Math.sin(t * 1.3));
  g.strokeStyle = '#FFFFFF';
  g.lineWidth = 6;
  for (const w of [6, 3]) {
    g.beginPath();
    g.lineWidth = w;
    g.strokeStyle = w === 6 ? '#FFFFFF' : INK;
    for (let k = 0; k <= 24; k++) g.lineTo(x0 + ((x1 - x0) * k) / 24, y + sag(k / 24));
    g.stroke();
  }
  const cols = ['#FF8FB1', '#8CC4F8', '#F2C230', '#86DCC1', '#B79CF5', '#FFA365'];
  for (let k = 0; k < n; k++) {
    const u = (k + 0.5) / n;
    const x = x0 + (x1 - x0) * u,
      yy = y + sag(u);
    const swing = Math.sin(t * 2.2 + k) * 0.12 + 0.1 * Math.sin(beat * Math.PI + k);
    g.save();
    g.translate(x, yy);
    g.rotate(swing);
    g.beginPath();
    g.moveTo(-14, 0);
    g.lineTo(14, 1);
    g.lineTo(0, 30);
    g.closePath();
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = 7;
    g.lineJoin = 'round';
    g.stroke();
    g.fillStyle = cols[k % cols.length];
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.stroke();
    g.restore();
  }
  g.restore();
}
