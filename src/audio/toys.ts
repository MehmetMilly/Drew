// Instruments no library has: a whistling mouth, a kazoo, a jaw harp made of rubber, a singing
// doodle, a theremin. All synthesised, a handful of nodes a note, scheduled ahead like samples.
import { audioCtx } from './mixer';
import { filt, mtof, noiseAt, perc } from './synth';

let wave: PeriodicWave | null = null;
let waveCtx: BaseAudioContext | null = null;
/** A saw with its teeth filed down: the sound of a throat rather than of a synthesiser. */
export function throat(c: BaseAudioContext): PeriodicWave {
  if (wave && waveCtx === c) return wave;
  const n = 28;
  const re = new Float32Array(n),
    im = new Float32Array(n);
  for (let k = 1; k < n; k++) im[k] = Math.pow(k, -1.25) * (k % 2 ? 1 : 0.8);
  waveCtx = c;
  return (wave = c.createPeriodicWave(re, im));
}

function held(c: AudioContext, t: number, dur: number, peak: number, attack: number, release: number) {
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setTargetAtTime(peak * 0.82, t + attack, 0.08);
  g.gain.setTargetAtTime(0, t + Math.max(attack, dur - release * 0.3), release / 3);
  return g;
}

/** Vibrato that only arrives once a note has been held for a moment. */
function vibrato(c: AudioContext, to: AudioParam, t: number, dur: number, hz: number, depth: number, wait = 0.14) {
  if (dur < wait + 0.08) return;
  const v = c.createOscillator();
  v.frequency.value = hz;
  const g = c.createGain();
  g.gain.setValueAtTime(0, t + wait);
  g.gain.linearRampToValueAtTime(depth, t + wait + 0.16);
  v.connect(g).connect(to);
  v.start(t + wait);
  v.stop(t + dur + 0.3);
}

/** Someone whistling with their hands in their pockets. */
export function whistle(m: number, t: number, dur: number, gain: number, dest: AudioNode, from = m - 1.5) {
  const c = audioCtx();
  if (!c) return;
  const f = mtof(m);
  const o = c.createOscillator();
  o.frequency.setValueAtTime(mtof(from), t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.045);
  vibrato(c, o.frequency, t, dur, 5.4, f * 0.011);
  const g = held(c, t, dur, gain, 0.03, 0.09);
  o.connect(g).connect(dest);
  const n = noiseAt(c, t, dur + 0.1);
  const bp = filt(c, 'bandpass', f * 1.02, 14);
  const ng = c.createGain();
  ng.gain.value = 0.9;
  n.connect(bp).connect(ng).connect(g);
  o.start(t);
  o.stop(t + dur + 0.25);
}

/** Theremin: slides from the last note, wobbles like it means it. */
export function theremin(m: number, from: number, t: number, dur: number, gain: number, dest: AudioNode) {
  const c = audioCtx();
  if (!c) return;
  const f = mtof(m);
  const g = held(c, t, dur, gain, 0.05, 0.16);
  for (const [mul, a] of [[1, 1], [2, 0.16], [3, 0.05]] as const) {
    const o = c.createOscillator();
    o.frequency.setValueAtTime(mtof(from) * mul, t);
    o.frequency.exponentialRampToValueAtTime(f * mul, t + 0.085);
    vibrato(c, o.frequency, t, dur, 5.8, f * mul * 0.016, 0.1);
    const a2 = c.createGain();
    a2.gain.value = a;
    o.connect(a2).connect(g);
    o.start(t);
    o.stop(t + dur + 0.5);
  }
  g.connect(dest);
}

