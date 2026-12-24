// The doodle voice (audio.md §4): a small formant synth. A soft throat-like wave (toys.ts; a
// triangle for the very small) goes through a chest low-pass and three band-pass formants that
// glide between vowel pairs on syllables of 60-120 ms, started by a mumbled consonant. Pitch comes from size (tiny about 520 Hz, giants about 90 Hz); timbre comes
// from kind; the syllables come from a seeded per-creature sequence so every creature sounds
// like itself across replays. Little Guy and the ninja use the same engine with their own
// profiles. Voice limits: at most 3 creature voices at once, newest steals from the quietest.
import type { Creature } from '../sim/creature';
import { audioCtx, buses, panTo, pitchJitter, rnd, worldRate } from './mixer';
import { noiseAt } from './synth';
import { throat } from './toys';

type Vowel = 'a' | 'o' | 'e' | 'u' | 'i' | 'n' | 'm';
// [F1, F2, F3] in Hz (n and m are nasal murmurs)
const FORMANT: Record<Vowel, [number, number, number]> = {
  a: [800, 1200, 2600],
  o: [500, 900, 2500],
  e: [500, 1800, 2600],
  u: [350, 750, 2300],
  i: [310, 2250, 2950],
  n: [280, 1050, 2200],
  m: [250, 900, 2100],
};
/** where the mouth is as a consonant lets go: the formants start there and open into the vowel */
const LIPS: Partial<Record<Onset, [number, number, number]>> = {
  b: [230, 700, 2200],
  d: [260, 1700, 2600],
  g: [260, 1300, 2000],
  w: [300, 620, 2200],
  y: [290, 2250, 2950],
  m: [250, 900, 2100],
};
const VOWELS: Vowel[] = ['a', 'o', 'e', 'u', 'i'];

type Onset = 'p' | 'h' | 'b' | 'd' | 'g' | 'w' | 'y' | 'm' | 'none';

export interface Profile {
  f0: number;
  wave: OscillatorType;
  q: number; // formant sharpness
  vibrato: number; // fraction of f0
  vibHz: number;
  sub: number; // sub-octave level
  breath: number; // noise level
  growl: number; // fast amplitude wobble
  fScale: number; // formant scale (big = lower)
  syl: [Vowel, Vowel, number][]; // seeded syllable pool: from, to, pitch ratio
  syllableMul: number; // < 1 = chirpier, faster
  nasalRing: number;
  muffle: number; // low-pass (Hz); 0 = none
  vol: number; // loudness trim so every voice sits at the same level
}

