// The Band (audio.md §5): the doodles at home play a song together. Nobody has a fixed line:
// whoever is awake gets a role, bar by bar, so one lonely doodle carries the whole tune (and
// fills its own gaps), a second one makes it a duet, and ten make a small drunk orchestra.
// Two of the same part never play the same thing.
import { audioCtx, setSlow } from '../audio/mixer';
import { have, hit, note, want, type Inst } from '../audio/kit';
import { desk, type Desk } from '../audio/score';
import { BAND_SONGS, bars, snap, under, voicing, type Bar, type Chord, type Note, type Song } from '../audio/songs';
import { boingNote, kazoo, sing, whistle, type Sung } from '../audio/toys';

export type Part = 'tuba' | 'boing' | 'hoot' | 'drums' | 'kazoo' | 'pluck' | 'whistle' | 'bells' | 'choir';
export interface Player {
  id: number;
  part: Part;
  /** 0 low .. 1 high, from body size */
  pitch: number;
}

type Role =
  | 'tune' // the melody
  | 'under' // the same rhythm, a chord note below
  | 'answer' // repeats the end of a phrase while the tune holds its breath
  | 'long' // slow notes that move with the chords
  | 'bass'
  | 'pah' // the off-beats
  | 'strum'
  | 'arp'
  | 'pad'
  | 'stab'
  | 'twang'
  | 'beat'
  | 'beat2'
  | 'beat3';

interface Member extends Player {
  on: boolean;
  role: Role;
  /** which of the players sharing this role it is */
  k: number;
  /** how late it always is, s, and how far out of tune, semitones: the drink */
  lag: number;
  off: number;
  last: number;
}

const LOOKAHEAD = 0.2;
const TRIM = 1;
/** who is asked to sing first */
const LEADS: Part[] = ['whistle', 'kazoo', 'hoot', 'bells', 'choir', 'pluck', 'boing', 'tuba'];
const SPRITES: Record<Part, string[]> = { tuba: ['tuba'], boing: [], hoot: ['hoot'], drums: ['drums'], kazoo: [], pluck: ['uke'], whistle: [], bells: ['glock'], choir: [] };
/** the tune is written around C5: octaves each part moves it by, for low and high bodies */
const OCT: Record<Part, [number, number]> = { tuba: [-24, -24], boing: [-24, -12], hoot: [0, 0], drums: [0, 0], kazoo: [-12, 0], pluck: [-12, 0], whistle: [12, 12], bells: [12, 12], choir: [-12, 0] };
/** loudness of each part, balanced by tools/audio-render.mts */
const GAIN: Record<Part, number> = { tuba: 0.95, boing: 0.66, hoot: 0.95, drums: 1.35, kazoo: 0.21, pluck: 0.85, whistle: 0.15, bells: 0.78, choir: 0.155 };

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};

export class BandSound {
  readonly songs = BAND_SONGS.length;
  readonly bpm: number;
  readonly name: string;
  private song: Song;
  private bars: Bar[];
  private band: Member[];
  private desk: Desk | null = null;
  private state: 'off' | 'waiting' | 'on' = 'off';
  private askedAt = 0;
  private t0 = 0;
  private step = 0; // sixteenths since the start
  private due: { t: number; id: number; strength: number; midi: number }[] = [];
  private section = '';
  private sung: Sung[] = ['doo', 'ba', 'la', 'bop'];

  /** who has the stage, and until which bar */
  private star: { id: number; until: number } | null = null;
  /** the song is over: what is still to come, in s after the last bar */
  private end: { t: number; what: 'chord' | 'wrong' | 'bow' | 'over'; id: number }[] | null = null;
  private last: number;

