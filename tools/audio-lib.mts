// Measuring kit for the audio tools: decode, encode, loudness, pitch, brightness.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

export const SR = 44100;
export const db = (v: number) => (v > 1e-9 ? 20 * Math.log10(v) : -180);

/** Any audio file as mono float samples at 44.1 kHz. */
export function decode(path: string, sr = SR): Float32Array {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-'], { maxBuffer: 1 << 29 });
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)));
}

export function wav(path: string, ch: Float32Array[], sr = SR) {
  const n = ch[0].length,
    k = ch.length;
  const b = Buffer.alloc(44 + n * k * 2);
  b.write('RIFF', 0), b.writeUInt32LE(36 + n * k * 2, 4), b.write('WAVEfmt ', 8), b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20), b.writeUInt16LE(k, 22), b.writeUInt32LE(sr, 24), b.writeUInt32LE(sr * k * 2, 28), b.writeUInt16LE(k * 2, 32), b.writeUInt16LE(16, 34);
  b.write('data', 36), b.writeUInt32LE(n * k * 2, 40);
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < k; c++, o += 2) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, ch[c][i])) * 32767), o);
  writeFileSync(path, b);
}

export function peak(x: Float32Array, a = 0, b = x.length) {
  let p = 0;
  for (let i = a; i < b; i++) p = Math.max(p, Math.abs(x[i] ?? 0));
  return p;
}
export function rms(x: Float32Array, a = 0, b = x.length) {
  let s = 0;
  for (let i = a; i < b; i++) s += (x[i] ?? 0) ** 2;
  return Math.sqrt(s / Math.max(1, b - a));
}
/** Loudest `win` seconds. */
export function loudest(x: Float32Array, win = 0.2, sr = SR) {
  const n = Math.floor(win * sr),
    h = Math.floor(n / 4);
  let m = 0;
  for (let i = 0; i + h < x.length; i += h) m = Math.max(m, rms(x, i, Math.min(x.length, i + n)) * Math.sqrt(Math.min(1, (x.length - i) / n)));
  return m;
}

/** K-weighted, gated integrated loudness (BS.1770), summed over channels, plus the short-term curve. */
export function lufs(ch: Float32Array[], sr = SR) {
  const biquad = (x: Float32Array, b: number[], a: number[]) => {
    const y = new Float32Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[0] * y1 - a[1] * y2;
      (x2 = x1), (x1 = x[i]), (y2 = y1), (y1 = v), (y[i] = v);
    }
    return y;
  };
  const w = ch.map((x) => {
    const f0 = 1681.974, G = 3.99984, Q = 0.70717, K = Math.tan((Math.PI * f0) / sr), Vh = 10 ** (G / 20), Vb = Vh ** 0.49967, a0 = 1 + K / Q + K * K;
    const s = biquad(x, [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0], [(2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0]);
    const k = Math.tan((Math.PI * 38.1355) / sr), q = 0.50033, d = 1 + k / q + k * k;
    return biquad(s, [1, -2, 1], [(2 * (k * k - 1)) / d, (1 - k / q + k * k) / d]);
  });
  const n = Math.floor(0.4 * sr), h = Math.floor(0.1 * sr);
  const pw: number[] = [];
  for (let i = 0; i + n <= w[0].length; i += h) {
    let p = 0;
    for (const x of w) p += rms(x, i, i + n) ** 2;
    pw.push(p);
  }
  const L = (p: number) => -0.691 + 10 * Math.log10(p || 1e-12);
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
  const g1 = pw.filter((p) => L(p) > -70);
  const rel = L(mean(g1)) - 10;
  return { I: L(mean(g1.filter((p) => L(p) > rel))), curve: pw.map(L) };
}