function seeded(seed: number) {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const profiles = new Map<string, Profile>();

/** size px -> Hz: tiny (about 50 px) ~520 Hz, giant (about 600 px) ~90 Hz, log-spaced. */
export function pitchFromSize(size: number) {
  const t = Math.max(0, Math.min(1, Math.log(Math.max(size, 20) / 50) / Math.log(600 / 50)));
  return 520 * Math.pow(90 / 520, t);
}

export function profileOf(cr: Creature): Profile {
  const key = cr.id + ':' + cr.seed;
  const hit = profiles.get(key);
  if (hit) return hit;
  const rng = seeded(cr.seed | 0);
  const f0 = pitchFromSize(cr.stats.size);
  const p: Profile = {
    f0: f0 * (0.94 + rng() * 0.12),
    wave: f0 > 420 ? 'triangle' : 'sawtooth',
    q: 4.2,
    vibrato: 0.012,
    vibHz: 5.5,
    sub: 0,
    breath: 0.05,
    growl: 0,
    fScale: Math.max(0.8, Math.min(1.25, Math.pow(f0 / 250, -0.12))),
    syl: [],
    syllableMul: 1,
    nasalRing: 0,
    muffle: 0,
    vol: f0 > 420 ? 0.45 : 1,
  };
  switch (cr.kind) {
    case 'springy':
      p.vibrato = 0.07;
      p.vibHz = 7.5;
      break;
    case 'heavy':
      p.f0 *= 0.72;
      p.sub = 0.7;
      p.growl = 0.35;
      p.vol = 1.6;
      break;
    case 'giant':
      p.sub = 0.5;
      p.growl = 0.2;
      p.vol = 1.6;
      break;
    case 'floaty':
      p.breath = 0.75;
      p.q = 4;
      p.vibrato = 0.025;
      p.vol = 0.62;
      break;
    case 'worm':
      p.q = 16;
      p.nasalRing = 1;
      p.vol = 1.7;
      break;
    case 'many-legged':
      p.syllableMul = 0.65;
      p.f0 *= 1.15;
      break;
    case 'headless':
      // no mouth: a muffled hum
      p.muffle = 900;
      p.nasalRing = 0.6;
      break;
    case 'tiny':
      p.vibrato = 0.02;
      break;
    default:
      break;
  }
  for (let i = 0; i < 8; i++) {
    const a = VOWELS[Math.floor(rng() * VOWELS.length)];
    let b = VOWELS[Math.floor(rng() * VOWELS.length)];
    if (b === a) b = VOWELS[(VOWELS.indexOf(a) + 2) % VOWELS.length];
    p.syl.push([a, b, 0.88 + rng() * 0.3]);
  }
  profiles.set(key, p);
  return p;
}

export const GUY_PROFILE: Profile = {
  f0: 980,
  wave: 'triangle',
  q: 6,
  vibrato: 0.02,
  vibHz: 6,
  sub: 0,
  breath: 0.03,
  growl: 0,
  fScale: 1.25,
  syl: [],
  syllableMul: 1,
  nasalRing: 0,
  muffle: 0,
  vol: 0.5,
};

export const NINJA_PROFILE: Profile = { ...GUY_PROFILE, f0: 360, wave: 'sawtooth', q: 8, fScale: 1.05, breath: 0.25, vol: 1.1 };

interface Syl {
  from: Vowel;
  to: Vowel;
  dur: number;
  /** pitch ratio at the start and the end of the syllable */
  p0: number;
  p1: number;
  /** pitch ratio half way, for a bend (default: straight) */
  pm?: number;
  /** consonant: p and h are breath, the others are the mouth opening */
  onset?: Onset;
  /** loudness of this syllable */
  lv?: number;
  gap?: number;
}

// ------------------------------------------------------------------ voice limit

interface Active {
  end: number;
  level: number;
  kill: () => void;
}
const active: Active[] = [];

/** True and registers if there is room (or the quietest could be stolen); false to skip. */
function claim(level: number, end: number, kill: () => void): boolean {
  const c = audioCtx();
  if (!c) return false;
  const now = c.currentTime;
  for (let i = active.length - 1; i >= 0; i--) if (active[i].end < now) active.splice(i, 1);
  if (active.length >= 3) {
    let qi = 0;
    for (let i = 1; i < active.length; i++) if (active[i].level < active[qi].level) qi = i;
    if (active[qi].level > level) return false;
    active[qi].kill();
    active.splice(qi, 1);
  }
  active.push({ end, level, kill });
  return true;
}

// ------------------------------------------------------------------ engine

function say(p: Profile, sylls: Syl[], o: { level?: number; x?: number; delay?: number; slow?: boolean; bus?: 'creatures' | 'world' } = {}) {
  const c = audioCtx();
  const b = buses();
  if (!c || !b) return;
  const level = (o.level ?? 1) * p.vol;
  if (!isFinite(p.f0)) return;
  const t0 = c.currentTime + (o.delay ?? 0);
  let total = 0;
  for (const s of sylls) total += s.dur * p.syllableMul + (s.gap ?? 0.02);
  const utter = c.createGain();
  utter.gain.value = 1;
  const ok = claim(level, t0 + total, () => utter.gain.setTargetAtTime(0, c.currentTime, 0.015));
  if (!ok) return;
  utter.connect(panTo(b[o.bus ?? 'creatures'], o.x));
  // never harsh: nothing above what a small mouth on paper would make
  const tail = c.createBiquadFilter();
  tail.type = 'lowpass';
  tail.frequency.value = p.muffle || 5200;
  tail.connect(utter);
  const rate = (o.slow ? worldRate() : 1) * pitchJitter(0.04);
  let t = t0;
  for (const s of sylls) {
    const dur = s.dur * p.syllableMul;
    const f0 = p.f0 * rate;
    const fa = f0 * s.p0;
    const fb = f0 * s.p1;
    const env = c.createGain();
    const pk = 0.5 * level * (s.lv ?? 1);
    const soft = s.onset === 'm' || s.onset === 'w' || s.onset === 'y';
    const up = Math.min(dur * 0.4, soft ? 0.03 : 0.012);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(pk, t + up);
    // a syllable swells and lets go; it is not a brick
    env.gain.linearRampToValueAtTime(pk * 0.8, t + Math.max(up + 0.002, dur - 0.035));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.02);
    env.connect(tail);

    const src = c.createGain(); // everything feeds the formants through here
    src.gain.value = 1;
    const o1 = c.createOscillator();
    if (p.wave === 'sawtooth') o1.setPeriodicWave(throat(c));
    else o1.type = p.wave;
    o1.frequency.setValueAtTime(fa, t);
    if (s.pm) o1.frequency.linearRampToValueAtTime(f0 * s.pm, t + dur * 0.45);
    o1.frequency.linearRampToValueAtTime(fb, t + dur);
    const stops: AudioScheduledSourceNode[] = [o1];
    o1.connect(src);
    if (p.vibrato) {
      const v = c.createOscillator();
      v.frequency.value = p.vibHz;
      const vg = c.createGain();
      vg.gain.value = fa * p.vibrato;
      v.connect(vg).connect(o1.frequency);
      stops.push(v);
    }
    if (p.sub) {
      const o2 = c.createOscillator();
      o2.type = 'square';
      o2.frequency.setValueAtTime(fa / 2, t);
      o2.frequency.linearRampToValueAtTime(fb / 2, t + dur);
      const sg = c.createGain();
      sg.gain.value = p.sub * 0.5;
      o2.connect(sg).connect(src);
      stops.push(o2);
    }
    if (p.growl) {
      const w = c.createOscillator();
      w.frequency.value = 38;
      const wg = c.createGain();
      wg.gain.value = p.growl * 0.4;
      w.connect(wg).connect(env.gain);
      stops.push(w);
    }
    let breath: AudioBufferSourceNode | null = null;
    if (p.breath > 0.02) {
      breath = noiseAt(c, t, dur + 0.05);
      const ng = c.createGain();
      ng.gain.value = p.breath * 0.9;
      breath.connect(ng).connect(src);
    }
    // three formants: from the consonant into the first vowel, then on to the second
    const A = FORMANT[s.from];
    const B = FORMANT[s.to];
    const lips = LIPS[s.onset ?? 'none'];
    const open = t + Math.min(0.045, dur * 0.4);
    [2.2, 1.5, 0.5].forEach((lv, i) => {
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = p.q;
      f.frequency.setValueAtTime((lips ?? A)[i] * p.fScale, t);
      if (lips) f.frequency.linearRampToValueAtTime(A[i] * p.fScale, open);
      f.frequency.linearRampToValueAtTime(B[i] * p.fScale, t + dur);
      const g = c.createGain();
      g.gain.value = lv;
      src.connect(f).connect(g).connect(env);
    });
    // the chest under the mouth
    const chest = c.createBiquadFilter();
    chest.type = 'lowpass';
    chest.frequency.value = Math.max(420, f0 * 1.6);
    const chestG = c.createGain();
    chestG.gain.value = 0.34;
    src.connect(chest).connect(chestG).connect(env);
    if (p.nasalRing) {
      // worms and headless hummers: a fixed nasal resonance
      const f3 = c.createBiquadFilter();
      f3.type = 'bandpass';
      f3.frequency.value = 260;
      f3.Q.value = 10;
      const g3 = c.createGain();
      g3.gain.value = 2 * p.nasalRing;
      src.connect(f3).connect(g3).connect(env);
    }
    for (const n of stops) {
      n.start(t);
      n.stop(t + dur + 0.06);
    }
    // consonant burst
    if (s.onset === 'h' || s.onset === 'p') {
      const n = noiseAt(c, t, 0.05);
      const bp = c.createBiquadFilter();
      bp.type = s.onset === 'h' ? 'bandpass' : 'highpass';
      bp.frequency.value = s.onset === 'h' ? 2600 : 1800;
      bp.Q.value = 0.8;
      const cg = c.createGain();
      cg.gain.setValueAtTime(0.0001, Math.max(0, t - 0.004));
      cg.gain.exponentialRampToValueAtTime((s.onset === 'h' ? 0.22 : 0.3) * level, t + 0.003);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + (s.onset === 'h' ? 0.07 : 0.025));
      n.connect(bp).connect(cg).connect(tail);
    }
    t += dur + (s.gap ?? 0.02);
  }
}