  constructor(
    players: Player[],
    private onNote: (id: number, strength: number, midi: number) => void,
    song = 0,
    /** a solo has begun or ended; the song ends: a chord, one wrong note, a bow, silence */
    private onShow: (what: 'solo' | 'chord' | 'wrong' | 'bow' | 'over', id: number | null) => void = () => {},
  ) {
    this.song = BAND_SONGS[((song % BAND_SONGS.length) + BAND_SONGS.length) % BAND_SONGS.length];
    this.bars = bars(this.song);
    this.bpm = this.song.bpm;
    this.name = this.song.name;
    this.band = players.map((p, i) => ({
      ...p,
      on: true,
      role: 'tune',
      k: 0,
      lag: i ? hash(p.id + 1) * 0.026 : 0,
      off: (hash(p.id + 9) - 0.5) * 0.16,
      last: 72,
    }));
    this.cast();
    // twice round, or thereabouts: 45 s to a minute and a half
    const pass = (this.bars.length * this.song.bar * 30) / this.bpm;
    this.last = this.bars.length * Math.max(1, Math.round(62 / pass));
  }

  private now(): number {
    return audioCtx()?.currentTime ?? performance.now() / 1000;
  }

  start() {
    if (this.state !== 'off') return;
    this.state = 'waiting';
    this.askedAt = performance.now();
    void want(...this.need());
    this.frame();
  }
  private need(): string[] {
    return [...new Set(this.band.flatMap((p) => SPRITES[p.part]))];
  }

  stop() {
    if (this.state === 'off') return;
    this.state = 'off';
    this.due.length = 0;
    this.desk?.fade(0, 0.08);
  }

  /** Fractional beats since the first note (0 before it). */
  get beat(): number {
    return this.state === 'on' ? Math.max(0, ((this.now() - this.t0) * this.bpm) / 60) : 0;
  }

  /** Tap a player: eight bars of the tune are theirs, and everybody else keeps it down. Tap again: enough. */
  solo(id: number): boolean {
    if (this.state !== 'on' || this.end || !this.band.some((p) => p.id === id)) return false;
    const at = Math.floor(this.step / (this.song.bar * 2));
    const again = this.star?.id === id;
    this.star = again ? null : { id, until: Math.min(this.last - 1, Math.ceil((at + 1) / 8) * 8 + 8) };
    this.cast();
    this.onShow('solo', again ? null : id);
    return !again;
  }

  frame() {
    if (this.state === 'off') return;
    if (this.state === 'waiting') {
      // the instruments come out of their cases; nobody waits for them forever
      if (audioCtx() && !have(...this.need()) && performance.now() - this.askedAt < 2500) return;
      if (audioCtx() && !this.desk) this.desk = desk(TRIM);
      setSlow(0);
      this.desk?.fade(1, 0.02);
      this.t0 = this.now() + 0.12;
      this.step = 0;
      this.section = '';
      this.state = 'on';
    }
    const now = this.now();
    const s16 = 15 / this.bpm;
    let next = this.t0 + this.step * s16;
    if (next < now - 0.25) {
      // the page slept: move the clock, keep the place in the song
      this.t0 += now + 0.03 - next;
      next = now + 0.03;
    }
    for (let guard = 0; next < now + LOOKAHEAD && guard < 32; guard++, next += s16) {
      const q = this.step % 4;
      if (this.end) break;
      if (this.step >= this.last * this.song.bar * 2) {
        this.finale(next);
        break;
      }
      this.play(next + this.song.swing * s16 * (q === 2 ? 2 : q ? 1 : 0), s16);
      this.step++;
    }
    // tell the bodies, exactly when the sound leaves
    let k = 0;
    for (const d of this.due) {
      if (d.t <= now + 0.008) this.onNote(d.id, d.strength, d.midi);
      else this.due[k++] = d;
    }
    this.due.length = k;
    while (this.end?.length && this.end[0].t <= now) {
      const e = this.end.shift()!;
      this.onShow(e.what, e.id);
    }
  }