/** Fundamental in Hz (YIN) from a window, 0 when there is none. */
export function pitch(x: Float32Array, a: number, sr = SR, lo = 30, hi = 3000, win = 0.09): number {
  const W = Math.floor(win * sr),
    T1 = Math.min(Math.floor(sr / lo), W),
    T0 = Math.max(2, Math.floor(sr / hi));
  if (a + W + T1 > x.length) return 0;
  const d = new Float64Array(T1 + 1);
  let run = 0,
    best = 0,
    bv = 1;
  for (let t = 1; t <= T1; t++) {
    let s = 0;
    for (let i = 0; i < W; i += 2) {
      const v = x[a + i] - x[a + i + t];
      s += v * v;
    }
    run += s;
    d[t] = run ? (s * t) / run : 1;
  }
  for (let t = T0; t < T1; t++) {
    if (d[t] < 0.15) {
      while (t + 1 < T1 && d[t + 1] < d[t]) t++;
      (best = t), (bv = d[t]);
      break;
    }
    if (d[t] < bv) (bv = d[t]), (best = t);
  }
  if (bv > 0.45 || !best) return 0;
  const p = d[best - 1], q = d[best], r = d[best + 1] ?? q;
  const sh = p + r - 2 * q ? (0.5 * (p - r)) / (p + r - 2 * q) : 0;
  return sr / (best + sh);
}
/** The strongest partial within a semitone of `f0`, Hz (0.35 s window, zero padded). */
export function tone(x: Float32Array, a: number, f0: number, sr = SR, win = 0.35): number {
  const N = 65536,
    W = Math.min(Math.floor(win * sr), x.length - a);
  if (W < sr * 0.08) return 0;
  const re = new Float64Array(N),
    im = new Float64Array(N);
  for (let i = 0; i < W; i++) re[i] = x[a + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / W));
  fft(re, im);
  const k0 = Math.ceil(((f0 / 1.055) * N) / sr),
    k1 = Math.floor((f0 * 1.055 * N) / sr);
  const p = (k: number) => Math.log(re[k] ** 2 + im[k] ** 2 + 1e-20);
  let b = k0;
  for (let k = k0; k <= k1; k++) if (p(k) > p(b)) b = k;
  const l = p(b - 1), m = p(b), r = p(b + 1);
  const sh = l + r - 2 * m ? (0.5 * (l - r)) / (l + r - 2 * m) : 0;
  return ((b + Math.max(-1, Math.min(1, sh))) * sr) / N;
}
export const midi = (f: number) => 69 + 12 * Math.log2(f / 440);
export const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Share of the energy in each octave band, dB. */
export function bands(x: Float32Array, edges = [0, 100, 200, 400, 800, 1600, 3200, 6400, 12800, 22050], sr = SR) {
  const N = 4096,
    out = new Float64Array(edges.length - 1);
  const re = new Float64Array(N),
    im = new Float64Array(N);
  for (let i = 0; i + N <= x.length; i += N) {
    for (let k = 0; k < N; k++) (re[k] = x[i + k] * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N))), (im[k] = 0);
    fft(re, im);
    for (let k = 1; k < N / 2; k++) {
      const f = (k * sr) / N;
      let b = 0;
      while (b < out.length - 1 && f >= edges[b + 1]) b++;
      out[b] += re[k] ** 2 + im[k] ** 2;
    }
  }
  const s = out.reduce((a, v) => a + v, 0) || 1;
  return [...out].map((v) => 10 * Math.log10(v / s + 1e-9));
}
export function centroid(x: Float32Array, sr = SR) {
  const N = 2048;
  let a = 0,
    s = 0;
  const re = new Float64Array(N),
    im = new Float64Array(N);
  for (let i = 0; i + N <= x.length; i += N) {
    for (let k = 0; k < N; k++) (re[k] = x[i + k] * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N))), (im[k] = 0);
    fft(re, im);
    for (let k = 1; k < N / 2; k++) {
      const p = re[k] ** 2 + im[k] ** 2;
      (a += (p * k * sr) / N), (s += p);
    }
  }
  return s ? a / s : 0;
}
export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) ([re[i], re[j]] = [re[j], re[i]]), ([im[i], im[j]] = [im[j], im[i]]);
  }
  for (let L = 2; L <= n; L <<= 1) {
    const w = (-2 * Math.PI) / L;
    for (let i = 0; i < n; i += L)
      for (let k = 0; k < L / 2; k++) {
        const c = Math.cos(w * k), s = Math.sin(w * k), a = i + k, b = a + L / 2;
        const xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
        (re[b] = re[a] - xr), (im[b] = im[a] - xi), (re[a] += xr), (im[a] += xi);
      }
  }
}
