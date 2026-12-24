// Reads a drawing the way a person would (design.md §4), before any physics:
//   - which strokes belong together (one creature), touching or not,
//   - which areas are closed ("rooms": they fill with colour and can be a head),
//   - which strokes are only marks inside a body (eyes, mouth, spots, windows),
//   - and where the face is, with the eyes and mouth the player drew.
// Geometry only, and deterministic: an integer raster, no clock, no randomness.
import { READ } from '../tuning';
import * as F from './fmath';
import { Pt, bounds, centroidOf, pathLength, pointInPoly, rdp, resample } from './geom';

export interface Room {
  /** outline in drawing coordinates, in order */
  poly: Pt[];
  area: number;
  cx: number;
  cy: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** the roomiest spot, leaning upward: where a face goes when none was drawn; and its radius */
  fx: number;
  fy: number;
  fr: number;
}

export interface DrawnEye {
  x: number;
  y: number;
  /** half extents of what was drawn */
  rx: number;
  ry: number;
  /** a ring is drawn around the pupil by the game; a dot becomes the pupil */
  kind: 'ring' | 'dot';
  strokes: number[];
}

export interface DrawnMouth {
  x: number;
  y: number;
  w: number;
  h: number;
  /** drawn as a closed shape: an open mouth */
  open: boolean;
  /** -1 frown … 1 smile, from the drawn curve */
  curve: number;
  strokes: number[];
}

export interface FaceRead {
  /** index into Group.rooms, -1 when the face sits on a line */
  room: number;
  eyes: DrawnEye[];
  mouth: DrawnMouth | null;
}

export interface Group {
  /** strokes that make up the body (indices into the drawing) */
  body: number[];
  /** strokes drawn inside the body: they ride on it and have no physics */
  marks: { stroke: number; room: number }[];
  rooms: Room[];
  face: FaceRead;
}

interface Info {
  pts: Pt[];
  len: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  size: number;
  closed: boolean;
}

const sq = (x: number) => x * x;

function info(raw: readonly Pt[]): Info {
  const pts = raw.length > 1 ? resample(raw, READ.sample) : [{ x: raw[0].x, y: raw[0].y }];
  if (pts.length < 2) pts.push({ x: pts[0].x + 0.5, y: pts[0].y });
  const b = bounds(pts);
  const len = pathLength(pts);
  let cx = 0,
    cy = 0;
  for (const p of pts) (cx += p.x), (cy += p.y);
  const gap = Math.sqrt(sq(pts[0].x - pts[pts.length - 1].x) + sq(pts[0].y - pts[pts.length - 1].y));
  return {
    pts,
    len,
    x0: b.minX,
    y0: b.minY,
    x1: b.maxX,
    y1: b.maxY,
    cx: cx / pts.length,
    cy: cy / pts.length,
    size: Math.max(b.maxX - b.minX, b.maxY - b.minY),
    closed: len > 12 && gap < Math.max(8, 0.2 * len),
  };
}

class Sets {
  p: number[];
  constructor(n: number) {
    this.p = Array.from({ length: n }, (_, i) => i);
  }
  find(x: number): number {
    while (this.p[x] !== x) x = this.p[x] = this.p[this.p[x]];
    return x;
  }
  join(a: number, b: number) {
    const ra = this.find(a),
      rb = this.find(b);
    if (ra !== rb) this.p[Math.max(ra, rb)] = Math.min(ra, rb);
  }
}

function minGap2(a: Info, b: Info, stop: number): number {
  // boxes further apart than the limit can't be near
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1),
    dy = Math.max(0, a.y0 - b.y1, b.y0 - a.y1);
  if (dx * dx + dy * dy > stop) return Infinity;
  let best = Infinity;
  for (const p of a.pts)
    for (const q of b.pts) {
      const d = sq(p.x - q.x) + sq(p.y - q.y);
      if (d < best) best = d;
    }
  return best;
}

/** Split a drawing into creatures and read each one. */
export function readDrawing(strokes: readonly (readonly Pt[])[]): Group[] {
  const S = strokes.map(info);
  const n = S.length;
  if (!n) return [];
  const sets = new Sets(n);
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++) {
      const A = S[a],
        B = S[b];
      const big = Math.max(A.size, B.size);
      const reach = Math.min(READ.gapMax, Math.max(READ.gapMin, READ.gapFrac * big));
      const outer = A.size >= B.size ? A : B,
        inner = outer === A ? B : A;
      const inside = inner.x0 >= outer.x0 && inner.x1 <= outer.x1 && inner.y0 >= outer.y0 && inner.y1 <= outer.y1;
      if (inside || minGap2(A, B, reach * reach) <= reach * reach) sets.join(a, b);
    }
  // a face without a circle hangs together however far its eyes float
  const every = S.map((_, i) => i);
  if (smileOf(S, every) >= 0) for (let i = 1; i < n; i++) sets.join(0, i);
  const byRoot = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const r = sets.find(i);
    const g = byRoot.get(r);
    if (g) g.push(i);
    else byRoot.set(r, [i]);
  }
  return [...byRoot.values()].map((ids) => readGroup(S, ids));
}

// ------------------------------------------------------------------- raster