  /** Ta-daa. A silence. Somebody plays one more note, and it is the wrong one. */
  private finale(t: number) {
    const on = this.band;
    const mass = 1 / (1 + 0.085 * Math.max(0, on.length - 1));
    const b = this.bars[0];
    const c: Step = { t, s16: 15 / this.bpm, st: 0, per: this.song.bar * 2, on8: true, ei: 0, b, chord: b.chords[0], next: b, key: this.song.key, waltz: this.song.bar === 6, bar: 0, sung: 0 };
    on.forEach((p, i) => {
      const oct = OCT[p.part][p.pitch > 0.45 ? 1 : 0];
      if (p.part === 'drums') {
        if (!this.desk) return;
        const out = this.chan(p);
        hit('kick', t, 0.9 * GAIN.drums * mass, out);
        hit('cymb', t, 0.8 * GAIN.drums * mass, out);
        // and a roll underneath, getting tired
        for (let k = 0; k < 9; k++) hit(k % 2 ? 'tomL' : 'tomH', t + 0.08 + k * 0.09 + k * k * 0.004, (0.5 - k * 0.04) * GAIN.drums * mass, out);
        return;
      }
      const m = snap(c.chord, 67 + 5 * (i % 3), i % 3) + c.key + oct;
      this.sound(p, p.part === 'tuba' ? snap(c.chord, 40, 0) + c.key : m, t + i * 0.02, 1.25, GAIN[p.part] * mass, c, 'long');
    });
    // the least dignified instrument there is
    const rank = (p: Player) => (['tuba', 'boing', 'kazoo', 'hoot'].includes(p.part) ? 0 : 1);
    const clown = on.filter((p) => p.part !== 'drums').sort((a, q) => rank(a) - rank(q) || hash(a.id + t) - hash(q.id + t))[0] ?? on[0];
    const w = t + 2.8; // long enough to think it is over
    if (this.desk && clown) {
      if (clown.part === 'drums') hit('cow', w, GAIN.drums, this.chan(clown));
      else this.sound(clown, snap(c.chord, 66, 0) + c.key + 6 + OCT[clown.part][0], w, 0.75, GAIN[clown.part] * 1.15, c, 'fill');
    }
    this.due = this.due.filter((d) => d.t < w);
    this.star = null;
    this.end = [
      { t, what: 'chord', id: -1 },
      { t: w, what: 'wrong', id: clown?.id ?? -1 },
      { t: w + 1.9, what: 'bow', id: -1 },
      { t: w + 6.2, what: 'over', id: -1 },
    ];
  }

  // ------------------------------------------------------------------ who plays what

  private cast() {
    const on = this.band.filter((p) => p.on);
    const star = this.star && on.find((p) => p.id === this.star!.id);
    const drums = on.filter((p) => p.part === 'drums');
    const rest = on.filter((p) => p.part !== 'drums').sort((a, b) => LEADS.indexOf(a.part) - LEADS.indexOf(b.part) || b.pitch - a.pitch);
    const middle = this.section === 'B' || this.section === 'C';
    if (!rest.length) {
      // nothing but drums: the first one talks the tune
      drums.forEach((p, i) => ((p.role = i ? (['beat', 'beat2', 'beat3'] as const)[Math.min(2, i - 1)] : 'tune'), (p.k = i)));
      return;
    }
    drums.forEach((p, i) => ((p.role = (['beat', 'beat2', 'beat3'] as const)[i % 3]), (p.k = Math.floor(i / 3))));
    if (star?.part === 'drums') star.role = 'tune';
    // the middle of the song belongs to somebody else, if there is somebody who can carry it
    const singers = rest.filter((p) => LEADS.indexOf(p.part) < 6);
    const list = singers.length ? singers : rest;
    const lead = star && star.part !== 'drums' ? star : list[middle && list.length > 1 ? 1 : 0];
    lead.role = 'tune';
    lead.k = 0;
    const others = rest.filter((p) => p !== lead);
    const count: Partial<Record<Part, number>> = {};
    const mel: Role[] = ['under', 'answer', 'long'];
    let m = 0;
    for (const p of others) {
      const i = (count[p.part] = (count[p.part] ?? -1) + 1);
      if (p.part === 'tuba') p.role = (['bass', 'pah', 'long'] as const)[i % 3];
      else if (p.part === 'pluck') p.role = (['strum', 'arp', 'under'] as const)[i % 3];
      else if (p.part === 'boing') p.role = (['twang', 'pah', 'answer'] as const)[i % 3];
      else if (p.part === 'bells') p.role = (['arp', 'answer', 'under'] as const)[i % 3];
      else if (p.part === 'choir') p.role = i < 3 ? 'pad' : 'stab';
      else p.role = mel[m++ % 3];
      p.k = p.part === 'choir' ? i : 0;
    }
    // somebody has to be the bottom of the band
    if (others.length && !others.some((p) => p.role === 'bass')) {
      const low = others.filter((p) => p.part !== 'bells' && p.part !== 'whistle').sort((a, b) => (a.part === 'boing' ? -1 : a.pitch) - (b.part === 'boing' ? -1 : b.pitch))[0];
      if (low) low.role = 'bass';
    }
    // same role, same instrument family: count them so they can split the notes
    const n: Partial<Record<Role, number>> = {};
    for (const p of others) if (p.part !== 'choir') p.k = n[p.role] = (n[p.role] ?? -1) + 1;
  }

