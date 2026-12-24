// The recorded kit: instruments, percussion and one-shots cut by tools/audio-build.mts into one
// sprite file each (public/audio/walk, map in kit.json). Files load on demand and decode off the
// main thread; anything asked for before it has arrived is simply not played.
import KIT from './kit.json';
import { audioCtx, budget, levelJitter, panTo, pitchJitter } from './mixer';

interface Slice {
  at: number;
  len: number;
  midi?: number;
  name?: string;
}
interface Sprite {
  s: Slice[];
  first: number;
  loop?: number;
}
const MAP = (KIT as { sprites: Record<string, Sprite> }).sprites;

export type Inst = 'pizz' | 'uke' | 'bass' | 'glock' | 'whistle' | 'hoot' | 'clar' | 'harmo' | 'tuba' | 'marim' | 'vibes' | 'kalim' | 'bsn';
export type LoopName = 'rub' | 'roll' | 'sea' | 'crickets' | 'lava' | 'gust';

const bufs = new Map<string, AudioBuffer>();
/** codecs may pad the front of a file: seconds to add to every slice start */
const shift = new Map<string, number>();
const asked = new Map<string, Promise<boolean>>();

let ext = '';
function format(): string {
  if (ext) return ext;
  ext = 'mp3';
  try {
    if (document.createElement('audio').canPlayType('audio/ogg; codecs="opus"')) ext = 'ogg';
  } catch {
    /* keep mp3 */
  }
  return ext;
}

async function fetchSprite(name: string): Promise<boolean> {
  const c = audioCtx()!;
  const base = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
  const get = async (e: string) => {
    const r = await fetch(`${base}audio/walk/${name}.${e}`);
    if (!r.ok) throw new Error(String(r.status));
    return c.decodeAudioData(await r.arrayBuffer());
  };
  try {
    const buf = await get(format()).catch(() => get(format() === 'ogg' ? 'mp3' : 'ogg'));
    const d = buf.getChannelData(0);
    let i = 0;
    const n = Math.min(d.length, Math.floor(buf.sampleRate * 0.4));
    while (i < n && Math.abs(d[i]) < 0.05) i++;
    const off = i / buf.sampleRate - MAP[name].first;
    shift.set(name, MAP[name].loop || Math.abs(off) > 0.09 ? 0 : off);
    bufs.set(name, buf);
    return true;
  } catch {
    asked.delete(name); // offline for a moment: the next request tries again
    return false;
  }
}

/** Fetch sprites (once). Resolves when all have arrived or failed. */
export function want(...names: string[]): Promise<boolean[]> {
  if (!audioCtx()) return Promise.resolve([]);
  return Promise.all(
    names.map((n) => {
      let p = asked.get(n);
      if (!p) asked.set(n, (p = fetchSprite(n)));
      return p;
    }),
  );
}
export const have = (...names: string[]) => names.every((n) => bufs.has(n));

// ------------------------------------------------------------------------ playing

/** voices of the music kit that may ring at once: a phone mixes these without noticing */
const MAX_VOICES = 44;
const ends: number[] = [];
function room(t: number, end: number, now: number): boolean {
  for (let i = ends.length - 1; i >= 0; i--) if (ends[i] < now) (ends[i] = ends[ends.length - 1]), ends.pop();
  if (ends.length >= MAX_VOICES + (t > now + 0.05 ? 0 : 6)) return false;
  ends.push(end);
  return true;
}

function fire(sprite: string, s: Slice, dest: AudioNode, t: number, rate: number, gain: number, hold: number, attack: number, release: number): GainNode | null {
  const c = audioCtx();
  const buf = bufs.get(sprite);
  if (!c || !buf) return null;
  const now = c.currentTime;
  t = Math.max(t, now);
  const dur = Math.min(s.len / rate, hold + release);
  if (!room(t, t + dur, now)) return null;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = c.createGain();
  if (attack > 0.002) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
  } else g.gain.setValueAtTime(gain, t);
  if (hold + release < s.len / rate) g.gain.setTargetAtTime(0, t + Math.max(attack, hold), release / 4);
  src.connect(g).connect(dest);
  src.start(t, Math.max(0, s.at + (shift.get(sprite) ?? 0)), (dur + 0.05) * rate);
  return g;
}