class Grid {
  cell: number;
  x0: number;
  y0: number;
  w: number;
  h: number;
  constructor(S: Info[], ids: number[]) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const i of ids) {
      x0 = Math.min(x0, S[i].x0);
      y0 = Math.min(y0, S[i].y0);
      x1 = Math.max(x1, S[i].x1);
      y1 = Math.max(y1, S[i].y1);
    }
    const size = Math.max(x1 - x0, y1 - y0, 20);
    this.cell = Math.max(READ.cellMin, size / READ.cells);
    const pad = this.cell * (READ.closeCells + 3);
    this.x0 = x0 - pad;
    this.y0 = y0 - pad;
    this.w = Math.ceil((x1 - x0 + 2 * pad) / this.cell) + 1;
    this.h = Math.ceil((y1 - y0 + 2 * pad) / this.cell) + 1;
  }
  cx(x: number) {
    return Math.floor((x - this.x0) / this.cell);
  }
  cy(y: number) {
    return Math.floor((y - this.y0) / this.cell);
  }
  /** Mark the cells a stroke passes through. */
  walls(S: Info[], ids: number[]): Uint8Array {
    const g = new Uint8Array(this.w * this.h);
    const step = this.cell * 0.5;
    for (const i of ids) {
      const p = S[i].pts;
      for (let k = 1; k < p.length; k++) {
        const dx = p[k].x - p[k - 1].x,
          dy = p[k].y - p[k - 1].y;
        const m = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy) / step));
        for (let q = 0; q <= m; q++) g[this.cy(p[k - 1].y + (dy * q) / m) * this.w + this.cx(p[k - 1].x + (dx * q) / m)] = 1;
      }
    }
    return g;
  }
  /** Chamfer distance to the nearest set cell, in cells. */
  dist(src: Uint8Array): Float32Array {
    const { w, h } = this;
    const d = new Float32Array(w * h).fill(1e6);
    const D = 1.4142135;
    for (let i = 0; i < d.length; i++) if (src[i]) d[i] = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        let v = d[i];
        if (x > 0) v = Math.min(v, d[i - 1] + 1);
        if (y > 0) {
          v = Math.min(v, d[i - w] + 1);
          if (x > 0) v = Math.min(v, d[i - w - 1] + D);
          if (x < w - 1) v = Math.min(v, d[i - w + 1] + D);
        }
        d[i] = v;
      }
    for (let y = h - 1; y >= 0; y--)
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        let v = d[i];
        if (x < w - 1) v = Math.min(v, d[i + 1] + 1);
        if (y < h - 1) {
          v = Math.min(v, d[i + w] + 1);
          if (x < w - 1) v = Math.min(v, d[i + w + 1] + D);
          if (x > 0) v = Math.min(v, d[i + w - 1] + D);
        }
        d[i] = v;
      }
    return d;
  }
  /** Label 4-connected areas of cells where free(i); returns labels (0 = not free) and sizes. */
  label(free: (i: number) => boolean): { lab: Int32Array; size: number[]; border: boolean[] } {
    const { w, h } = this;
    const lab = new Int32Array(w * h);
    const size = [0],
      border = [false];
    const stack: number[] = [];
    for (let s = 0; s < lab.length; s++) {
      if (lab[s] || !free(s)) continue;
      const id = size.length;
      let n = 0,
        edge = false;
      stack.push(s);
      lab[s] = id;
      while (stack.length) {
        const i = stack.pop()!;
        n++;
        const x = i % w,
          y = (i - x) / w;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
        if (x > 0 && !lab[i - 1] && free(i - 1)) (lab[i - 1] = id), stack.push(i - 1);
        if (x < w - 1 && !lab[i + 1] && free(i + 1)) (lab[i + 1] = id), stack.push(i + 1);
        if (y > 0 && !lab[i - w] && free(i - w)) (lab[i - w] = id), stack.push(i - w);
        if (y < h - 1 && !lab[i + w] && free(i + w)) (lab[i + w] = id), stack.push(i + w);
      }
      size.push(n);
      border.push(edge);
    }
    return { lab, size, border };
  }
}

/**
 * The closed areas of a drawing. People rarely close a shape exactly, so the walls are
 * thickened step by step: a gap closes once the thickness covers it. An area that is mostly
 * bounded by such gaps (the space between two legs) is not a room.
 */