// ------------------------------------------------------------------ utterances

const lastSaid = new Map<number, number>();
/** A creature that talks constantly becomes noise: per-creature gap, except the big moments. */
function quiet(cr: Creature, gap: number): boolean {
  const c = audioCtx();
  if (!c) return true;
  const now = c.currentTime;
  const last = lastSaid.get(cr.id) ?? -99;
  if (now - last < gap) return true;
  lastSaid.set(cr.id, now);
  return false;
}

function pick(p: Profile, i: number): [Vowel, Vowel, number] {
  return p.syl[((i % p.syl.length) + p.syl.length) % p.syl.length] ?? ['a', 'o', 1];
}

const counters = new Map<number, number>();
const nextIdx = (cr: Creature) => {
  const n = counters.get(cr.id) ?? 0;
  counters.set(cr.id, n + 1);
  return n;
};

export type Mood = 'happy' | 'ow' | 'effort' | 'wah' | 'boast' | 'sleepy';
const PLAIN: Onset[] = ['b', 'd', 'w', 'm', 'y', 'g'];

/** A mumbled word in this creature's own language, `n` syllables, always the same for one seed. */
function word(p: Profile, n: number, from = 0): Syl[] {
  const out: Syl[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b, r] = pick(p, from + i);
    out.push({ from: a, to: b, dur: 0.095, p0: r, p1: r * 1.03, onset: PLAIN[Math.floor(r * 97 + i * 3 + from) % PLAIN.length], gap: 0.015 });
  }
  return out;
}

