// Every tune in the game, as data, and the harmony that is worked out from it. All original.
// A bar of melody is a list of [note, eighths]; '-' is a rest. Chords are one or two per bar.

export type Chord = { root: number; third: number; fifth: number; seventh: number | null; name: string };
export interface Song {
  name: string;
  /** semitones above C */
  key: number;
  bpm: number;
  /** eighths in a bar */
  bar: 8 | 6;
  /** how far the off-beat eighth is pushed back, 0 straight .. 0.33 full triplet swing */
  swing: number;
  form: string;
  parts: Record<string, { chords: string; tune: string }>;
}

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pc = (s: string) => PC[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? -1 : 0);
export function noteOf(s: string): number {
  const m = /^([A-G][#b]?)(\d)$/.exec(s)!;
  return pc(m[1]) + 12 * (+m[2] + 1);
}
export function chordOf(s: string): Chord {
  const m = /^([A-G][#b]?)(m?)(7?)(M7|6)?$/.exec(s)!;
  return { name: s, root: pc(m[1]), third: m[2] ? 3 : 4, fifth: 7, seventh: m[3] ? 10 : null };
}

export interface Note {
  /** eighths from the start of the bar */
  at: number;
  len: number;
  midi: number;
}
export interface Bar {
  part: string;
  /** index inside its part */
  n: number;
  tune: Note[];
  /** chord in force on each eighth */
  chords: Chord[];
}

const parseBar = (s: string): Note[] => {
  let at = 0;
  const out: Note[] = [];
  for (const w of s.trim().split(/\s+/)) {
    const [n, l] = w.split(':');
    const len = +(l ?? 1);
    if (n !== '-') out.push({ at, len, midi: noteOf(n) });
    at += len;
  }
  return out;
};

const cache = new Map<Song, Bar[]>();
/** The song written out bar by bar through its form. */
export function bars(song: Song): Bar[] {
  let out = cache.get(song);
  if (out) return out;
  out = [];
  for (const p of song.form) {
    const { chords, tune } = song.parts[p];
    const ch = chords.split('|').map((b) => b.trim().split(/\s+/).map(chordOf));
    tune.split('|').forEach((b, n) => {
      const cs = ch[n % ch.length];
      out!.push({ part: p, n, tune: parseBar(b), chords: Array.from({ length: song.bar }, (_, i) => cs[Math.min(cs.length - 1, Math.floor((i / song.bar) * cs.length))]) });
    });
  }
  cache.set(song, out);
  return out;
}

export const tones = (c: Chord) => (c.seventh === null ? [0, c.third, c.fifth] : [0, c.third, c.fifth, c.seventh]);
/** The note of the chord nearest to `m` (which = index of the chord tone, or any). */
export function snap(c: Chord, m: number, which = -1): number {
  let best = m,
    bd = 99;
  tones(c).forEach((t, i) => {
    if (which >= 0 && i !== which) return;
    const p = c.root + t;
    const n = p + 12 * Math.round((m - p) / 12);
    if (Math.abs(n - m) < bd) (bd = Math.abs(n - m)), (best = n);
  });
  return best;
}
/** A close triad with its lowest note at or above `low`. */
export function voicing(c: Chord, low: number): number[] {
  return [c.third, c.fifth, c.seventh ?? 12]
    .map((t) => {
      const p = c.root + t;
      return p + 12 * Math.ceil((low - p) / 12);
    })
    .sort((a, b) => a - b);
}
/** The harmony under a tune note: the nearest chord tone at least a minor third below. */
export function under(c: Chord, m: number, gap = 3): number {
  let best = m - 12;
  for (const t of tones(c)) {
    const p = c.root + t;
    const n = p + 12 * Math.floor((m - gap - p) / 12);
    if (n > best) best = n;
  }
  return best;
}

// ------------------------------------------------------------------------ the tunes

/** The main theme. The hook: a pickup from the fifth, a long third, a skip home. */
export const THEME: Song = {
  name: 'The Long Walk',
  key: 0,
  bpm: 112,
  bar: 8,
  swing: 0.2,
  form: 'ABCB',
  parts: {
    A: {
      chords: 'C | Am | F | G7 | C | Am | Dm G7 | C',
      tune: 'G4 C5 E5:3 D5 C5:2 | A4 C5 E5:3 D5 C5:2 | A4 C5 F5:2 E5 D5 C5:2 | D5:2 B4:2 G4:3 - | G4 C5 E5:3 D5 C5:2 | A4 C5 E5:2 G5 E5 A5:2 | G5 F5 D5:2 F5 D5 B4:2 | C5:3 G4 C5:2 -:2',
    },
    B: {
      chords: 'C | Am | F | G7 | C | Am | Dm G7 | C',
      tune: 'G4 C5 E5:3 D5 C5:2 | A4 C5 E5:3 D5 C5:2 | A4 C5 F5:2 A5 F5 C5:2 | D5:2 G5:2 F5:3 D5 | G4 C5 E5:3 D5 C5:2 | A4 C5 E5:2 G5 E5 A5:2 | G5 F5 D5:2 F5 D5 B4:2 | C5 E5 G5 E5 C5:2 -:2',
    },
    C: {
      chords: 'F | C | Dm G7 | C C7 | F | A7 | D7 | G7',
      tune: 'C5:2 F5:2 A5:3 G5 | G5:3 E5 C5:4 | D5 D5 D5 E5 F5:2 D5:2 | E5:4 -:2 G4 Bb4 | C5:2 F5:2 A5:3 G5 | G5:3 E5 C#5:2 E5:2 | F#5 F#5 F#5 G5 A5:2 F#5:2 | G5:4 - F5 D5 B4',
    },
  },
};

/** A street parade of short people. */
export const PARADE: Song = {
  name: 'Parade of the Short',
  key: 7,
  bpm: 126,
  bar: 8,
  swing: 0,
  form: 'AABA',
  parts: {
    A: {
      chords: 'C | F | G7 | C | C | F | G7 | C',
      tune: 'E4:2 G4 G4 G4:2 E4:2 | F4:2 A4 A4 A4:2 F4:2 | D4:2 F4 F4 F4 E4 D4:2 | E4:3 G4 C4:2 -:2 | E4:2 G4 G4 G4:2 C5:2 | A4:2 C5 C5 A4:2 F4:2 | G4 F4 E4 D4 F4:2 B3:2 | C4:2 E4 G4 C5:2 -:2',
    },
    B: {
      chords: 'Am | Em | F | C | Am | D7 | G | G7',
      tune: 'A4:3 B4 C5:4 | B4:3 A4 G4:4 | A4 G4 F4 G4 A4:2 C5:2 | G4:6 -:2 | A4:3 B4 C5:4 | D5:3 C5 A4:2 F#4:2 | G4 - G4 - G4 A4 B4 - | D5:2 B4:2 G4:2 F4:2',
    },
  },
};

/** A waltz for falling asleep on somebody's back. */
export const MOON: Song = {
  name: 'Moon Soup',
  key: 5,
  bpm: 126,
  bar: 6,
  swing: 0,
  form: 'AABA',
  parts: {
    A: {
      chords: 'C | F | G7 | C | C | F | G7 | C',
      tune: 'G4:4 E4:2 | A4:4 F4:2 | B4:2 A4:2 G4:2 | E4:5 - | G4:4 C5:2 | A4:3 B4 C5:2 | D5:2 B4:2 G4:2 | C5:4 -:2',
    },
    B: {
      chords: 'Am | Em | F | C | Am | D7 | G | G7',
      tune: 'E5:4 D5:2 | B4:4 G4:2 | A4:2 C5:2 A4:2 | G4:5 - | E5:4 D5:2 | F#4:2 A4:2 D5:2 | D5:3 C5 B4:2 | A4:2 G4 F#4 G4:2',
    },
  },
};

/** Somebody is stealing a sandwich. */
export const SNEAK: Song = {
  name: 'The Sandwich Job',
  key: 0,
  bpm: 116,
  bar: 8,
  swing: 0.28,
  form: 'AABA',
  parts: {
    A: {
      chords: 'Am | Am | Dm | E7 | Am | F | Dm E7 | Am',
      tune: 'A4 - C5 - E5 D#5 E5:2 | C5 - A4 - E4:3 - | D5 - F5 - A5 G#5 A5:2 | G#4 - B4 - E4:3 - | A4 - C5 - E5 D#5 E5:2 | F5 E5 D5 C5 A4:3 - | D5 - F5 - B4 - G#4 - | A4:2 -:2 E5 A4 -:2',
    },
    B: {
      chords: 'C | G7 | F | C | C | E7 | F | E7',
      tune: 'G5:3 E5 C5:2 E5:2 | D5:3 B4 G4:4 | A4 C5 F5:2 A5:2 G5 F5 | E5:6 -:2 | G5:3 E5 C5:2 E5:2 | E5:3 B4 G#4:4 | A4 C5 F5 A5 G5:2 F5:2 | E5:2 - E5 F5 E5 D5 B4',
    },
  },
};

export const BAND_SONGS: Song[] = [PARADE, MOON, SNEAK, THEME];