function findRooms(G: Grid, walls: Uint8Array): { mask: Int32Array; rooms: Room[] } {
  const { w, h, cell } = G;
  const mask = new Int32Array(w * h); // 0 = none, k + 1 = room k
  const D = G.dist(walls);
  const rooms: Room[] = [];
  const minCells = Math.max(READ.roomMinCells, (READ.roomMinArea / (cell * cell)) | 0);
  for (const r of READ.closeLevels) {
    if (r > READ.closeCells) break;
    const { lab, size, border } = G.label((i) => D[i] > r && !mask[i]);
    for (let id = 1; id < size.length; id++) {
      if (border[id]) continue;
      if (size[id] < Math.max(3, minCells - r * 4)) continue;
      // grow back to the drawn line: cells whose nearest wall is closer than the thickness
      const cells: number[] = [];
      for (let i = 0; i < lab.length; i++) if (lab[i] === id) cells.push(i);
      const inRoom = new Uint8Array(w * h);
      for (const i of cells) inRoom[i] = 1;
      let front = cells.slice();
      for (let k = 0; k < Math.ceil(r); k++) {
        const nx: number[] = [];
        for (const i of front)
          for (const j of [i - 1, i + 1, i - w, i + w]) {
            if (inRoom[j] || mask[j] || walls[j]) continue;
            inRoom[j] = 1;
            nx.push(j);
          }
        front = nx;
      }
      // how much of its edge is open air rather than ink?
      let edge = 0,
        open = 0;
      for (let i = 0; i < inRoom.length; i++) {
        if (!inRoom[i]) continue;
        for (const j of [i - 1, i + 1, i - w, i + w])
          if (!inRoom[j]) {
            edge++;
            if (!walls[j] && !mask[j] && D[j] > 1.5) open++;
          }
      }
      if (open > READ.openFrac * edge) continue;
      const k = rooms.length + 1;
      let area = 0,
        sx = 0,
        sy = 0,
        x0 = w,
        y0 = h,
        x1 = 0,
        y1 = 0;
      for (let i = 0; i < inRoom.length; i++) {
        if (!inRoom[i]) continue;
        mask[i] = k;
        const x = i % w,
          y = (i - x) / w;
        area++;
        sx += x;
        sy += y;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      const poly = contour(G, inRoom);
      if (poly.length < 4) {
        for (let i = 0; i < mask.length; i++) if (mask[i] === k) mask[i] = 0;
        continue;
      }
      const spot = roomiest(G, inRoom, y0, y1);
      rooms.push({
        ...spot,
        poly,
        area: area * cell * cell,
        cx: G.x0 + (sx / area + 0.5) * cell,
        cy: G.y0 + (sy / area + 0.5) * cell,
        x0: G.x0 + x0 * cell,
        y0: G.y0 + y0 * cell,
        x1: G.x0 + (x1 + 1) * cell,
        y1: G.y0 + (y1 + 1) * cell,
      });
    }
  }
  return { mask, rooms };
}

/** An animal drawn as one outline has its head as a smaller bulge above the big one, past a
 *  narrower neck. Returns the cell at its middle, or -1. */
function bulge(G: Grid, m: Uint8Array, d: Float32Array, max: number, y0: number, y1: number): number {
  const { w } = G;
  const peaks: number[] = [];
  for (let i = 0; i < d.length; i++) {
    if (!m[i] || d[i] < READ.bulgeMin * max) continue;
    if (d[i] >= d[i - 1] && d[i] >= d[i + 1] && d[i] >= d[i - w] && d[i] >= d[i + w] && d[i] >= d[i - w - 1] && d[i] >= d[i - w + 1] && d[i] >= d[i + w - 1] && d[i] >= d[i + w + 1]) peaks.push(i);
  }
  peaks.sort((a, b) => d[b] - d[a] || a - b);
  const kept: number[] = [];
  for (const p of peaks) {
    const px = p % w,
      py = (p / w) | 0;
    const apart = kept.every((q) => {
      const dx = (q % w) - px,
        dy = ((q / w) | 0) - py;
      const n = Math.ceil(Math.sqrt(dx * dx + dy * dy));
      let lo = Infinity;
      for (let k = 1; k < n; k++) lo = Math.min(lo, d[Math.round(py + (dy * k) / n) * w + Math.round(px + (dx * k) / n)]);
      return lo < READ.neck * d[p];
    });
    if (apart) kept.push(p);
    if (kept.length > 9) break;
  }
  if (kept.length < 2) return -1;
  const H = Math.max(1, y1 - y0),
    my = (kept[0] / w) | 0;
  let best = -1,
    bs = 0;
  for (const p of kept.slice(1)) {
    const up = (my - ((p / w) | 0)) / H;
    if (up < 0.12) continue;
    const s = up + (0.9 * d[p]) / max;
    if (s > bs) (bs = s), (best = p);
  }
  return best;
}

/** The middle of the biggest circle that fits, preferring the upper part (a head, not a belly). */
function roomiest(G: Grid, m: Uint8Array, y0: number, y1: number): { fx: number; fy: number; fr: number } {
  const out = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) out[i] = m[i] ? 0 : 1;
  const d = G.dist(out);
  let max = 0;
  for (let i = 0; i < d.length; i++) if (m[i] && d[i] > max) max = d[i];
  const head = bulge(G, m, d, max, y0, y1);
  if (head >= 0) return { fx: G.x0 + ((head % G.w) + 0.5) * G.cell, fy: G.y0 + (((head / G.w) | 0) + 0.5) * G.cell, fr: d[head] * G.cell };
  let sx = 0,
    sy = 0,
    sw = 0,
    best = -1;
  const score = (i: number) => d[i] / max - READ.faceUp * ((((i / G.w) | 0) - y0) / Math.max(1, y1 - y0));
  for (let i = 0; i < d.length; i++) if (m[i] && (best < 0 || score(i) > score(best))) best = i;
  // average the near-best cells, so a round head gets its true middle
  const top = score(best);
  const bx = best % G.w,
    by = (best / G.w) | 0;
  for (let i = 0; i < d.length; i++) {
    if (!m[i]) continue;
    const x = i % G.w,
      y = (i / G.w) | 0;
    if (score(i) < top - 0.06 || sq(x - bx) + sq(y - by) > sq(d[best])) continue;
    sx += x;
    sy += y;
    sw++;
  }
  return { fx: G.x0 + (sx / sw + 0.5) * G.cell, fy: G.y0 + (sy / sw + 0.5) * G.cell, fr: d[best] * G.cell };
}

