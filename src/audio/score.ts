// The walk's music (audio.md §5): one tune, THEME, played by a different little band in every
// place. A step sequencer on the audio clock triggers recorded instruments (kit.ts), so places
// change on the bar without a gap, the tune starts when the first creature is born, the drums
// come in when the Eraser wakes, and danger adds its own layer and pushes the tempo.
import { audioCtx, buses, noise, SCORE_TRIM } from './mixer';
import { hit, have, note, want, type Inst } from './kit';
import { bars, chordOf, snap, THEME, tones, under, voicing, type Bar, type Chord } from './songs';
import { theremin, whistle } from './toys';

const LOOKAHEAD = 0.22;
/** the walk's loudness as a whole (audio.md §7) */
const OUT = 1.06;

// --------------------------------------------------------------- one room for all players

let hall: { c: BaseAudioContext; inn: GainNode } | null = null;
/** A small wooden room shared by the walk music and the band. */
export function roomSend(): GainNode | null {
  const c = audioCtx();
  const b = buses();
  if (!c || !b) return null;
  if (hall?.c === c) return hall.inn;
  const n = Math.floor(c.sampleRate * 0.9);
  const ir = c.createBuffer(2, n, c.sampleRate);
  const src = noise().getChannelData(0);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      // it darkens as it dies, like a room with curtains
      const k = 0.55 - 0.45 * u;
      lp += (src[(i * (ch ? 1 : 1) + ch * 30011) % src.length] - lp) * k;
      d[i] = lp * Math.pow(1 - u, 1.5) * Math.exp(-5.5 * u) * (i < 300 ? i / 300 : 1);
    }
  }
  const conv = c.createConvolver();
  conv.buffer = ir;
  const inn = c.createGain();
  inn.gain.value = 1;
  const back = c.createGain();
  back.gain.value = 0.9;
  inn.connect(conv).connect(back).connect(b.music);
  hall = { c, inn };
  return inn;
}

export interface Desk {
  /** fade the whole desk, its room included */
  fade(v: number, tc: number): void;
  /** a channel at a stereo position, with its share of the room */
  chan(name: string, pan: number, wet?: number): AudioNode;
}
/** A little mixing desk into the Music bus. Channels are made once and kept. */
export function desk(trim: number): Desk | null {
  const c = audioCtx();
  const b = buses();
  const send = roomSend();
  if (!c || !b || !send) return null;
  const out = c.createGain();
  out.gain.value = trim * SCORE_TRIM;
  // phones cannot play the bottom octave and it eats the headroom of everything else
  const floor = c.createBiquadFilter();
  floor.type = 'lowshelf';
  floor.frequency.value = 130;
  floor.gain.value = -5;
  const rumble = c.createBiquadFilter();
  rumble.type = 'highpass';
  rumble.frequency.value = 48;
  out.connect(rumble).connect(floor).connect(b.music);
  const wetOut = c.createGain();
  wetOut.gain.value = trim * SCORE_TRIM;
  wetOut.connect(send);
  const chans = new Map<string, AudioNode>();
  return {
    fade(v, tc) {
      for (const g of [out, wetOut]) {
        g.gain.cancelScheduledValues(c.currentTime);
        g.gain.setTargetAtTime(v * trim * SCORE_TRIM, c.currentTime, tc);
      }
    },
    chan(name, pan, wet = 0.22) {
      const hitc = chans.get(name);
      if (hitc) return hitc;
      const g = c.createGain();
      let tail: AudioNode = g;
      if (c.createStereoPanner) {
        const p = c.createStereoPanner();
        p.pan.value = pan;
        g.connect(p);
        tail = p;
      }
      tail.connect(out);
      const s = c.createGain();
      s.gain.value = wet;
      tail.connect(s).connect(wetOut);
      chans.set(name, g);
      return g;
    },
  };
}

// ----------------------------------------------------------------------- the arrangements

