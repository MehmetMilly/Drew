// The app's line to the sound engine: everything here is safe before audio is unlocked.
import type { SimEvent, World } from '../sim/world';
import type { Creature } from '../sim/creature';
import type { Player } from './bandtypes';

export type Scene = 'home' | 'walk' | 'over' | 'band' | 'duel';
export interface SoundInfo {
  scene: Scene;
  place: number;
  drawing: boolean;
  paused: boolean;
  danger: number;
  riding: boolean;
}
export interface Sound {
  unlock(): void;
  volumes(sfx: number, music: number): void;
  scene(w: World | null, s: Scene): void;
  event(e: SimEvent, w: World): void;
  frame(w: World | null, timeScale: number, i: SoundInfo): void;
  pen(speed: number): void;
  dry(): void;
  ui(kind: 'tap' | 'back' | 'page' | 'unlock' | 'best' | 'metres' | 'stick' | 'nope' | 'pluck' | 'coin'): void;
  over(best: boolean): void;
  voice(cr: Creature, mood: 'happy' | 'ow' | 'effort' | 'wah' | 'boast' | 'sleepy', delay?: number): void;
  hush(): void;
}
/** what happens on stage: a solo starts or ends (null), and how a song finishes */
export type Show = (what: 'solo' | 'chord' | 'wrong' | 'bow' | 'over', id: number | null) => void;
export interface Band {
  start(): void;
  stop(): void;
  frame(): void;
  readonly beat: number;
  readonly bpm: number;
  readonly songs: number;
  readonly name: string;
  /** eight bars in the spotlight; false if it was already there, or the song is over */
  solo(id: number): boolean;
}

const mods = import.meta.glob(['./sound.ts', './bandsound.ts']);
const nothing = () => {};
const silent: Sound = { unlock: nothing, volumes: nothing, scene: nothing, event: nothing, frame: nothing, pen: nothing, dry: nothing, ui: nothing, over: nothing, voice: nothing, hush: nothing };
export const ear: { on: Sound; band: ((p: Player[], note: (id: number, strength: number, midi: number) => void, song: number, show: Show) => Band) | null } = { on: silent, band: null };

export async function listen() {
  try {
    const s = (await mods['./sound.ts']?.()) as { sound?: Sound } | undefined;
    if (s?.sound) ear.on = s.sound;
    const b = (await mods['./bandsound.ts']?.()) as { BandSound?: new (p: Player[], n: (id: number, strength: number, midi: number) => void, song?: number, show?: Show) => Band } | undefined;
    if (b?.BandSound) ear.band = (p, n, k, s) => new b.BandSound!(p, n, k, s);
  } catch (e) {
    console.warn('no sound', e);
  }
}