/** Outer outline of a cell mask, pushed out half a cell so colour reaches under the line. */
function contour(G: Grid, m: Uint8Array): Pt[] {
  const { w, h, cell } = G;
  let start = -1;
  for (let i = 0; i < m.length; i++)
    if (m[i]) {
      start = i;
      break;
    }
  if (start < 0) return [];
  // walk the cell edges clockwise, keeping the area on the right
  let x = start % w,
    y = (start - x) / w;
  const sx = x,
    sy = y;
  let dir = 0; // 0 right, 1 down, 2 left, 3 up (moving along grid corners)
  const at = (cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < w && cy < h && m[cy * w + cx] === 1;
  const out: Pt[] = [];
  const DX = [1, 0, -1, 0],
    DY = [0, 1, 0, -1];
  for (let guard = 0; guard < w * h * 4; guard++) {
    out.push({ x, y });
    x += DX[dir];
    y += DY[dir];
    // cells ahead of this corner: to the right and to the left of the direction of travel
    const ahead = (d: number, right: boolean): boolean => {
      // corner (x,y) touches cells (x-1..x, y-1..y)
      if (d === 0) return right ? at(x, y) : at(x, y - 1);
      if (d === 1) return right ? at(x - 1, y) : at(x, y);
      if (d === 2) return right ? at(x - 1, y - 1) : at(x - 1, y);
      return right ? at(x, y - 1) : at(x - 1, y - 1);
    };
    if (ahead(dir, false)) dir = (dir + 3) % 4;
    else if (!ahead(dir, true)) dir = (dir + 1) % 4;
    if (x === sx && y === sy) break;
  }
  // smooth the stair-steps, then thin
  const N = out.length;
  const sm: Pt[] = [];
  for (let i = 0; i < N; i++) {
    let ax = 0,
      ay = 0;
    for (let k = -2; k <= 2; k++) {
      const p = out[(i + k + N) % N];
      ax += p.x;
      ay += p.y;
    }
    sm.push({ x: G.x0 + (ax / 5) * cell, y: G.y0 + (ay / 5) * cell });
  }
  const keep = rdp([...sm, sm[0]], cell * 0.35);
  return keep.slice(0, -1).map((i) => sm[i % N]);
}

// -------------------------------------------------------------------- group

function readGroup(S: Info[], ids: number[]): Group {
  const G = new Grid(S, ids);
  const all = G.walls(S, ids);
  const first = findRooms(G, all);
  // strokes the outside can reach are the body; the rest were drawn inside it
  const { mask } = first;
  const wallsAndRooms = new Uint8Array(all.length);
  for (let i = 0; i < all.length; i++) wallsAndRooms[i] = all[i] || mask[i] ? 1 : 0;
  const { lab, border } = G.label((i) => !wallsAndRooms[i]);
  const outside = new Uint8Array(all.length);
  for (let i = 0; i < lab.length; i++) if (lab[i] && border[lab[i]]) outside[i] = 1;
  const dOut = G.dist(outside);
  let body: number[] = [];
  let inner: number[] = [];
  let maxSize = 0;
  for (const i of ids) maxSize = Math.max(maxSize, S[i].size);
  for (const i of ids) {
    let near = 0;
    for (const p of S[i].pts) if (dOut[G.cy(p.y) * G.w + G.cx(p.x)] <= READ.touchCells) near++;
    if (near / S[i].pts.length > READ.touchFrac) body.push(i);
    else inner.push(i);
  }
  if (!body.length) {
    body = ids.slice();
    inner = [];
  }
  // the body's own rooms, without the marks punching holes in them
  const { mask: bm, rooms } = inner.length ? findRooms(G, G.walls(S, body)) : first;
  const roomOf = (i: number): number => {
    const votes = new Map<number, number>();
    for (const p of S[i].pts) {
      const r = bm[G.cy(p.y) * G.w + G.cx(p.x)];
      if (r) votes.set(r, (votes.get(r) ?? 0) + 1);
    }
    let best = 0,
      bn = 0;
    for (const [r, k] of votes) if (k > bn) (best = r), (bn = k);
    return bn >= 0.5 * S[i].pts.length ? best - 1 : -1;
  };
  const marks: { stroke: number; room: number }[] = [];
  for (const i of inner) {
    const room = roomOf(i);
    // a long stroke braced across the inside is part of the frame (a house's cross wall)
    if (room < 0 || (S[i].size > READ.frameFrac * maxSize && !S[i].closed && touchesBothEnds(S, i, body))) body.push(i);
    else marks.push({ stroke: i, room });
  }
  body.sort((a, b) => a - b);
  // outlines that never quite close (a head like a "C", a dog drawn in one breath)
  bareFace(S, ids, body, marks, rooms);
  looseRooms(S, ids, body, marks, rooms, maxSize);
  bridgedRooms(G, S, ids, body, marks, rooms);
  marks.sort((a, b) => a.stroke - b.stroke);
  const face = findFace(S, rooms, marks, body);
  return { body, marks, rooms, face };
}

function touchesBothEnds(S: Info[], i: number, others: number[]): boolean {
  const p = S[i].pts;
  const near = (q: Pt) => {
    for (const j of others) for (const o of S[j].pts) if (sq(o.x - q.x) + sq(o.y - q.y) < sq(READ.braceTouch)) return true;
    return false;
  };
  return near(p[0]) && near(p[p.length - 1]);
}

/** One long stroke whose ends nearly meet still reads as a shape: close it with a straight line. */
function looseRooms(S: Info[], ids: number[], body: number[], marks: { stroke: number; room: number }[], rooms: Room[], maxSize: number) {
  for (const i of body.slice()) {
    const B = S[i];
    if (B.size < READ.looseMin * maxSize) continue;
    const w = B.x1 - B.x0,
      h = B.y1 - B.y0;
    if (Math.min(w, h) < 0.3 * Math.max(w, h)) continue;
    const gap = Math.sqrt(sq(B.pts[0].x - B.pts[B.pts.length - 1].x) + sq(B.pts[0].y - B.pts[B.pts.length - 1].y));
    if (gap > READ.looseGap * B.len || gap > 0.9 * B.size) continue;
    const poly = B.pts.filter((_, k) => k % 2 === 0).map((p) => ({ x: p.x, y: p.y }));
    let a2 = 0;
    for (let k = 0; k < poly.length; k++) {
      const p = poly[k],
        q = poly[(k + 1) % poly.length];
      a2 += p.x * q.y - q.x * p.y;
    }
    const area = Math.abs(a2) / 2;
    if (area < 0.3 * w * h || area < READ.roomMinArea * 2) continue;
    const c = centroidOf(poly);
    if (rooms.some((r) => (pointInPoly(r.cx, r.cy, poly) && r.area > 0.15 * area) || pointInPoly(c.x, c.y, r.poly))) continue;
    const k = rooms.length;
    rooms.push({ poly, area, fx: c.x, fy: c.y, fr: 0.42 * Math.min(w, h), cx: c.x, cy: c.y, x0: B.x0, y0: B.y0, x1: B.x1, y1: B.y1 });
    for (const j of ids) {
      if (j === i || S[j].size > 0.5 * B.size) continue;
      const at = body.indexOf(j);
      if (at < 0 || !S[j].pts.every((p) => pointInPoly(p.x, p.y, poly))) continue;
      body.splice(at, 1);
      marks.push({ stroke: j, room: k });
    }
  }
}

/** Two dots over a smile and no circle around them: which stroke is the smile, or -1. */
function smileOf(S: Info[], ids: readonly number[]): number {
  if (ids.length < 3 || ids.length > 7) return -1;
  const smile = ids.reduce((a, b) => (S[b].x1 - S[b].x0 > S[a].x1 - S[a].x0 ? b : a));
  const B = S[smile],
    p = B.pts,
    wide = B.x1 - B.x0;
  const [l, r] = p[0].x < p[p.length - 1].x ? [p[0], p[p.length - 1]] : [p[p.length - 1], p[0]];
  if (r.x - l.x < 0.7 * wide || B.y1 - Math.max(l.y, r.y) < 0.14 * wide || B.len > 2.4 * wide) return -1;
  let x0 = Infinity,
    x1 = -Infinity;
  for (const i of ids) {
    if (i === smile) continue;
    const e = S[i],
      x = (e.x0 + e.x1) / 2,
      y = (e.y0 + e.y1) / 2;
    if (e.size > 0.36 * wide || x < B.x0 - 0.1 * wide || x > B.x1 + 0.1 * wide || y > B.y1 - 0.2 * wide || y < B.y0 - 1.2 * wide) return -1;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
  }
  const mid = ((x0 + x1) / 2 - B.x0) / wide;
  return x1 - x0 > 0.12 * wide && mid > 0.25 && mid < 0.75 ? smile : -1;
}

/** That smile becomes the chin, and the rest of the head arches over the eyes. */
function bareFace(S: Info[], ids: number[], body: number[], marks: { stroke: number; room: number }[], rooms: Room[]) {
  const smile = smileOf(S, ids);
  if (smile < 0) return;
  const p = S[smile].pts,
    wide = S[smile].x1 - S[smile].x0;
  const left = p[0].x < p[p.length - 1].x ? p[0] : p[p.length - 1],
    right = left === p[0] ? p[p.length - 1] : p[0];
  const rest = ids.filter((i) => i !== smile);
  let top = Infinity;
  for (const i of rest) top = Math.min(top, S[i].y0);
  const chin = left === p[0] ? p : p.slice().reverse();
  const poly = chin.filter((_, k) => k % 2 === 0 || k === chin.length - 1).map((q) => ({ x: q.x, y: q.y }));
  const up = Math.max(0.35 * wide, Math.min(left.y, right.y) - top + 0.16 * wide);
  const cx = (left.x + right.x) / 2,
    rx = (right.x - left.x) / 2;
  for (let k = 1; k < 14; k++) {
    const a = (k / 14) * Math.PI;
    // a little squarer than an ellipse, so that eyes near the sides stay inside
    const c = F.cos(a),
      s = F.sin(a);
    const t = k / 14;
    poly.push({ x: cx + rx * 1.06 * Math.sign(c) * Math.sqrt(Math.sqrt(Math.abs(c)) * Math.abs(c)), y: right.y + (left.y - right.y) * t - up * Math.sqrt(s) });
  }
  let a2 = 0,
    x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  poly.forEach((q, k) => {
    const n = poly[(k + 1) % poly.length];
    a2 += q.x * n.y - n.x * q.y;
    x0 = Math.min(x0, q.x);
    y0 = Math.min(y0, q.y);
    x1 = Math.max(x1, q.x);
    y1 = Math.max(y1, q.y);
  });
  const c = centroidOf(poly);
  rooms.length = 0;
  rooms.push({ poly, area: Math.abs(a2) / 2, fx: c.x, fy: c.y, fr: 0.4 * Math.min(x1 - x0, y1 - y0), cx: c.x, cy: c.y, x0, y0, x1, y1 });
  body.splice(0, body.length, smile);
  marks.length = 0;
  for (const i of rest) {
    if (pointInPoly((S[i].x0 + S[i].x1) / 2, (S[i].y0 + S[i].y1) / 2, poly)) marks.push({ stroke: i, room: 0 });
    else body.push(i);
  }
}

/**
 * An outline in several strokes with one side left open (an elephant's body that stops short of
 * its head, a face with no top): close it with one straight line between two stroke ends. Legs
 * and arches stay open: a big opening that faces down is a way through, not a missing line.
 */
function bridgedRooms(G: Grid, S: Info[], ids: number[], body: number[], marks: { stroke: number; room: number }[], rooms: Room[]) {
  const { w, h, cell } = G;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const i of ids) {
    x0 = Math.min(x0, S[i].x0);
    y0 = Math.min(y0, S[i].y0);
    x1 = Math.max(x1, S[i].x1);
    y1 = Math.max(y1, S[i].y1);
  }
  const box = (x1 - x0) * (y1 - y0),
    size = Math.max(x1 - x0, y1 - y0);
  let ink = 0;
  for (const i of body) ink += S[i].len;
  const walls = G.walls(S, body);
  const D = G.dist(walls);
  for (let round = 0; round < READ.bridges; round++) {
    let filled = 0;
    for (const r of rooms) filled += r.area;
    if (filled > READ.bridgeFull * box) return;
    const taken = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const px = G.x0 + (x + 0.5) * cell,
          py = G.y0 + (y + 0.5) * cell;
        if (rooms.some((r) => px > r.x0 && px < r.x1 && py > r.y0 && py < r.y1 && pointInPoly(px, py, r.poly))) taken[y * w + x] = 1;
      }
    const ends: Pt[] = [];
    for (const i of body) if (!S[i].closed) ends.push(S[i].pts[0], S[i].pts[S[i].pts.length - 1]);
    const tries: { a: Pt; b: Pt; d: number }[] = [];
    for (let i = 0; i < ends.length; i++)
      for (let j = i + 1; j < ends.length; j++) {
        const d = Math.sqrt(sq(ends[i].x - ends[j].x) + sq(ends[i].y - ends[j].y));
        if (d > 2 * cell && d < READ.bridgeMax * size && d < 0.3 * ink) tries.push({ a: ends[i], b: ends[j], d });
      }
    tries.sort((p, q) => p.d - q.d);
    let best: Room | null = null,
      score = 0;
    for (const t of tries.slice(0, READ.bridgeTries)) {
      const line = new Uint8Array(w * h);
      const m = Math.ceil((t.d / cell) * 2);
      for (let q = 0; q <= m; q++) line[G.cy(t.a.y + ((t.b.y - t.a.y) * q) / m) * w + G.cx(t.a.x + ((t.b.x - t.a.x) * q) / m)] = 1;
      const L = G.dist(line);
      const { lab, size: count, border } = G.label((i) => D[i] > READ.bridgeGap && L[i] > 1 && !taken[i]);
      for (let id = 1; id < count.length; id++) {
        if (border[id] || count[id] * cell * cell < READ.bridgeArea * box) continue;
        const inRoom = new Uint8Array(w * h);
        let front: number[] = [];
        for (let i = 0; i < lab.length; i++) if (lab[i] === id) (inRoom[i] = 1), front.push(i);
        for (let k = 0; k < Math.ceil(READ.bridgeGap); k++) {
          const nx: number[] = [];
          for (const i of front)
            for (const j of [i - 1, i + 1, i - w, i + w]) if (!inRoom[j] && !walls[j] && !line[j] && !taken[j]) (inRoom[j] = 1), nx.push(j);
          front = nx;
        }
        let edge = 0,
          open = 0,
          down = 0,
          area = 0,
          sx = 0,
          sy = 0;
        for (let i = 0; i < inRoom.length; i++) {
          if (!inRoom[i]) continue;
          area++;
          sx += i % w;
          sy += (i - (i % w)) / w;
          for (const j of [i - 1, i + 1, i - w, i + w])
            if (!inRoom[j]) {
              edge++;
              if (walls[j] || taken[j] || D[j] <= 1.5) continue;
              open++;
              if (j === i + w) down++;
              else if (j === i - w) down--;
            }
        }
        const f = open / edge;
        if (f > (down > 0.35 * open ? READ.bridgeDown : READ.bridgeOpen)) continue;
        const v = area * (1 - 2 * f);
        if (v <= score) continue;
        const poly = contour(G, inRoom);
        if (poly.length < 4) continue;
        let a = w,
          b = h,
          c = 0,
          d = 0;
        for (let i = 0; i < inRoom.length; i++)
          if (inRoom[i]) {
            const x = i % w,
              y = (i - x) / w;
            a = Math.min(a, x);
            b = Math.min(b, y);
            c = Math.max(c, x);
            d = Math.max(d, y);
          }
        score = v;
        best = {
          ...roomiest(G, inRoom, b, d),
          poly,
          area: area * cell * cell,
          cx: G.x0 + (sx / area + 0.5) * cell,
          cy: G.y0 + (sy / area + 0.5) * cell,
          x0: G.x0 + a * cell,
          y0: G.y0 + b * cell,
          x1: G.x0 + (c + 1) * cell,
          y1: G.y0 + (d + 1) * cell,
        };
      }
    }
    if (!best) return;
    const k = rooms.length,
      { poly } = best;
    rooms.push(best);
    for (const j of ids) {
      const at = body.indexOf(j);
      if (at < 0 || S[j].size > 0.5 * size || !S[j].pts.every((p) => pointInPoly(p.x, p.y, poly))) continue;
      body.splice(at, 1);
      marks.push({ stroke: j, room: k });
    }
  }
}