type Lead = { inst: Inst | 'mouth' | 'theremin'; oct: number; gain: number; rel?: number; len?: number };
interface Comp {
  inst: Inst;
  /** 16 steps: digits are loudness, '.' rests */
  pat: string;
  how: 'strum' | 'block' | 'arp';
  low: number;
  gain: number;
  pan: number;
  len: number;
}
interface Arr {
  id: string;
  /** semitones from C the band plays in */
  key: number;
  mode: 'major' | 'minor' | 'lydian';
  bpm: number;
  swing?: number;
  leads: Lead[]; // by turn: opening, answer, middle
  /** doubles the tune quietly on the repeats */
  shadow?: Lead;
  comp: Comp[];
  /** bass steps: 1 root, 5 fifth, 3 third, 8 octave, a: approach to the next bar */
  bass: { inst: Inst; pat: string; low: number; gain: number; len: number };
  /** long notes behind the tune */
  counter?: { inst: Inst; low: number; gain: number };
  /** percussion that is always there, and what joins when the Eraser is awake */
  drums: Record<string, string>;
  beat: Record<string, string>;
  bells?: number;
}

const ARR: Arr[] = [
  {
    id: 'meadow',
    key: 0,
    mode: 'major',
    bpm: 112,
    leads: [{ inst: 'mouth', oct: 12, gain: 0.115 }, { inst: 'whistle', oct: 12, gain: 0.3 }, { inst: 'clar', oct: 0, gain: 0.5 }],
    shadow: { inst: 'glock', oct: 12, gain: 0.2 },
    comp: [
      { inst: 'pizz', pat: '....7.......7...', how: 'block', low: 60, gain: 0.34, pan: -0.35, len: 0.4 },
      { inst: 'uke', pat: '6...3.5...5.3.4.', how: 'strum', low: 59, gain: 0.24, pan: 0.32, len: 0.35 },
    ],
    bass: { inst: 'bass', pat: '1.......5.....a.', low: 31, gain: 0.72, len: 0.5 },
    drums: { shake: '4.2.4.2.4.2.4.2.' },
    beat: { kick: '6.......6.......', brush: '....7.......7..3', brush2: '3.....3...3.....' },
  },
  {
    id: 'seaside',
    key: -7,
    mode: 'major',
    bpm: 108,
    swing: 0,
    leads: [{ inst: 'harmo', oct: 12, gain: 0.42, rel: 0.09 }, { inst: 'marim', oct: 12, gain: 0.55 }, { inst: 'harmo', oct: 12, gain: 0.42, rel: 0.09 }],
    shadow: { inst: 'harmo', oct: 0, gain: 0.2, rel: 0.09 },
    comp: [
      { inst: 'uke', pat: '7...4.6...5.4.6.', how: 'strum', low: 60, gain: 0.34, pan: 0.3, len: 0.28 },
      { inst: 'marim', pat: '..4...4..4....4.', how: 'arp', low: 65, gain: 0.3, pan: -0.4, len: 0.3 },
    ],
    bass: { inst: 'bass', pat: '1.....5.8.....5.', low: 29, gain: 0.72, len: 0.35 },
    drums: { shake: '5.3.5.35.35.5.3.', bongH: '..5.....5..4....' },
    beat: { kick: '7.....5.7.....4.', bongL: '......6.......63', wood: '6..5..5...5.5...' },
  },
  {
    id: 'woods',
    key: -5,
    mode: 'major',
    bpm: 104,
    swing: 0.26,
    leads: [{ inst: 'clar', oct: 0, gain: 0.52 }, { inst: 'bsn', oct: -12, gain: 0.62, len: 1.4 }, { inst: 'hoot', oct: 12, gain: 0.36 }],
    comp: [
      { inst: 'marim', pat: '6.3.5.3.6.3.5.3.', how: 'arp', low: 55, gain: 0.36, pan: -0.35, len: 0.3 },
      { inst: 'pizz', pat: '......6.......6.', how: 'block', low: 59, gain: 0.3, pan: 0.35, len: 0.3 },
    ],
    bass: { inst: 'bsn', pat: '1...5...1...5.a.', low: 38, gain: 0.55, len: 0.3 },
    counter: { inst: 'clar', low: 64, gain: 0.15 },
    drums: { logL: '5.......5.......', logH: '......4.......43' },
    beat: { kick: '6.......6.......', wood: '....6.......6...', brush: '..4...4...4...4.', wood2: '..........4..4..' },
  },
  {
    id: 'night',
    key: 3,
    mode: 'major',
    bpm: 92,
    swing: 0.12,
    leads: [{ inst: 'vibes', oct: 0, gain: 0.76, rel: 0.7 }, { inst: 'hoot', oct: 0, gain: 0.5, rel: 0.2 }, { inst: 'clar', oct: 0, gain: 0.48 }],
    comp: [{ inst: 'kalim', pat: '6...4...5...4...', how: 'arp', low: 63, gain: 0.46, pan: 0.35, len: 0.9 }],
    bass: { inst: 'bass', pat: '1...........5...', low: 31, gain: 0.55, len: 0.9 },
    counter: { inst: 'clar', low: 57, gain: 0.19 },
    drums: { tri: '3...............' },
    beat: { kick: '5.........4.....', brush: '....4.......4...', shake: '..2...2...2...2.' },
  },
  {
    id: 'snow',
    key: 2,
    mode: 'major',
    bpm: 116,
    swing: 0,
    leads: [{ inst: 'glock', oct: 12, gain: 0.42 }, { inst: 'pizz', oct: 0, gain: 0.62 }, { inst: 'clar', oct: 0, gain: 0.42 }],
    shadow: { inst: 'vibes', oct: 0, gain: 0.24 },
    comp: [
      { inst: 'pizz', pat: '..5...5...5...5.', how: 'block', low: 62, gain: 0.28, pan: -0.35, len: 0.25 },
      { inst: 'kalim', pat: '5...3...4...3.3.', how: 'arp', low: 69, gain: 0.22, pan: 0.4, len: 0.5 },
    ],
    bass: { inst: 'bass', pat: '1...5...1...5...', low: 33, gain: 0.62, len: 0.35 },
    counter: { inst: 'clar', low: 57, gain: 0.14 },
    drums: { sleigh: '6...6...6...6...', sleigh2: '..3...3...3...3.' },
    beat: { kick: '6.......6.......', snare: '............2.2.', brush: '....5.......5...', wood: '..4...4...4...4.' },
  },
  {
    id: 'volcano',
    key: 0,
    mode: 'minor',
    bpm: 118,
    swing: 0.16,
    leads: [{ inst: 'bsn', oct: -12, gain: 0.75, len: 1.3 }, { inst: 'clar', oct: 0, gain: 0.5 }, { inst: 'harmo', oct: 0, gain: 0.36, rel: 0.08 }],
    shadow: { inst: 'marim', oct: 0, gain: 0.4 },
    comp: [
      { inst: 'pizz', pat: '....7.......7...', how: 'block', low: 60, gain: 0.36, pan: -0.35, len: 0.22 },
      { inst: 'marim', pat: '......4.......4.', how: 'block', low: 60, gain: 0.24, pan: 0.35, len: 0.2 },
    ],
    bass: { inst: 'tuba', pat: '1.......5.....a.', low: 34, gain: 0.6, len: 0.4 },
    drums: { tomL: '6..........4....', cow: '....3.......3...' },
    beat: { kick: '7.......7.......', tomH: '......4.....5.4.', snare: '....4.......4...', guiro: '........4.......' },
  },
  {
    id: 'space',
    key: 4,
    mode: 'lydian',
    bpm: 104,
    swing: 0,
    leads: [{ inst: 'theremin', oct: 0, gain: 0.12 }, { inst: 'vibes', oct: 0, gain: 0.5, rel: 0.6 }, { inst: 'theremin', oct: 0, gain: 0.12 }],
    shadow: { inst: 'glock', oct: 12, gain: 0.18 },
    comp: [
      { inst: 'vibes', pat: '5.3.4.3.5.3.4.3.', how: 'arp', low: 64, gain: 0.22, pan: -0.4, len: 0.6 },
      { inst: 'kalim', pat: '..4..4....4..4..', how: 'arp', low: 71, gain: 0.24, pan: 0.45, len: 0.6 },
    ],
    bass: { inst: 'bass', pat: '1.....1...5.....', low: 28, gain: 0.62, len: 0.6 },
    drums: { hat: '..3...3...3...3.', tri: '4...............' },
    beat: { kick: '6.....5...6.....', clap: '....4.......4...', hat2: '3.3.3.3.3.3.3.33' },
  },
  {
    id: 'home',
    key: 0,
    mode: 'major',
    bpm: 76,
    swing: 0.18,
    leads: [{ inst: 'kalim', oct: 0, gain: 0.55, rel: 0.6 }, { inst: 'vibes', oct: 0, gain: 0.42, rel: 0.8 }, { inst: 'clar', oct: -12, gain: 0.34 }],
    comp: [{ inst: 'uke', pat: '5...3...4...3...', how: 'arp', low: 59, gain: 0.26, pan: 0.3, len: 0.7 }],
    bass: { inst: 'bass', pat: '1.......5.......', low: 31, gain: 0.48, len: 0.9 },
    drums: {},
    beat: {},
  },
  {
    id: 'duel',
    key: 2,
    mode: 'major',
    bpm: 122,
    swing: 0,
    leads: [{ inst: 'harmo', oct: 0, gain: 0.44, rel: 0.08 }, { inst: 'clar', oct: 0, gain: 0.52 }, { inst: 'mouth', oct: 12, gain: 0.11 }],
    shadow: { inst: 'glock', oct: 12, gain: 0.22 },
    comp: [{ inst: 'pizz', pat: '....7.......7...', how: 'block', low: 62, gain: 0.36, pan: -0.3, len: 0.25 }],
    bass: { inst: 'tuba', pat: '1.......5...5.a.', low: 34, gain: 0.6, len: 0.35 },
    drums: { snare: '5..34...5..34.33', kick: '7.......7.......' },
    beat: { cow: '..3...3...3...3.' },
  },
];