/**
 * Feelings (audio.md §4). Each has a few shapes that take turns, so ten bumps in a row do not
 * sound like one sample. The contour carries the meaning; the vowels stay the creature's own.
 */
export function creatureFeels(cr: Creature, mood: Mood, x?: number, delay = 0, slow = false) {
  const gaps: Record<Mood, number> = { happy: 0.5, ow: 0.35, effort: 0.7, wah: 0.2, boast: 0.4, sleepy: 1.5 };
  if (quiet(cr, gaps[mood])) return;
  const p = profileOf(cr);
  const k = nextIdx(cr) % 3;
  const o = { x, delay, slow, level: cr.kind === 'headless' ? 0.8 : 1 };
  const go = (s: Syl[], lv = 1, q = p) => say(q, s, { ...o, level: o.level * lv });
  switch (mood) {
    case 'happy':
      if (k === 0) {
        // giggle: heh-heh-heh-hee
        go([0, 1, 2, 3].map((i) => ({ from: i === 3 ? 'e' : 'a', to: i === 3 ? 'i' : 'e', dur: i === 3 ? 0.14 : 0.065, p0: 1.25 + 0.06 * i, p1: 1.1 + 0.1 * i, onset: 'h', gap: 0.035, lv: 0.75 + 0.08 * i }) as Syl), 0.95);
      } else if (k === 1) {
        // "weee!"
        go([{ from: 'u', to: 'i', dur: 0.34, p0: 0.95, pm: 1.6, p1: 1.4, onset: 'w' }], 0.3, { ...p, vibrato: Math.max(p.vibrato, 0.03), vibHz: 7 });
      } else {
        const s = word(p, 3);
        s.forEach((q, i) => ((q.p0 *= 1.05 + 0.13 * i), (q.p1 = q.p0 * 1.12), (q.dur = i === 2 ? 0.15 : 0.08)));
        go(s, 0.95);
      }
      break;
    case 'ow':
      if (k === 0) go([{ from: 'a', to: 'u', dur: 0.2, p0: 1.3, pm: 1.55, p1: 0.8 }]);
      else if (k === 1) go([{ from: 'o', to: 'i', dur: 0.15, p0: 1.05, pm: 1.5, p1: 1.2, onset: 'y' }]);
      else go([{ from: 'a', to: 'a', dur: 0.07, p0: 1.45, p1: 1.35, gap: 0.03 }, { from: 'a', to: 'o', dur: 0.13, p0: 1.3, p1: 0.9 }]);
      break;
    case 'effort':
      if (k < 2) go([{ from: 'u', to: 'a', dur: 0.08, p0: 1.12 + 0.06 * k, p1: 0.98, onset: 'h' }], 0.85);
      else go([{ from: 'n', to: 'e', dur: 0.2, p0: 0.86, pm: 0.92, p1: 1.2, onset: 'm' }], 0.8, { ...p, growl: Math.max(p.growl, 0.3) });
      break;
    case 'wah':
      // a wobbling wail that runs out of breath
      go(
        k === 1
          ? [{ from: 'a', to: 'a', dur: 0.16, p0: 1.1, pm: 1.5, p1: 1.4, onset: 'w' }, { from: 'a', to: 'a', dur: 0.14, p0: 1.35, p1: 1.15, onset: 'h' }, { from: 'a', to: 'u', dur: 0.26, p0: 1.2, p1: 0.75, onset: 'h', lv: 0.8 }]
          : [{ from: 'u', to: 'a', dur: 0.14, p0: 0.95, pm: 1.4, p1: 1.5, onset: 'w' }, { from: 'a', to: 'o', dur: 0.36, p0: 1.48, pm: 1.25, p1: 0.72, gap: 0 }],
        1,
        { ...p, vibrato: Math.max(p.vibrato, 0.045), vibHz: 7.5 },
      );
      break;
    case 'boast': {
      if (k === 2) go([{ from: 'a', to: 'a', dur: 0.09, p0: 1, p1: 1, onset: 'd', gap: 0.05 }, { from: 'a', to: 'a', dur: 0.42, p0: 1.5, pm: 1.52, p1: 1.44, onset: 'd' }], 1, { ...p, vibrato: 0.025, vibHz: 6 });
      else {
        const s = word(p, 3, 4);
        s.forEach((q, i) => ((q.p0 = [1.05, 0.9, 1.4][i]), (q.p1 = [1, 0.92, 1.12][i]), (q.dur = [0.09, 0.08, 0.24][i])));
        go(s);
      }
      break;
    }
    case 'sleepy':
      if (k === 0) go([{ from: 'a', to: 'o', dur: 0.75, p0: 0.95, pm: 1.2, p1: 0.6, onset: 'h' }, { from: 'm', to: 'm', dur: 0.24, p0: 0.7, p1: 0.62, gap: 0.05, lv: 0.6 }], 0.5, { ...p, breath: Math.max(p.breath, 0.25), growl: 0 });
      else go([{ from: 'm', to: 'n', dur: 0.4, p0: 0.75, pm: 0.82, p1: 0.62, gap: 0.12 }, { from: 'u', to: 'm', dur: 0.3, p0: 0.68, p1: 0.6, onset: 'h', lv: 0.7 }], 0.45, { ...p, breath: Math.max(p.breath, 0.2), growl: 0 });
      break;
  }
}