// --------------------------------------------------------------------- face

interface Cand {
  strokes: number[];
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  ring: boolean;
  len: number;
}

/** Marks that sit inside or on each other are one thing (a pupil in its eye). */
function clusters(S: Info[], ids: number[]): Cand[] {
  const order = ids.slice().sort((a, b) => S[b].size - S[a].size || a - b);
  const out: Cand[] = [];
  for (const i of order) {
    const s = S[i];
    const host = out.find((c) => {
      const mx = 0.15 * c.w + 2,
        my = 0.15 * c.h + 2;
      return s.cx > c.x - c.w / 2 - mx && s.cx < c.x + c.w / 2 + mx && s.cy > c.y - c.h / 2 - my && s.cy < c.y + c.h / 2 + my && s.size <= c.size && (c.ring || s.size < 0.6 * c.size);
    });
    if (host) {
      host.strokes.push(i);
      continue;
    }
    out.push({ strokes: [i], x: (s.x0 + s.x1) / 2, y: (s.y0 + s.y1) / 2, w: s.x1 - s.x0, h: s.y1 - s.y0, size: s.size, ring: s.closed && s.size > 9, len: s.len });
  }
  return out;
}

function eyeLike(c: Cand, D: number, pair = false): boolean {
  if (c.size > READ.eyeMax * D) return false;
  if (pair && c.h > 1.5 * c.w && c.h < 0.42 * D) return true; // two upright lines are eyes too
  const lo = Math.min(c.w, c.h),
    hi = Math.max(c.w, c.h);
  if (hi < 0.12 * D) return true; // any small dab
  return lo > 0.36 * hi || (hi < 0.22 * D && c.h >= c.w);
}