const PITCHED: (Inst | string)[] = ['pizz', 'uke', 'bass', 'glock', 'whistle', 'hoot', 'clar', 'harmo', 'tuba', 'marim', 'vibes', 'kalim', 'bsn'];
const needs = (a: Arr) => [...new Set(['drums', a.bass.inst, ...a.leads.map((l) => l.inst), ...a.comp.map((q) => q.inst), a.counter?.inst, a.shadow?.inst].filter((s): s is string => !!s && (s === 'drums' || PITCHED.includes(s))))];

/** The tune in the place's mode. Minor borrows from C minor but keeps its leading note; the
 *  space version lifts every F, so nothing ever quite lands. */
const scored = new Map<string, Bar[]>();
function written(mode: Arr['mode']): Bar[] {
  let b = scored.get(mode);
  if (b) return b;
  b = bars(THEME);
  if (mode !== 'major') {
    const minorChord: Record<string, string> = { C: 'Cm', C7: 'C7', Am: 'Ab', F: 'Fm', Dm: 'Fm', A7: 'Ab' };
    const lydChord: Record<string, string> = { F: 'D7', Dm: 'D', G7: 'G', C7: 'C' };
    b = b.map((q) => {
      const chords = q.chords.map((c): Chord => chordOf((mode === 'minor' ? minorChord : lydChord)[c.name] ?? c.name));
      return {
        ...q,
        chords,
        tune: q.tune.map((n) => {
          const p = n.midi % 12;
          const was = q.chords[n.at].name;
          let d = 0;
          if (mode === 'minor') {
            if (p === 4 && was !== 'C7') d = -1;
            else if (p === 9 && was !== 'D7') d = -1;
            else if (p === 1) d = -1;
            else if (p === 11 && was === 'Am') d = -1;
          } else if (p === 5) d = 1;
          else if (p === 10) d = 1;
          return { ...n, midi: n.midi + d };
        }),
      };
    });
  }
  scored.set(mode, b);
  return b;
}