/** A kazoo hummed by something with no lips. */
export function kazoo(m: number, t: number, dur: number, gain: number, dest: AudioNode, from = m - 1) {
  const c = audioCtx();
  if (!c) return;
  const f = mtof(m);
  const g = held(c, t, dur, gain, 0.022, 0.05);
  const body = filt(c, 'bandpass', Math.max(900, f * 2), 0.9);
  const nose = filt(c, 'peaking', 1750, 2.2);
  nose.gain.value = 9;
  const top = filt(c, 'lowpass', 3600, 0.6);
  body.connect(nose).connect(top).connect(g).connect(dest);
  for (const [type, det, a] of [['sawtooth', 0, 0.8], ['square', 7, 0.35]] as const) {
    const o = c.createOscillator();
    o.type = type;
    o.detune.value = det;
    o.frequency.setValueAtTime(mtof(from), t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    vibrato(c, o.frequency, t, dur, 6.2, f * 0.017);
    const a2 = c.createGain();
    a2.gain.value = a;
    o.connect(a2).connect(body);
    o.start(t);
    o.stop(t + dur + 0.2);
  }
  // the paper buzzing
  const n = noiseAt(c, t, Math.min(1.5, dur));
  const nb = filt(c, 'bandpass', 2600, 1.5);
  const ng = c.createGain();
  ng.gain.value = 0;
  const am = c.createOscillator();
  am.type = 'square';
  am.frequency.value = f;
  const ag = c.createGain();
  ag.gain.value = 0.16;
  am.connect(ag).connect(ng.gain);
  n.connect(nb).connect(ng).connect(g);
  am.start(t);
  am.stop(t + dur + 0.1);
}

/** A rubber jaw harp: every note is a boing that settles on its pitch. */
export function boingNote(m: number, t: number, dur: number, gain: number, dest: AudioNode) {
  const c = audioCtx();
  if (!c) return;
  const f = mtof(m);
  const d = Math.max(0.24, Math.min(0.6, dur * 1.15));
  const lp = filt(c, 'lowpass', f * 7, 3);
  lp.frequency.setValueAtTime(f * 1.6, t);
  lp.frequency.exponentialRampToValueAtTime(f * 7.5, t + 0.06);
  lp.frequency.exponentialRampToValueAtTime(f * 1.8, t + d);
  const g = c.createGain();
  perc(g, t, gain, d, 0.005);
  lp.connect(g).connect(dest);
  const o = c.createOscillator();
  o.setPeriodicWave(throat(c));
  o.frequency.setValueAtTime(f * 0.72, t);
  o.frequency.exponentialRampToValueAtTime(f * 1.1, t + 0.035);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.075);
  const w = c.createOscillator();
  w.frequency.value = 11;
  const wg = c.createGain();
  wg.gain.setValueAtTime(0, t + 0.07);
  wg.gain.linearRampToValueAtTime(f * 0.028, t + 0.1);
  wg.gain.linearRampToValueAtTime(0, t + d);
  w.connect(wg).connect(o.frequency);
  o.connect(lp);
  for (const n of [o, w]) n.start(t), n.stop(t + d + 0.05);
}

export type Sung = 'doo' | 'la' | 'bop' | 'ooh' | 'hey' | 'ba';
// first and last formants, and how the syllable starts
const SUNG: Record<Sung, [number[], number[], 'soft' | 'pop' | 'breath']> = {
  doo: [[300, 1500, 2500], [370, 900, 2300], 'pop'],
  la: [[380, 1100, 2500], [780, 1250, 2600], 'soft'],
  bop: [[420, 800, 2400], [620, 950, 2500], 'pop'],
  ba: [[400, 850, 2400], [800, 1250, 2600], 'pop'],
  ooh: [[340, 800, 2300], [360, 850, 2300], 'soft'],
  hey: [[560, 1700, 2600], [330, 2200, 2900], 'breath'],
};
/** A small creature singing one syllable. Bodies differ: `size` 0 big and round .. 1 tiny. */
export function sing(what: Sung, m: number, t: number, dur: number, gain: number, dest: AudioNode, size = 0.5) {
  const c = audioCtx();
  if (!c) return;
  const f = mtof(m);
  const [a, b, start] = SUNG[what];
  const k = 0.9 + 0.35 * size;
  const g = held(c, t, dur, gain, start === 'soft' ? 0.05 : 0.014, 0.09);
  g.connect(dest);
  const src = c.createGain();
  for (const det of [-6, 7]) {
    const o = c.createOscillator();
    o.setPeriodicWave(throat(c));
    o.detune.value = det;
    o.frequency.setValueAtTime(f * (start === 'pop' ? 0.93 : 0.97), t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    if (what === 'hey') o.frequency.exponentialRampToValueAtTime(f * 0.9, t + dur);
    vibrato(c, o.frequency, t, dur, 5.2 + size, f * 0.012, 0.2);
    o.connect(src);
    o.start(t);
    o.stop(t + dur + 0.3);
  }
  // the chest: what is left of the voice when the mouth is shut
  const chest = filt(c, 'lowpass', Math.max(500, f * 1.5), 0.5);
  const cg = c.createGain();
  cg.gain.value = 0.3;
  src.connect(chest).connect(cg).connect(g);
  const sw = Math.min(0.12, dur * 0.5);
  [1.5, 1, 0.35].forEach((lv, i) => {
    const bp = filt(c, 'bandpass', a[i] * k, 5);
    bp.frequency.setValueAtTime(a[i] * k, t);
    bp.frequency.linearRampToValueAtTime(b[i] * k, t + sw);
    const l = c.createGain();
    l.gain.value = lv;
    src.connect(bp).connect(l).connect(g);
  });
  if (start === 'breath') {
    const n = noiseAt(c, t, 0.09);
    const bp = filt(c, 'bandpass', 1900 * k, 1);
    const ng = c.createGain();
    perc(ng, t, gain * 0.5, 0.08, 0.01);
    n.connect(bp).connect(ng).connect(dest);
  }
}