function pairScore(a: Cand, b: Cand, R: Room, D: number, others: Cand[]): number {
  const dx = Math.abs(a.x - b.x),
    dy = Math.abs(a.y - b.y);
  const q = Math.min(a.size, b.size) / Math.max(a.size, b.size, 1);
  if (q < 0.35 && Math.max(a.size, b.size) > 0.12 * D) return -1;
  if (dx < 0.45 * (a.w + b.w) || dx < 0.08 * D) return -1;
  if (dy > 0.55 * dx) return -1;
  const v = ((a.y + b.y) / 2 - R.y0) / Math.max(1, R.y1 - R.y0);
  if (v < 0.04 || v > 0.78) return -1;
  const mx = (a.x + b.x) / 2;
  const off = Math.abs(mx - R.cx) / Math.max(1, R.x1 - R.x0);
  let s = 1 + 0.6 * q + 0.5 * (1 - dy / dx) + (1 - 2 * off) * 0.7 - Math.abs(v - 0.38);
  if (a.ring === b.ring) s += 0.2;
  if (a.ring && b.ring) s += 0.25;
  // something mouth-like below them makes it a face
  if (others.some((o) => o !== a && o !== b && o.y > Math.max(a.y, b.y) + 0.06 * D && Math.abs(o.x - mx) < 0.35 * D)) s += 0.5;
  return s;
}