  // -------------------------------------------------------------------------- a step

  private play(t: number, s16: number) {
    const per = this.song.bar * 2;
    const st = this.step % per;
    const at = Math.floor(this.step / per);
    const pass = Math.floor(at / this.bars.length);
    const n = at % this.bars.length;
    const b = this.bars[n];
    if (st === 0) {
      // the last chorus of every third time round goes up a tone, as it must
      if (this.star && at >= this.star.until) {
        this.star = null;
        this.cast();
        this.onShow('solo', null);
      }
      if (b.part !== this.section) (this.section = b.part), this.cast();
    }
    const key = this.song.key + (pass % 3 === 2 && n >= this.bars.length - 8 ? 2 : 0);
    const ctx: Step = { t, s16, st, per, on8: st % 2 === 0, ei: st >> 1, b, chord: b.chords[Math.min(b.chords.length - 1, st >> 1)], next: this.bars[(n + 1) % this.bars.length], key, waltz: this.song.bar === 6, bar: n, sung: 0 };
    const on = this.band.filter((p) => p.on);
    const singer = on.find((p) => p.role === 'tune' && p.part !== 'drums');
    const hum = b.tune.find((q) => q.at <= ctx.ei && q.at + q.len > ctx.ei);
    if (singer && hum) ctx.sung = hum.midi + key + OCT[singer.part][singer.pitch > 0.45 ? 1 : 0];
    const mass = 1 / (1 + 0.085 * Math.max(0, on.length - 1));
    for (const p of on) this.member(p, ctx, on.length, mass * (!this.star ? 1 : p.id === this.star.id ? 1.5 : 0.36));
    // the end of a verse with a gap in it: everybody shouts
    const last = !this.star && b.n === 7 && b.tune.length && b.tune[b.tune.length - 1].at + b.tune[b.tune.length - 1].len <= this.song.bar - 2;
    if (last && on.length >= 4 && st === per - 4) for (const p of on.slice(0, 6)) this.shout(p, ctx, mass);
  }

  private shout(p: Member, c: Step, mass: number) {
    const m = snap(c.chord, 60 + 14 * p.pitch, -1) + c.key;
    if (this.desk) sing('hey', m, c.t + p.lag, 0.16, 0.2 * mass, this.chan(p), p.pitch);
    this.tell(p, c.t + p.lag, 1, m);
  }

  private chan(p: Member): AudioNode {
    return this.desk!.chan('p' + p.id, (hash(p.id + 4) - 0.5) * 1.1, 0.24);
  }
  private tell(p: Member, t: number, strength: number, midi: number) {
    this.due.push({ t, id: p.id, strength: Math.min(1, strength), midi });
  }