// ----------------------------------------------------------------------------- the player

export interface ScoreState {
  /** 0..6 a place, 7 home, 8 duel */
  arr: number;
  /** the tune plays (a creature has been born) */
  tune: boolean;
  /** the drums play (the Eraser is awake) */
  beat: boolean;
  danger: number;
}
export const HOME = 7;
export const DUEL = 8;

let D: Desk | null = null;
let deskCtx: BaseAudioContext | null = null;
let playing = false;
let cur = 0;
let step = 0;
let bar = 0;
let pass = 0;
let next = 0;
let tune = false;
let lastLead = 72;
let tension = 0;
let bpm = 112;
let fresh = true;

export const scoreNeeds = (i: number) => needs(ARR[i] ?? ARR[0]);
export const scorePlaying = () => playing;

/** The chord sounding now, transposed: jingles and pickups are played in tune with it. */
export function nowChord(): { chord: Chord; key: number } {
  const b = written(ARR[cur].mode);
  return { chord: b[bar % b.length].chords[Math.min(7, step >> 1)], key: playing ? ARR[cur].key : 0 };
}
/** Seconds until the next sixteenth of the music (0 when it is silent). */
export function nextStep(): number {
  const c = audioCtx();
  if (!c || !playing) return 0;
  const s = 15 / bpm;
  let t = next;
  while (t - s > c.currentTime + 0.005) t -= s;
  return Math.max(0, Math.min(s, t - c.currentTime));
}