/** The first word of a life: a small gasp, then its name in its own language, going up. */
export function creatureHello(cr: Creature, x?: number, delay = 0) {
  lastSaid.set(cr.id, audioCtx()?.currentTime ?? 0);
  const p = profileOf(cr);
  const w = word(p, 2);
  w[0].dur = 0.1;
  w[1].dur = 0.2;
  w[1].pm = w[1].p0 * 1.35;
  w[1].p1 = w[1].p0 * 1.55;
  say(p, [{ from: 'a', to: 'a', dur: 0.06, p0: 1.1, p1: 1.25, onset: 'h', gap: 0.07, lv: 0.6 }, ...w], { level: 1, x, delay });
}

export type Utter = 'birth' | 'effort' | 'mode' | 'strain' | 'wah' | 'happy' | 'graft' | 'gasp';

/** Make a creature talk. x is the world x for panning; `slow` follows slow-time pitch. */
export function creatureSays(cr: Creature, what: Utter, x?: number, delayS = 0, slow = false) {
  const p = profileOf(cr);
  const lvl = (v: number) => v * (cr.kind === 'headless' ? 0.8 : 1);
  switch (what) {
    case 'birth': {
      // first gasp (an inhale of breath) then two syllables, rising at the end
      lastSaid.set(cr.id, audioCtx()?.currentTime ?? 0);
      const [a1, b1, r1] = pick(p, 0);
      const [a2, b2, r2] = pick(p, 1);
      say(p, [{ from: a1, to: b1, dur: 0.1, p0: r1, p1: r1 * 1.04, onset: 'h' }, { from: a2, to: b2, dur: 0.13, p0: r2, p1: r2 * 1.22, gap: 0.03 }], { level: lvl(1), x, delay: delayS, slow });
      break;
    }
    case 'effort': {
      if (quiet(cr, 0.9)) return;
      const i = nextIdx(cr);
      // "hup!"
      say(p, [{ from: 'u', to: 'a', dur: 0.075, p0: 1.1 + (i % 3) * 0.04, p1: 1.0, onset: 'h' }], { level: lvl(0.85), x, delay: delayS, slow });
      break;
    }
    case 'mode': {
      if (quiet(cr, 2.6)) return;
      const [a, b, r] = pick(p, nextIdx(cr) + 2);
      say(p, [{ from: a, to: b, dur: 0.085, p0: r, p1: r * 1.08 }], { level: lvl(0.7), x, delay: delayS, slow });
      break;
    }
    case 'strain': {
      if (quiet(cr, 3.2)) return;
      // a held "nnngh": nasal murmur with a pitch sag
      say({ ...p, growl: Math.max(p.growl, 0.45), sub: Math.max(p.sub, 0.3) }, [{ from: 'n', to: 'm', dur: 0.55, p0: 0.9, p1: 0.72 }], { level: lvl(0.75), x, delay: delayS, slow });
      break;
    }
    case 'wah': {
      lastSaid.set(cr.id, audioCtx()?.currentTime ?? 0);
      // "wah!": a quick u-to-a swoop up and a wail down
      say(p, [{ from: 'u', to: 'a', dur: 0.1, p0: 1.0, p1: 1.35 }, { from: 'a', to: 'o', dur: 0.2, p0: 1.35, p1: 0.9 }], { level: lvl(1), x, delay: delayS, slow });
      break;
    }
    case 'graft': {
      if (quiet(cr, 0.8)) return;
      say(p, [{ from: 'o', to: 'e', dur: 0.09, p0: 0.95, p1: 1.25 }], { level: lvl(0.8), x, delay: delayS, slow });
      break;
    }
    case 'gasp': {
      say(p, [{ from: 'a', to: 'a', dur: 0.1, p0: 1, p1: 1.1, onset: 'h' }], { level: lvl(0.7), x, delay: delayS, slow });
      break;
    }
    case 'happy': {
      lastSaid.set(cr.id, audioCtx()?.currentTime ?? 0);
      // a happy trill: four quick syllables stepping up
      const s: Syl[] = [];
      for (let i = 0; i < 4; i++) {
        const r = 0.95 + i * 0.1;
        s.push({ from: i % 2 ? 'i' : 'a', to: i % 2 ? 'a' : 'i', dur: 0.075, p0: r, p1: r * 1.1, gap: 0.03 });
      }
      say(p, s, { level: lvl(0.9), x, delay: delayS, slow });
      break;
    }
  }
}