function mouthFrom(S: Info[], c: Cand): DrawnMouth {
  let widest = c.strokes[0];
  for (const i of c.strokes) if (S[i].x1 - S[i].x0 > S[widest].x1 - S[widest].x0) widest = i;
  const s = S[widest];
  // smile or frown: do the ends sit above or below the middle?
  let left = s.pts[0],
    right = s.pts[0],
    my = 0,
    mn = 0;
  for (const p of s.pts) {
    if (p.x < left.x) left = p;
    if (p.x > right.x) right = p;
    if (Math.abs(p.x - c.x) < 0.2 * Math.max(4, c.w)) (my += p.y), mn++;
  }
  const mid = mn ? my / mn : c.y;
  const curve = Math.max(-1, Math.min(1, ((mid - (left.y + right.y) / 2) / Math.max(6, c.w)) * 4));
  // a closed shape is an open mouth, and so is a door (three sides, standing on the floor)
  const open = (s.closed && s.len > 2.2 * Math.max(c.w, c.h)) || (c.h > 0.55 * c.w && s.len > 1.9 * c.h + 0.6 * c.w && curve < 0);
  return { x: c.x, y: c.y, w: c.w, h: c.h, open, curve, strokes: c.strokes.slice() };
}

/** Which room is the head, and which marks in it are the eyes and mouth. */
function findFace(S: Info[], rooms: Room[], marks: { stroke: number; room: number }[], body: number[]): FaceRead {
  if (!rooms.length) return { room: -1, eyes: [], mouth: null };
  let gx0 = Infinity,
    gy0 = Infinity,
    gx1 = -Infinity,
    gy1 = -Infinity;
  for (const i of body) {
    gx0 = Math.min(gx0, S[i].x0);
    gy0 = Math.min(gy0, S[i].y0);
    gx1 = Math.max(gx1, S[i].x1);
    gy1 = Math.max(gy1, S[i].y1);
  }
  const W = Math.max(1, gx1 - gx0),
    H = Math.max(1, gy1 - gy0);
  let largest = 0;
  rooms.forEach((r, k) => {
    if (r.area > rooms[largest].area) largest = k;
  });
  const L = rooms[largest];
  // a flower: many rooms around one in the middle
  let hub = -1;
  if (rooms.length >= 5) {
    let mx = 0,
      my = 0;
    for (const r of rooms) (mx += r.cx), (my += r.cy);
    mx /= rooms.length;
    my /= rooms.length;
    let bd = Infinity;
    rooms.forEach((r, k) => {
      const d = sq(r.cx - mx) + sq(r.cy - my);
      if (d < bd && r.area > 0.08 * L.area) (bd = d), (hub = k);
    });
  }
  let best = -1,
    bestS = -Infinity,
    bestEyes: Cand[] = [],
    bestAll: Cand[] = [];
  rooms.forEach((R, k) => {
    const D = 2 * Math.sqrt(R.area / Math.PI);
    const mine = marks.filter((m) => m.room === k).map((m) => m.stroke);
    const cs = clusters(S, mine);
    const eyes = cs.filter((c) => eyeLike(c, D, true));
    const rel = Math.sqrt(R.area / L.area);
    // looks: how much like a head this room is, before looking inside it
    let s = Math.min(1, rel / 0.5);
    if (rel < 0.22) s -= 0.7;
    const up = (gy0 + H / 2 - R.cy) / H;
    s += 1.3 * up;
    if (k === largest) s += 0.3;
    else {
      s += (0.8 * Math.abs(R.cx - (gx0 + W / 2))) / W;
      if (up < 0.12) s -= 0.45; // a tail or a wheel, not a head
      if (R.x1 - R.x0 > 0.85 * (L.x1 - L.x0) && R.cy < L.cy) s -= 0.5; // a roof is not a head
    }
    if (k === hub) s += 1.4;
    // drawn eyes settle it
    let pick: Cand[] = [];
    let ps = -1;
    for (let a = 0; a < eyes.length; a++)
      for (let b = a + 1; b < eyes.length; b++) {
        const q = pairScore(eyes[a], eyes[b], R, D, cs);
        if (q > ps) (ps = q), (pick = [eyes[a], eyes[b]]);
      }
    if (ps > READ.pairMin) {
      s += (3 + ps) * Math.min(1, rel / 0.35); // (an ear with lines in it is not a face)
      // a third eye (or more) on the same row
      const row = (pick[0].y + pick[1].y) / 2,
        sz = (pick[0].size + pick[1].size) / 2;
      if (eyes.length <= 8) for (const c of eyes) if (!pick.includes(c) && Math.abs(c.y - row) < 0.6 * sz && c.size > 0.7 * sz && c.size < 1.4 * sz) pick.push(c);
    } else {
      pick = [];
      let bestOne: Cand | null = null,
        os = -1;
      for (const c of eyes) {
        if (!eyeLike(c, D)) continue;
        const v = (c.y - R.y0) / Math.max(1, R.y1 - R.y0);
        const round = Math.min(c.w, c.h) / Math.max(c.w, c.h, 1);
        const q = (c.ring ? 0.6 : 0.3) + 0.5 * round + (v < 0.6 ? 0.4 : -0.6) - Math.max(0, c.size / D - 0.3) * 2 - 0.08 * Math.max(0, eyes.length - 3);
        if (q > os) (os = q), (bestOne = c);
      }
      if (bestOne && os > READ.oneMin && eyes.length <= 6) {
        pick = [bestOne];
        s += (1.2 + os) * Math.min(1, rel / 0.35);
      }
    }
    if (s > bestS) (bestS = s), (best = k), (bestEyes = pick), (bestAll = cs);
  });
  if (best < 0) return { room: -1, eyes: [], mouth: null };
  const R = rooms[best];
  const D = 2 * Math.sqrt(R.area / Math.PI);
  bestEyes.sort((a, b) => a.x - b.x);
  const eyes: DrawnEye[] = bestEyes.map((c) => {
    const ring = c.ring || Math.min(c.w, c.h) > 0.1 * D;
    return { x: c.x, y: c.y, rx: Math.max(2, c.w / 2), ry: Math.max(2, c.h / 2), kind: ring ? 'ring' : 'dot', strokes: c.strokes.slice() };
  });
  // the mouth: the widest mark below the eyes (a nose is smaller and higher)
  let mouth: DrawnMouth | null = null;
  const eyeY = eyes.length ? eyes.reduce((s, e) => s + e.y, 0) / eyes.length : R.y0 + 0.4 * (R.y1 - R.y0);
  const midX = eyes.length > 1 ? eyes.reduce((s, e) => s + e.x, 0) / eyes.length : R.cx;
  let mb: Cand | null = null,
    ms = READ.mouthMin;
  for (const c of bestAll) {
    if (bestEyes.includes(c) || c.y < eyeY + 0.08 * D || c.w < 0.1 * D) continue;
    if (!eyes.length && c.w < 1.2 * c.h) continue; // a lone window is not a mouth
    const s = c.w / D + 0.5 * ((c.y - eyeY) / D) - Math.abs(c.x - midX) / D - (c.h > 1.3 * c.w ? 0.15 : 0);
    if (s > ms) (ms = s), (mb = c);
  }
  if (mb) mouth = mouthFrom(S, mb);
  return { room: best, eyes, mouth };
}

/** Was this drawn facing left? Judged from where its face sits in it. */
export function facesLeft(strokes: readonly (readonly { x: number; y: number }[])[], G: Group): boolean {
  let x0 = Infinity,
    x1 = -Infinity,
    mx = 0,
    m = 0;
  for (const i of G.body) {
    const s = strokes[i];
    for (let k = 0; k < s.length; k++) {
      x0 = Math.min(x0, s[k].x);
      x1 = Math.max(x1, s[k].x);
      if (!k) continue;
      const L = Math.sqrt((s[k].x - s[k - 1].x) ** 2 + (s[k].y - s[k - 1].y) ** 2);
      mx += ((s[k].x + s[k - 1].x) / 2) * L;
      m += L;
    }
  }
  const F = G.face;
  let hx: number;
  if (F.eyes.length) hx = F.eyes.reduce((a, e) => a + e.x, 0) / F.eyes.length;
  else if (F.room >= 0) hx = G.rooms[F.room].fx;
  else return false;
  return m > 0 && hx - mx / m < -READ.leftMin * (x1 - x0);
}