  private member(p: Member, c: Step, n: number, mass: number) {
    const t = c.t + p.lag;
    const oct = OCT[p.part][p.pitch > 0.45 ? 1 : 0];
    const g = GAIN[p.part] * mass;
    const E = 2 * c.s16; // an eighth
    if (p.part === 'drums') return this.drum(p, c, t, g, n);
    switch (p.role) {
      case 'tune': {
        if (!c.on8) return;
        const m = c.b.tune.find((q) => q.at === c.ei);
        if (m) {
          this.sound(p, m.midi + c.key + oct, t, m.len * E, g * (c.ei % (c.waltz ? 6 : 4) === 0 ? 1 : 0.88), c, 'tune');
          return;
        }
        if (n > 1) return;
        // alone: it plays its own band in the holes of the tune
        const held = c.b.tune.find((q) => q.at < c.ei && q.at + q.len > c.ei);
        if (c.ei % 2 === 0 && (!held || (held.len >= 3 && c.ei - held.at >= 2))) {
          const low = snap(c.chord, 48 + (p.part === 'bells' || p.part === 'whistle' ? 24 : 12) + oct / 2, c.ei % 4 === 0 ? 0 : 2);
          this.sound(p, low + c.key, t, E * 0.8, g * 0.5, c, 'fill');
        }
        return;
      }
      case 'under': {
        const m = c.on8 ? c.b.tune.find((q) => q.at === c.ei) : undefined;
        if (m) this.sound(p, under(c.chord, m.midi, p.k ? 7 : 3) + c.key + oct, t, m.len * E, g * 0.72, c, 'tune');
        return;
      }
      case 'answer': {
        if (!c.on8) return;
        const m = echo(c, p.k);
        if (m) this.sound(p, m.midi + c.key + (p.part === 'boing' ? oct + 12 : oct), t, E * 0.9, g * 0.8, c, 'tune');
        return;
      }
      case 'long': {
        if (c.st !== 0 && !(c.st === c.per / 2 && c.b.chords[0].name !== c.chord.name)) return;
        let m = snap(c.chord, 64 + (p.k % 2 ? 5 : 0), p.k % 2 ? 0 : 1) + c.key + (p.part === 'tuba' ? -12 : 0);
        if (m === c.sung) m -= p.part === 'tuba' ? -12 : 12;
        this.sound(p, m, t, E * (c.waltz ? 5 : c.b.chords[0].name === c.b.chords[c.b.chords.length - 1].name ? 7 : 3.5), g * 0.62, c, 'long');
        return;
      }
      case 'bass': {
        const root = c.st === 0,
          fifth = !c.waltz && c.st === 8;
        const walk = c.st === c.per - 2 && c.b.n % 2 === 1;
        if (!root && !fifth && !walk) return;
        const floor = p.part === 'tuba' ? 34 : p.part === 'boing' || p.part === 'pluck' ? 48 : 50;
        const bass = (pc: number) => pc + c.key + 12 * Math.ceil((floor - pc - c.key) / 12);
        let m = bass(c.chord.root + (fifth && c.b.chords[0].name === c.chord.name ? 7 : 0));
        if (walk) {
          const to = bass(c.next.chords[0].root);
          m = to + (to > m ? -2 : 2);
        }
        this.sound(p, m, t, E * (walk ? 0.8 : 1.7), g * (root ? 1 : 0.85), c, 'bass');
        return;
      }
      case 'pah': {
        const off = c.waltz ? c.st === 4 || c.st === 8 : c.st === 4 || c.st === 12;
        if (!off) return;
        const m = snap(c.chord, 55, c.st === 4 ? 1 : 2) + c.key;
        this.sound(p, m, t, E * 0.7, g * 0.6, c, 'fill');
        return;
      }
      case 'strum': {
        const pat = c.waltz ? '5...6...6.3.' : '6...7.3.5.3.7.4.';
        const v = pat[c.st] === '.' ? 0 : +pat[c.st] / 7;
        if (!v) return;
        const vs = voicing(c.chord, 59);
        const up = c.st % 4 === 2;
        (up ? [...vs].reverse() : vs).forEach((m, i) => this.desk && note('uke', m + c.key + p.off, t + i * 0.015, 0.3, g * v * 0.62, this.chan(p), 0.12));
        this.tell(p, t, v, vs[0] + c.key);
        return;
      }
      case 'arp': {
        if (!c.on8 || (p.part === 'bells' && c.ei % 2 === 1 && c.b.part === 'A')) return;
        const vs = voicing(c.chord, p.part === 'bells' ? 79 : 60);
        const m = vs[[0, 1, 2, 1, 2, 1, 0, 1][c.ei % 8]] + (c.ei === 4 ? 12 : 0);
        this.sound(p, m + c.key, t, E, g * (p.part === 'bells' ? 0.42 : 0.7), c, 'fill');
        return;
      }
      case 'pad': {
        if (c.st !== 0 && !(c.st === c.per / 2 && c.b.chords[0].name !== c.chord.name)) return;
        let m = snap(c.chord, 62 + 5 * (p.k % 3), p.k % 3) + c.key;
        if (m === c.sung) m -= 12; // leave the tune its note
        this.sound(p, m, t, E * (c.waltz ? 5.4 : c.b.chords[0].name === c.b.chords[c.b.chords.length - 1].name ? 7.4 : 3.6), g * 0.6, c, 'long');
        return;
      }
      case 'stab': {
        if (c.st !== 6 && c.st !== 10) return;
        this.sound(p, snap(c.chord, 67, 2) + c.key, t, E * 0.6, g * 0.7, c, 'fill');
        return;
      }
      case 'twang': {
        const pat = c.waltz ? '7.....4.5...' : '7.....4.6...4...';
        const v = pat[c.st] === '.' ? 0 : +pat[c.st] / 7;
        if (v) this.sound(p, snap(c.chord, 50, c.st > 5 ? 2 : 0) + c.key, t, E * 1.5, g * v * 0.8, c, 'fill');
        return;
      }
    }
  }