/** Little Guy: tiny "aaa!", "yay!", "hm?" and a squeak. */
export function guySays(what: 'die' | 'yay' | 'hm' | 'squeak' | 'ooh' | 'eek' | 'whee' | 'phew', x?: number, delayS = 0) {
  const p = GUY_PROFILE;
  switch (what) {
    case 'die':
      // "aaa!": a short scream sliding down
      say({ ...p, vibrato: 0.05, vibHz: 9 }, [{ from: 'a', to: 'o', dur: 0.5, p0: 1.15, p1: 0.62 }], { level: 0.55, x, delay: delayS });
      break;
    case 'yay':
      say(p, [{ from: 'e', to: 'i', dur: 0.1, p0: 1.0, p1: 1.15 }, { from: 'e', to: 'i', dur: 0.2, p0: 1.3, p1: 1.55, gap: 0.04 }], { level: 0.95, x, delay: delayS });
      break;
    case 'hm':
      say(p, [{ from: 'm', to: 'm', dur: 0.1, p0: 0.8, p1: 0.8 }, { from: 'm', to: 'e', dur: 0.14, p0: 0.85, p1: 1.15, gap: 0.03 }], { level: 0.8, x, delay: delayS });
      break;
    case 'ooh':
      say(p, [{ from: 'u', to: 'o', dur: 0.2, p0: 0.85, pm: 1.2, p1: 1.02, onset: 'w' }], { level: 0.8, x, delay: delayS });
      break;
    case 'eek':
      say({ ...p, vibrato: 0.05, vibHz: 11 }, [{ from: 'i', to: 'i', dur: 0.09, p0: 1.3, p1: 1.4, gap: 0.03 }, { from: 'i', to: 'a', dur: 0.2, p0: 1.5, p1: 1.25 }], { level: 0.85, x, delay: delayS });
      break;
    case 'whee':
      say({ ...p, vibrato: 0.03 }, [{ from: 'u', to: 'i', dur: 0.42, p0: 0.85, pm: 1.35, p1: 1.15, onset: 'w' }], { level: 0.75, x, delay: delayS });
      break;
    case 'phew':
      say({ ...p, breath: 0.4 }, [{ from: 'i', to: 'u', dur: 0.26, p0: 1.05, p1: 0.62, onset: 'h' }], { level: 0.75, x, delay: delayS });
      break;
    case 'squeak':
      say(p, [{ from: 'i', to: 'i', dur: 0.07, p0: 1.4, p1: 1.7 }], { level: 1.4, x, delay: delayS });
      break;
  }
}