export function startScore(delay = 0.05) {
  const c = audioCtx();
  if (!c) return;
  if (deskCtx !== c) (D = desk(OUT)), (deskCtx = c), (playing = false);
  if (playing || !D) return;
  playing = true;
  fresh = true;
  step = 0;
  bar = 0;
  pass = 0;
  tune = false;
  next = c.currentTime + delay;
  D.fade(1, 0.05);
}

/** Cut the band off: everybody stops playing at once. */
export function stopScore(tc = 0.05) {
  const c = audioCtx();
  if (!c || !playing || !D) return;
  playing = false;
  D.fade(0, tc);
}

const vel = (ch: string) => (ch >= '1' && ch <= '9' ? (+ch / 7) ** 1.4 : 0);

/** Call every frame. */
export function scoreFrame(s: ScoreState) {
  const c = audioCtx();
  if (!c || !playing || !D) return;
  const now = c.currentTime;
  if (next < now - 0.05) next = now + 0.03; // the page slept: pick the tune up where it stopped
  const to = Math.max(0, Math.min(1, (s.danger - 0.2) / 0.7));
  tension += (to - tension) * 0.03;
  let guard = 0;
  while (next < now + LOOKAHEAD && guard++ < 24) {
    if (step === 0) barStart(s);
    const A = ARR[cur];
    bpm = A.bpm * (1 + 0.09 * tension);
    const s16 = 15 / bpm;
    const sw = A.swing ?? THEME.swing;
    const q = step % 4;
    playStep(A, s, next + sw * s16 * (q === 2 ? 2 : q === 0 ? 0 : 1) + (Math.random() - 0.5) * 0.006, s16);
    next += s16;
    if (++step === 16) {
      step = 0;
      bar++;
      if (bar >= 32) (bar = 0), pass++;
    }
  }
}