  /** One note in this creature's own voice. */
  private sound(p: Member, midi: number, t: number, dur: number, g: number, c: Step, how: 'tune' | 'fill' | 'long' | 'bass') {
    this.tell(p, t, Math.min(1, (g / GAIN[p.part]) * 1.1), midi);
    if (this.desk) {
      const out = this.chan(p);
      const m = midi + p.off;
      const sampled = (inst: Inst, rel: number, hold = dur * 0.92) => note(inst, m, t, hold, g, out, rel);
      switch (p.part) {
        case 'tuba':
          // the smaller the tuba, the shorter of breath
          sampled('tuba', 0.1, Math.min(dur, 0.5));
          // the creature behind it: what is left of a tuba on a phone
          boingNote(m + 12, t, Math.min(dur, 0.4), g * 0.2, out);
          break;
        case 'boing':
          boingNote(m, t, dur, g, out);
          break;
        case 'hoot':
          sampled('hoot', 0.14);
          break;
        case 'pluck':
          sampled('uke', 0.3, Math.max(0.3, dur));
          break;
        case 'bells':
          sampled('glock', 0.6, dur);
          break;
        case 'kazoo':
          kazoo(m, t, dur * 0.9, g, out, how === 'tune' ? p.last : m - 1);
          break;
        case 'whistle':
          whistle(m, t, dur * 0.92, g, out, how === 'tune' && Math.abs(p.last - m) < 8 ? p.last : m - 1.5);
          break;
        case 'choir': {
          const w: Sung = how === 'long' ? 'ooh' : how === 'fill' ? 'bop' : how === 'bass' ? 'doo' : this.sung[(c.ei + c.bar + p.k) % (dur > 0.5 ? 3 : 4)];
          sing(w, m, t, dur * 0.92, g, out, p.pitch);
          break;
        }
        case 'drums':
          break;
      }
    }
    p.last = midi + p.off;
  }

