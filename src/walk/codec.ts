// A drawing as a short string: for the save file (fine) and for links (coarse; a whole creature
// is about 160 characters). Points are thinned, snapped to a grid and stored as small steps.
export type Pt = { x: number; y: number };

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const BACK = new Map([...ABC].map((c, i) => [c, i]));

export function toText(b: number[]): string {
  let s = '';
  for (let i = 0; i < b.length; i += 3) {
    const v = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    s += ABC[v >> 18] + ABC[(v >> 12) & 63] + (i + 1 < b.length ? ABC[(v >> 6) & 63] : '') + (i + 2 < b.length ? ABC[v & 63] : '');
  }
  return s;
}

export function toBytes(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const v = [0, 1, 2, 3].map((k) => BACK.get(s[i + k]) ?? 0);
    const n = (v[0] << 18) | (v[1] << 12) | (v[2] << 6) | v[3];
    out.push(n >> 16);
    if (i + 2 < s.length) out.push((n >> 8) & 255);
    if (i + 3 < s.length) out.push(n & 255);
  }
  return out;
}

/** Fewer points for the same line (Ramer-Douglas-Peucker). */
export function thin(p: readonly Pt[], eps: number): Pt[] {
  if (p.length < 3) return p.slice();
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const stack: [number, number][] = [[0, p.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const dx = p[b].x - p[a].x,
      dy = p[b].y - p[a].y;
    const L = Math.hypot(dx, dy);
    let far = -1,
      fd = eps;
    for (let k = a + 1; k < b; k++) {
      const d = L < 1e-6 ? Math.hypot(p[k].x - p[a].x, p[k].y - p[a].y) : Math.abs((p[k].x - p[a].x) * dy - (p[k].y - p[a].y) * dx) / L;
      if (d > fd) (fd = d), (far = k);
    }
    if (far > 0) (keep[far] = 1), stack.push([a, far], [far, b]);
  }
  return p.filter((_, k) => keep[k]);
}

const MAX_STROKES = 60;
const MAX_POINTS = 4000;

const varint = (b: number[], v: number) => {
  let u = v < 0 ? -v * 2 - 1 : v * 2;
  while (u > 127) b.push((u & 127) | 128), (u >>= 7);
  b.push(u);
};

/** `unit`: px per grid step. Steps up to 7 units pack into one byte, longer ones take three. */
export function packStrokes(strokes: readonly (readonly Pt[])[], unit = 2, eps = 1): number[] {
  const b: number[] = [unit];
  const S = strokes.slice(0, MAX_STROKES);
  varint(b, S.length);
  let px = 0,
    py = 0;
  for (const s of S) {
    const q: [number, number][] = [];
    for (const p of thin(s, eps)) {
      const x = Math.round(p.x / unit),
        y = Math.round(p.y / unit);
      const l = q[q.length - 1];
      if (!l || l[0] !== x || l[1] !== y) q.push([x, y]);
    }
    if (q.length === 1) q.push([q[0][0] + 1, q[0][1]]);
    varint(b, q.length);
    varint(b, q[0][0] - px);
    varint(b, q[0][1] - py);
    [px, py] = q[0];
    for (let k = 1; k < q.length; k++) {
      let dx = q[k][0] - px,
        dy = q[k][1] - py;
      if (Math.abs(dx) <= 7 && Math.abs(dy) <= 7) b.push(((dx + 8) << 4) | (dy + 8));
      else {
        dx = Math.max(-127, Math.min(127, dx));
        dy = Math.max(-127, Math.min(127, dy));
        b.push(0, dx & 255, dy & 255);
      }
      px += dx;
      py += dy;
    }
  }
  return b;
}

/** Reads what packStrokes wrote, from `at`. Never trusts the input: a link can hold anything. */
export function unpackStrokes(b: readonly number[], at = 0): { strokes: Pt[][]; next: number } | null {
  let i = at;
  const byte = () => (i < b.length ? b[i++] : NaN);
  const int = () => {
    let u = 0,
      sh = 0,
      v = 0;
    do {
      v = byte();
      if (isNaN(v) || sh > 21) return NaN;
      u |= (v & 127) << sh;
      sh += 7;
    } while (v & 128);
    return u & 1 ? -((u + 1) >> 1) : u >> 1;
  };
  const s8 = (v: number) => (v > 127 ? v - 256 : v);
  const unit = byte();
  const n = int();
  if (!(unit > 0 && unit < 9) || !(n > 0 && n <= MAX_STROKES)) return null;
  const strokes: Pt[][] = [];
  let x = 0,
    y = 0,
    total = 0;
  for (let k = 0; k < n; k++) {
    const m = int();
    if (!(m > 0) || (total += m) > MAX_POINTS) return null;
    x += int();
    y += int();
    const s = [{ x: x * unit, y: y * unit }];
    for (let q = 1; q < m; q++) {
      const v = byte();
      if (v === 0) (x += s8(byte())), (y += s8(byte()));
      else (x += (v >> 4) - 8), (y += (v & 15) - 8);
      if (isNaN(x) || isNaN(y)) return null;
      s.push({ x: x * unit, y: y * unit });
    }
    strokes.push(s);
  }
  if (strokes.some((s) => s.some((p) => Math.abs(p.x) > 6000 || Math.abs(p.y) > 6000 || isNaN(p.x + p.y)))) return null;
  return { strokes, next: i };
}

export const strokesText = (s: readonly (readonly Pt[])[], unit = 2, eps = 1) => toText(packStrokes(s, unit, eps));
export const textStrokes = (t: string): Pt[][] => unpackStrokes(toBytes(t))?.strokes ?? [];
