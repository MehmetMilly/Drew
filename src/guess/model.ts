// What did they draw? A small depthwise-separable CNN in plain loops, with int8 weights trained on
// Quick, Draw! by tools/guess (see its README). It only names things: it never touches the sim.

import { LABELS } from './labels';
import { N, raster } from './raster';

export type Guess = { label: string; p: number };
export type Guesser = (strokes: { x: number; y: number }[][], k?: number) => Guess[];

type Weights = { w: Float32Array; b: Float32Array };
type Head = { n: number; classes: number; t: number; stem: number; blocks: [out: number, stride: number][] };

let loaded: Guesser | null = null;
let loading: Promise<void> | null = null;

/** Fetches the weights once. Rejects if they cannot be read; calling again retries. */
export function loadGuesser(): Promise<void> {
  loading ??= read(new URL('./model.bin', import.meta.url).href)
    .then((buf) => {
      loaded = createGuesser(buf);
    })
    .catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}

/** The k likeliest classes, best first. [] until loadGuesser() resolves, or for no ink. */
export function guess(strokes: { x: number; y: number }[][], k = 5): Guess[] {
  return loaded ? loaded(strokes, k) : [];
}

async function read(url: string): Promise<ArrayBuffer> {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`guesser weights: ${res.status}`);
    return await res.arrayBuffer();
  } catch (e) {
    // fetch() refuses file:// pages (a bare WebView); XMLHttpRequest may still read them.
    if (typeof XMLHttpRequest === 'undefined') throw e;
    return new Promise((done, fail) => {
      const x = new XMLHttpRequest();
      x.open('GET', url);
      x.responseType = 'arraybuffer';
      x.onload = () => (x.response && (x.status === 200 || x.status === 0) ? done(x.response) : fail(e));
      x.onerror = () => fail(e);
      x.send();
    });
  }
}

/**
 * Builds a guesser from the bytes of model.bin. Layout: "DGS1", u32 length, JSON header, then per
 * layer float32 scales[out], float32 bias[out], int8 weights (padded to 4 bytes).
 */
export function createGuesser(buf: ArrayBuffer): Guesser {
  const view = new DataView(buf);
  if (view.getUint32(0, false) !== 0x44475331) throw new Error('guesser weights: not a DGS1 file');
  const len = view.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))) as Head;
  if (head.n !== N || head.classes !== LABELS.length) throw new Error('guesser weights do not match the code');

  let at = 8 + len;
  const layer = (out: number, per: number): Weights => {
    const scale = new Float32Array(buf, at, out);
    const b = new Float32Array(buf, at + out * 4, out);
    const q = new Int8Array(buf, at + out * 8, out * per);
    at += out * 8 + Math.ceil((out * per) / 4) * 4;
    const w = new Float32Array(out * per);
    for (let i = 0; i < w.length; i++) w[i] = q[i] * scale[(i / per) | 0];
    return { w, b };
  };

  const stem = layer(head.stem, 9);
  let c = head.stem,
    side = N,
    biggest = head.stem * N * N;
  const blocks = head.blocks.map(([out, stride]) => {
    const block = { in: c, out, stride, side, dw: layer(c, 9), pw: layer(out, c) };
    side = Math.ceil(side / stride);
    c = out;
    biggest = Math.max(biggest, block.in * side * side, out * side * side);
    return block;
  });
  const fc = layer(LABELS.length, c);

  // Activations are channel × row × column. Three buffers are enough for the whole net.
  let x = new Float32Array(biggest);
  let y = new Float32Array(biggest);
  const mid = new Float32Array(biggest);
  const pad = new Float32Array((N + 2) * (N + 2));
  const mean = new Float32Array(c);
  const logits = new Float64Array(LABELS.length);

  return (strokes, k = 5) => {
    if (!strokes.some((s) => s.some((p) => Number.isFinite(p.x + p.y)))) return [];
    const img = raster(strokes);
    for (let o = 0; o < head.stem; o++) {
      conv3(img, 0, x, o * N * N, N, 1, stem.w, o * 9, stem.b[o], pad);
    }
    relu(x, head.stem * N * N);
    let s = N;
    for (const bl of blocks) {
      const to = Math.ceil(s / bl.stride);
      const area = to * to;
      for (let i = 0; i < bl.in; i++) {
        conv3(x, i * s * s, mid, i * area, s, bl.stride, bl.dw.w, i * 9, bl.dw.b[i], pad);
      }
      relu(mid, bl.in * area);
      pointwise(mid, y, bl.in, bl.out, area, bl.pw);
      if (bl.stride === 1 && bl.in === bl.out) for (let i = 0; i < bl.out * area; i++) y[i] += x[i];
      relu(y, bl.out * area);
      [x, y] = [y, x];
      s = to;
    }
    const area = s * s;
    for (let i = 0; i < c; i++) {
      let sum = 0;
      for (let p = i * area; p < (i + 1) * area; p++) sum += x[p];
      mean[i] = sum / area;
    }
    let top = -Infinity;
    for (let o = 0; o < logits.length; o++) {
      let v = fc.b[o];
      for (let i = 0; i < c; i++) v += fc.w[o * c + i] * mean[i];
      logits[o] = v / head.t; // temperature: makes "94%" mean right about 94 times in 100
      if (logits[o] > top) top = logits[o];
    }
    let total = 0;
    for (let o = 0; o < logits.length; o++) total += logits[o] = Math.exp(logits[o] - top);
    return Array.from(logits, (v, o) => ({ label: LABELS[o], p: v / total }))
      .sort((a, b) => b.p - a.p)
      .slice(0, k);
  };
}