  /** Drums are whatever it can hit: its belly, a table, itself. */
  private drum(p: Member, c: Step, t: number, g: number, n: number) {
    const out = this.desk ? this.chan(p) : null;
    const bang = (name: string, v: number, midi = 45) => {
      if (out) hit(name, t, v * g, out, 0.94 + 0.12 * p.pitch);
      this.tell(p, t, v, midi);
    };
    if (p.role === 'tune') {
      // a talking drum: the tune's rhythm, and its ups and downs on four pots
      const m = c.on8 ? c.b.tune.find((q) => q.at === c.ei) : undefined;
      if (m) bang(m.midi < 68 ? 'bongL' : m.midi < 72 ? 'logL' : m.midi < 76 ? 'logH' : 'bongH', 0.9, m.midi - 24);
      else if (n === 1 && c.st % 4 === 0) bang(c.st === 0 ? 'kick' : 'wood', c.st === 0 ? 0.8 : 0.45);
      return;
    }
    const fill = (c.b.n === 3 || c.b.n === 7) && c.st >= c.per - 4;
    const P: Record<string, string> =
      p.role === 'beat'
        ? c.waltz
          ? { kick: '7...........', snare: '....4...4...', hat: '4...4...4.3.' }
          : { kick: '7.....3.7.......', snare: '....7.......7..2', hat: '4.3.4.3.4.3.4.3.' }
        : p.role === 'beat2'
          ? c.waltz
            ? { tamb: '....6...6...', shake: '4.3.4.3.4.3.' }
            : { shake: '5.3.5.3.5.3.5.33', clap: '....6.......6...', wood: '......4...4.....' }
          : c.waltz
            ? { bongL: '6...........', bongH: '......4.4.3.' }
            : { bongH: '..5...5...5.5...', bongL: '6.......4.....5.', cow: '....4.......4...' };
    let best = 0;
    for (const k in P) {
      const ch = P[k][c.st];
      if (ch === '.' || (fill && k === 'hat')) continue;
      const v = (+ch / 7) ** 1.3;
      if (out) hit(k, t, v * g * 0.8, out, 0.96 + 0.1 * p.pitch);
      best = Math.max(best, v);
    }
    if (fill && p.role === 'beat' && c.on8) {
      if (out) hit(c.st < c.per - 2 ? 'tomH' : 'tomL', t, 0.7 * g, out);
      best = 0.8;
    }
    if (p.role === 'beat' && c.st === 0 && c.b.n === 0 && n > 2 && out) hit('cymb', t, 0.5 * g, out);
    if (best) this.tell(p, t, best, 45);
  }
}

interface Step {
  t: number;
  s16: number;
  st: number;
  per: number;
  on8: boolean;
  /** eighth in the bar */
  ei: number;
  b: Bar;
  chord: Chord;
  next: Bar;
  key: number;
  waltz: boolean;
  bar: number;
  /** what the tune is on in this bar when it is struck, already in its singer's octave */
  sung: number;
}

/** While the tune holds a long note or rests, its last few notes come back an octave up. */
function echo(c: Step, k: number): Note | null {
  const tune = c.b.tune;
  let start = 0,
    len = 0;
  const end = c.waltz ? 6 : 8;
  for (let i = 0; i < tune.length; i++) {
    // the hole after each note: from two eighths into it, to the next one
    const a = tune[i].at + Math.min(2, tune[i].len);
    const z = tune[i + 1]?.at ?? end;
    if (z - a > len) (len = z - a), (start = a);
  }
  if (len < 1 || c.ei < start || c.ei >= start + Math.min(3, len)) return null;
  const i = c.ei - start;
  const src = tune[Math.max(0, tune.length - 1 - ((i + k) % 3))];
  return { at: c.ei, len: 1, midi: snap(c.chord, src.midi + (k ? 0 : 12)) };
}