function barStart(s: ScoreState) {
  if (s.arr !== cur || fresh) {
    const n = scoreNeeds(s.arr);
    if (have(...n)) {
      cur = s.arr;
      lastLead = 72 + ARR[cur].key;
    } else void want(...n);
  }
  if (s.tune && !tune) (bar = 0), (pass = 0); // somebody was born: the tune begins
  if (!s.tune) bar %= 4; // until then the band just walks on the spot
  tune = s.tune;
  fresh = false;
}

function lead(L: Lead, m: number, t: number, dur: number, gain: number, D: Desk) {
  const g = L.gain * gain;
  const d = dur * (L.len ?? 1);
  if (L.inst === 'mouth') whistle(m + L.oct, t, d * 0.92, g, D.chan('lead', 0.05, 0.3), lastLead + L.oct);
  else if (L.inst === 'theremin') theremin(m + L.oct, lastLead + L.oct, t, d * 0.97, g, D.chan('lead', 0.05, 0.3));
  else note(L.inst, m + L.oct, t, d * 0.95, g, D.chan('lead', 0.05, 0.3), L.rel ?? 0.12);
}

function playStep(A: Arr, s: ScoreState, t: number, s16: number) {
  const D_ = D!;
  const all = written(A.mode);
  const b = all[bar % all.length];
  const ei = step >> 1;
  const on8 = step % 2 === 0;
  const chord = b.chords[ei];
  const k = A.key;
  const quiet = 1 - 0.3 * tension;

  // ---- the tune
  if (tune && on8) {
    // form ABCB; every second time round the last verse belongs to the band alone
    const verse = bar >> 3;
    const rest = pass % 2 === 1 && verse === 3 && b.n < 4;
    const L = A.leads[[pass % 2, (pass + 1) % 2, 2, pass % 2][verse]];
    if (!rest)
      for (const n of b.tune)
        if (n.at === ei) {
          const dur = n.len * 2 * s16;
          const accent = (n.at % 4 === 0 ? 1 : 0.86) * (0.95 + 0.1 * Math.random());
          lead(L, n.midi + k, t, dur, accent * quiet, D_);
          if (A.shadow && (verse === 1 || verse === 3)) {
            const m = verse === 3 && A.shadow.oct <= 0 ? under(chord, n.midi) : n.midi;
            const h = A.shadow;
            note(h.inst as Inst, m + k + h.oct, t + 0.006, dur * 0.9, h.gain * accent * quiet, D_.chan('shadow', -0.18, 0.3), h.rel ?? 0.14);
          }
          lastLead = n.midi + k;
        }
  }

  // ---- the chords
  A.comp.forEach((q, qi) => {
    const v = vel(q.pat[step]);
    if (!v) return;
    const ch = D_.chan('comp' + qi, q.pan);
    const vs = voicing(chord, q.low - k > 0 ? q.low - k : q.low);
    const g = q.gain * v * (tune ? 1 : 0.9);
    const dur = q.len;
    if (q.how === 'arp') {
      const count = [...q.pat.slice(0, step)].filter((z) => z !== '.').length;
      const seq = [0, 2, 1, 2, 0, 1, 2, 1];
      const m = vs[seq[count % 8] % vs.length] + k + (count % 8 === 4 ? 12 : 0);
      note(q.inst, m, t, dur, g, ch, 0.25);
    } else
      vs.forEach((m, i) => {
        const up = q.how === 'strum' && step % 4 === 2;
        note(q.inst, m + k, t + (q.how === 'strum' ? (up ? vs.length - 1 - i : i) * 0.014 : i * 0.003), dur, g * (1 - i * 0.08), ch, 0.12);
      });
  });

  // ---- the bass
  const bs = A.bass.pat[step];
  if (bs !== '.') {
    const root = low(chord.root + k, A.bass.low);
    let m = root;
    if (bs === '5') m = low(chord.root + chord.fifth + k, A.bass.low);
    else if (bs === '3') m = low(chord.root + chord.third + k, A.bass.low);
    else if (bs === '8') m = root + 12;
    else if (bs === 'a') {
      const nb = all[(tune ? bar + 1 : (bar + 1) % 4) % all.length].chords[0];
      const to = low(nb.root + k, A.bass.low);
      m = to === root ? low(chord.root + chord.fifth + k, A.bass.low) : to + (to > root ? -1 : 1);
    }
    note(A.bass.inst, m, t, A.bass.len, A.bass.gain * (step === 0 ? 1 : 0.86), D_.chan('bass', 0, 0.08), 0.1);
  }

  // ---- long notes
  if (A.counter && tune && step === 0 && b.n % 2 === 0) {
    const m = snap(chord, A.counter.low + 5, 1);
    note(A.counter.inst, m + k, t, 28 * s16, A.counter.gain, D_.chan('counter', -0.25, 0.4), 0.5, 0.18);
  }

  // ---- percussion
  const dr = D_.chan('drums', 0.12, 0.12);
  for (const n in A.drums) {
    const v = vel(A.drums[n][step]);
    if (v) hit(n, t, v * 0.6, dr);
  }
  if (s.beat) {
    const fill = b.n === 7 && step >= 12;
    for (const n in A.beat) {
      const v = vel(A.beat[n][step]);
      if (v) hit(n, t, v * 0.62, dr);
    }
    if (fill && step % 2 === 0) hit(step === 12 ? 'tomH' : 'tomL', t, 0.4, dr);
    if (bar % 8 === 0 && step === 0 && tune) hit('cymb', t, 0.28, dr);
  }

  // ---- the Eraser is close: a low tiptoe, a tick, a shiver on top
  if (tension > 0.04) {
    const g = tension;
    const dn = D_.chan('danger', -0.1, 0.1);
    if (on8) {
      const root = low(chord.root + k, 33);
      const m = [root, root, root + 1, root, root + 3, root + 1, root, root - 1][ei];
      note('bass', m, t, 0.16, 0.7 * g * (ei % 2 ? 0.75 : 1), dn, 0.05);
      hit(ei % 4 === 0 ? 'tomL' : 'tomH', t, 0.42 * g * (ei % 2 ? 0.5 : 1), dn);
    }
    if (g > 0.35) hit(step % 4 === 0 ? 'wood' : 'wood2', t, 0.3 * (g - 0.35) * (step % 2 ? 0.6 : 1), dn);
    if (g > 0.55 && have('pizz')) {
      const top = snap(chord, 79, 0) + k;
      note('pizz', step % 2 ? top + 1 : top, t, 0.1, 0.4 * (g - 0.55), dn, 0.05);
    }
  }
}

/** The octave of a pitch class at or just above `floor`. */
function low(m: number, floor: number): number {
  return m + 12 * Math.ceil((floor - m) / 12);
}

/** A run of chord notes up, landing with the music: the colour rushing in. */
export function sparkle(delay = 0, n = 6, gain = 0.4, dest?: AudioNode, inst: Inst = 'glock', gap = 0.055) {
  const c = audioCtx();
  const b = buses();
  if (!c || !b) return;
  const { chord, key } = nowChord();
  const t = c.currentTime + delay;
  const ts = tones(chord).slice(0, 3);
  for (let i = 0; i < n; i++) note(inst, 72 + key + ((chord.root + 12) % 12) + ts[i % 3] + 12 * Math.floor(i / 3), t + i * gap, 0.6, gain * (0.6 + 0.4 * (i / n)), dest ?? b.ui, 0.4);
}
/** A note of the key's five-note scale: any two of them sound right together. */
export function scaleNote(i: number, base = 72): number {
  const p = [0, 2, 4, 7, 9];
  return base + (playing ? ARR[cur].key : 0) + p[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5);
}