function relu(a: Float32Array, n: number) {
  for (let i = 0; i < n; i++) if (a[i] < 0) a[i] = 0;
}

/** One 3×3 filter with padding 1 over one s×s plane, through a zero-padded copy of it. */
function conv3(
  src: Float32Array,
  from: number,
  dst: Float32Array,
  to: number,
  s: number,
  stride: number,
  w: Float32Array,
  wAt: number,
  bias: number,
  pad: Float32Array,
) {
  const row = s + 2;
  pad.fill(0, 0, row * row);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) pad[(y + 1) * row + x + 1] = src[from + y * s + x];
  const w0 = w[wAt],
    w1 = w[wAt + 1],
    w2 = w[wAt + 2],
    w3 = w[wAt + 3],
    w4 = w[wAt + 4],
    w5 = w[wAt + 5],
    w6 = w[wAt + 6],
    w7 = w[wAt + 7],
    w8 = w[wAt + 8];
  let out = to;
  for (let y = 0; y < s; y += stride) {
    for (let x = 0; x < s; x += stride) {
      const a = y * row + x,
        b = a + row,
        c = b + row;
      dst[out++] =
        bias +
        w0 * pad[a] +
        w1 * pad[a + 1] +
        w2 * pad[a + 2] +
        w3 * pad[b] +
        w4 * pad[b + 1] +
        w5 * pad[b + 2] +
        w6 * pad[c] +
        w7 * pad[c + 1] +
        w8 * pad[c + 2];
    }
  }
}

/** 1×1 convolution: two output planes × four input planes per pass. */
function pointwise(src: Float32Array, dst: Float32Array, ci: number, co: number, area: number, { w, b }: Weights) {
  for (let o = 0; o < co; o += 2) {
    // Every layer's channel count is even, and a multiple of 4.
    const d0 = o * area,
      d1 = d0 + area;
    dst.fill(b[o], d0, d1);
    dst.fill(b[o + 1], d1, d1 + area);
    const r0 = o * ci,
      r1 = r0 + ci;
    for (let i = 0; i < ci; i += 4) {
      const a = w[r0 + i],
        c = w[r0 + i + 1],
        e = w[r0 + i + 2],
        g = w[r0 + i + 3];
      const h = w[r1 + i],
        j = w[r1 + i + 1],
        l = w[r1 + i + 2],
        m = w[r1 + i + 3];
      const s0 = i * area,
        s1 = s0 + area,
        s2 = s1 + area,
        s3 = s2 + area;
      for (let p = 0; p < area; p++) {
        const u = src[s0 + p],
          v = src[s1 + p],
          x = src[s2 + p],
          y = src[s3 + p];
        dst[d0 + p] += a * u + c * v + e * x + g * y;
        dst[d1 + p] += h * u + j * v + l * x + m * y;
      }
    }
  }
}