/** Render tools listen to what is being played here. */
export const spy: { on: ((inst: string, midi: number, t: number, dur: number, gain: number, stretch: number) => void) | null } = { on: null };

/** Play a pitched note on an instrument: the nearest take, resampled the last few semitones. */
export function note(inst: Inst, m: number, t: number, dur: number, gain: number, dest: AudioNode, release = 0.12, attack = 0) {
  const sp = MAP[inst];
  let best = sp.s[0];
  for (const s of sp.s) if (Math.abs(s.midi! - m) < Math.abs(best.midi! - m)) best = s;
  spy.on?.(inst, m, t, dur, gain, m - best.midi!);
  return fire(inst, best, dest, t, Math.pow(2, (m - best.midi!) / 12), gain, dur, attack, release);
}

const drumAt = new Map(MAP.drums.s.map((s) => [s.name!, s]));
export function hit(name: string, t: number, gain: number, dest: AudioNode, rate = 1) {
  const s = drumAt.get(name);
  return s ? fire('drums', s, dest, t, rate, gain, 9, 0, 0.1) : null;
}

// one-shot pools live in the fx sprites
const pools = new Map<string, { sprite: string; s: Slice[]; last: number }>();
for (const sprite of ['fx0', 'fx1', 'fx2', 'wild'])
  for (const s of MAP[sprite].s) {
    const p = pools.get(s.name!) ?? { sprite, s: [], last: -1 };
    p.s.push(s);
    pools.set(s.name!, p);
  }

export interface ShotOpts {
  bus: AudioNode;
  db?: number;
  rate?: number;
  x?: number;
  delay?: number;
  /** pin one take of the pool */
  take?: number;
  jitter?: number;
  max?: number;
}
/** A recorded one-shot: never the same take twice running, with a little pitch and level jitter.
 *  Returns false when it is not loaded (or too many are ringing), so a synth can stand in. */
export function shot(name: string, o: ShotOpts): boolean {
  const c = audioCtx();
  const p = pools.get(name);
  if (!c || !p || !bufs.has(p.sprite)) return false;
  let k = o.take ?? Math.floor(Math.random() * p.s.length);
  if (o.take === undefined && k === p.last && p.s.length > 1) k = (k + 1) % p.s.length;
  p.last = k;
  const s = p.s[k];
  if (!budget('shot:' + name, o.max ?? 3, s.len * 0.7)) return true;
  const g = Math.pow(10, (o.db ?? 0) / 20) * levelJitter(1.2);
  return !!fire(p.sprite, s, panTo(o.bus, o.x), c.currentTime + (o.delay ?? 0), (o.rate ?? 1) * pitchJitter(o.jitter ?? 0.05), g, 9, 0, 0.1);
}

/** A seamless recorded loop with a live level; null until its file is here. */
export function loop(name: LoopName, dest: AudioNode): { level(v: number, tc?: number): void; rate(v: number): void; pan(v: number): void; stop(): void } | null {
  const c = audioCtx();
  const buf = bufs.get(name);
  if (!c || !buf) return null;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.loopStart = MAP[name].s[0].at;
  src.loopEnd = MAP[name].s[0].at + MAP[name].loop!;
  const g = c.createGain();
  g.gain.value = 0;
  const p = c.createStereoPanner?.();
  src.connect(g);
  if (p) g.connect(p).connect(dest);
  else g.connect(dest);
  src.start(0, src.loopStart + Math.random() * MAP[name].loop!);
  return {
    level: (v, tc = 0.12) => void g.gain.setTargetAtTime(v, c.currentTime, tc),
    rate: (v) => void src.playbackRate.setTargetAtTime(v, c.currentTime, 0.1),
    pan: (v) => void p?.pan.setTargetAtTime(v, c.currentTime, 0.1),
    stop() {
      g.gain.setTargetAtTime(0, c.currentTime, 0.08);
      src.stop(c.currentTime + 0.5);
    },
  };
}