/** Ninja: "hyah!" at the leap. */
export function ninjaSays(x?: number) {
  say(NINJA_PROFILE, [{ from: 'i', to: 'a', dur: 0.085, p0: 1.0, p1: 1.25, onset: 'h' }, { from: 'a', to: 'o', dur: 0.2, p0: 1.25 + rnd(-0.03, 0.03), p1: 0.85, gap: 0.0 }], { level: 0.95, x, bus: 'world', slow: true });
}

/** The Sumo bully: a deep "hoh!" as it starts to shove, a lower "hmph" when it stamps. */
export const BULLY_PROFILE: Profile = { ...GUY_PROFILE, f0: 88, wave: 'sawtooth', q: 5, fScale: 0.78, sub: 0.5, growl: 0.25, breath: 0.12, vol: 1.15 };
export function bullySays(what: 'hoh' | 'hmph', x?: number) {
  if (what === 'hoh') say(BULLY_PROFILE, [{ from: 'o', to: 'a', dur: 0.16, p0: 1.05, p1: 1.25, onset: 'h' }, { from: 'a', to: 'o', dur: 0.26, p0: 1.25, p1: 0.8, gap: 0.0 }], { level: 0.9, x, bus: 'world', slow: true });
  else say(BULLY_PROFILE, [{ from: 'u', to: 'o', dur: 0.2, p0: 0.95, p1: 0.78 }], { level: 0.7, x, bus: 'world', slow: true });
}
