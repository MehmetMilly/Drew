// Everything you hear outside the band (docs/audio.md). One object, safe to call at any time:
// before the first touch, in a browser without audio, and while files are still arriving (the
// synthesised layer of each sound plays until its recording is here).
import type { Creature } from '../sim/creature';
import type { SimEvent, World } from '../sim/world';
import { audioCtx, buses, duck, initAudio, levelJitter, panOf, resumeAudio, rnd, setPanView, setSlow, setVolumes, suspendAudio } from '../audio/mixer';
import { hit, loop, note, shot, want, type LoopName } from '../audio/kit';
import { DUEL, HOME, nextStep, nowChord, scaleNote, scoreFrame, scorePlaying, sparkle, startScore, stopScore, type ScoreState } from '../audio/score';
import { snap as snapTo } from '../audio/songs';
import { pencil, pencilFrame, unlockAudio } from '../audio/pencil';
import { boingNote, whistle } from '../audio/toys';
import * as S from '../audio/synth';
import * as M from '../audio/synth-more';
import { creatureFeels, creatureHello, guySays, type Mood } from '../audio/voice';

export type Scene = 'home' | 'walk' | 'over' | 'band' | 'duel';
export interface SoundInfo {
  scene: Scene;
  /** index into PLACES */
  place: number;
  drawing: boolean;
  paused: boolean;
  /** 0..1 how close the Eraser is */
  danger: number;
  riding: boolean;
}

/** px either side of Little Guy that still sound close */
const NEAR = 420;
const SUBSTEP_H = 1 / 120;
/** what plays under each place, seldom enough that nobody counts it: [sound, every s, spread] */
const WILD: { beds: Partial<Record<LoopName, number>>; calls: [string, number, number][] }[] = [
  { beds: {}, calls: [['bird', 6, 7]] },
  { beds: { sea: 0.5 }, calls: [['gull', 9, 10]] },
  { beds: {}, calls: [['bird', 11, 10], ['wood', 14, 14]] },
  { beds: { crickets: 0.32 }, calls: [['owl', 12, 12]] },
  { beds: { gust: 0.3 }, calls: [] },
  { beds: { lava: 0.42 }, calls: [] },
  { beds: {}, calls: [] },
];
const LOOPS: LoopName[] = ['rub', 'roll', 'sea', 'crickets', 'lava', 'gust'];

interface Track {
  step: number;
  bounceAt: number;
  t: number;
  y: number;
  vy: number;
  landed: number;
  slosh: number;
}
type Loop = NonNullable<ReturnType<typeof loop>>;

let scene: Scene = 'home';
let world: World | null = null;
let gx = 0; // where Little Guy is, world px
let awake = false; // the Eraser
let born = false;
let quietUntil = 0; // the music waits for a sting to finish
let coins = 0;
let coinAt = -9;
let rubHit = 0;
let sleepyAt = 0;
let fuses: S.LoopVoice | null = null;
let whirr: S.LoopVoice | null = null;
const loops = new Map<LoopName, { l: Loop; v: number }>();
const tracks = new Map<number, Track>();
const callAt = new Map<string, number>();
const gates = new Map<string, number>();
const want01 = { rub: 0, roll: 0, sea: 0, crickets: 0, lava: 0, gust: 0 };

const now = () => audioCtx()?.currentTime ?? 0;
const live = () => !!audioCtx() && !!buses();
function gate(k: string, gap: number): boolean {
  const t = now();
  if (t - (gates.get(k) ?? -99) < gap) return false;
  gates.set(k, t);
  return true;
}
/** 1 beside Little Guy, falling to 0 a screen and a half away. */
const near = (x?: number) => (x === undefined || !world ? 1 : Math.max(0, Math.min(1, 1.35 - Math.abs(x - gx) / (NEAR * 2))));
const nearDb = (x?: number) => 20 * Math.log10(Math.max(0.03, near(x)));

/** A recording on the world bus, or the synthesised stand-in while it loads. */
function world1(name: string, x: number | undefined, db: number, rate = 1, other?: () => void, max = 3) {
  const b = buses();
  if (!b || near(x) < 0.05) return;
  if (!shot(name, { bus: b.world, x, db: db + nearDb(x), rate: rate * (1 - 0.35 * slowNow()), max })) other?.();
}
let slowV = 0;
const slowNow = () => slowV;

function setLoop(name: LoopName, v: number, rate = 1, x?: number) {
  const b = buses();
  if (!b) return;
  let q = loops.get(name);
  if (!q) {
    if (v < 0.01) return;
    const l = loop(name, name === 'rub' || name === 'roll' ? b.world : b.ambience);
    if (!l) return void want(name);
    loops.set(name, (q = { l, v: 0 }));
  }
  if (Math.abs(v - q.v) > 0.004 || (v === 0 && q.v !== 0)) q.l.level((q.v = v), name === 'rub' || name === 'roll' ? 0.08 : 0.9);
  if (name === 'rub' || name === 'roll') q.l.rate(rate * (1 - 0.35 * slowV));
  if (x !== undefined) q.l.pan(panOf(x));
  if (v < 0.005 && name === 'roll') q.l.stop(), loops.delete(name);
}

function silence() {
  for (const q of loops.values()) q.l.stop();
  loops.clear();
  fuses?.stop();
  whirr?.stop();
  fuses = whirr = null;
}

const creature = (w: World, id: number | undefined): Creature | null => (id === undefined ? null : w.creatures[id]?.id === id ? w.creatures[id] : (w.creatures.find((c) => c.id === id) ?? null));

/** The walk is busier than the old page: the pencil steps back a little, the places forward. */
export const TRIMS = { pencil: 0.68, ambience: 2, world: 1.4 };

let asked = 0;
/** Files arrive in the order they will be missed. */
function load() {
  if (asked) return;
  asked = 1;
  void want('fx0')
    .then(() => want('pizz', 'uke', 'bass', 'drums', 'glock'))
    .then(() => want('fx1', 'whistle', 'clar'))
    .then(() => want('rub', 'wild', 'kalim', 'tuba'))
    .then(() => want('fx2'));
}

export const sound = {
  /** Call on every pointerdown: cheap after the first; resumes after backgrounding. */
  unlock(): void {
    if (!audioCtx()) {
      if (!initAudio()) return;
      unlockAudio();
      setVolumes(TRIMS);
      load();
    } else resumeAudio();
  },

  volumes(sfx: number, music: number): void {
    setVolumes({ sfx: Math.min(1, sfx), music: Math.min(1, music) });
  },

  scene(w: World | null, s: Scene): void {
    if (w !== world) {
      tracks.clear();
      awake = false;
      born = !!w?.creatures.some((c) => c.alive);
      coins = 0;
      silence();
    }
    world = w;
    if (s !== scene) {
      if (s === 'band') stopScore(0.12);
      if (scene === 'band') quietUntil = now() + 0.4;
    }
    scene = s;
  },

  hush(): void {
    pencil(0, 0.5, false);
    suspendAudio();
  },

  // ------------------------------------------------------------------ the pencil

  pen(speed: number): void {
    if (speed > 0) pencil(speed, 0.55, true);
    else pencil(0, 0.5, false);
  },

  /** The ink dries: a wet bloom, a pop, and the music lifting its head. */
  dry(): void {
    const b = buses();
    if (!live() || !b) return;
    const wet = shot('bloom', { bus: b.ui, db: 0, take: born ? undefined : 0, jitter: 0.04 });
    // the pop, tuned to the chord: a round bubble that lands as the eyes open
    const { chord, key } = nowChord();
    const root = snapTo(chord, 60) + key;
    boingNote(root, now() + 0.1, 0.22, wet ? 0.13 : 0.28, b.ui);
    if (!wet) S.poof(undefined, 0.6);
    sparkle(0.12, born ? 5 : 8, born ? 0.26 : 0.36, undefined, 'glock', born ? 0.05 : 0.058);
    S.blinkTicks(0.34);
  },

  // ------------------------------------------------------------------- voices

  voice(cr: Creature, mood: Mood, delay = 0): void {
    if (!live()) return;
    creatureFeels(cr, mood, world ? world.centroid(cr).x : undefined, delay);
  },

  // ------------------------------------------------------------------- interface

  ui(kind: 'tap' | 'back' | 'page' | 'unlock' | 'best' | 'metres' | 'stick' | 'nope' | 'pluck' | 'coin'): void {
    const b = buses();
    if (!live() || !b) return;
    const t = now();
    const u = b.ui;
    switch (kind) {
      case 'tap':
        if (!shot('tap', { bus: u, db: -2 })) S.uiTap('tap');
        break;
      case 'back':
        if (!shot('tap', { bus: u, db: -3, rate: 0.72 })) S.uiTap('back');
        break;
      case 'page':
        if (!shot('flip', { bus: u, db: 2 })) S.uiTap('page');
        break;
      case 'stick':
        shot('slap', { bus: u, db: 1 });
        break;
      case 'nope':
        // two low notes with a frown
        for (const [d, m] of [[0, 55], [0.13, 51]] as const) boingNote(m, t + d, 0.16, 0.3, u);
        break;
      case 'pluck':
        note('uke', scaleNote(Math.floor(rnd(-2, 5))), t, 0.4, 0.55 * levelJitter(), u, 0.3);
        break;
      case 'coin': {
        coins = t - coinAt < 2.5 ? Math.min(8, coins + 1) : 0;
        coinAt = t;
        note('glock', scaleNote(coins + 2, 84), t, 0.3, 0.36, u, 0.4);
        note('glock', scaleNote(coins + 4, 84), t + 0.075, 0.5, 0.42, u, 0.5);
        break;
      }
      case 'metres': {
        const d = nextStep();
        note('glock', scaleNote(5), t + d, 0.3, 0.26, u, 0.4);
        note('glock', scaleNote(7), t + d + 0.09, 0.4, 0.3, u, 0.5);
        hit('wood', t + d, 0.3, u);
        break;
      }
      case 'unlock':
        shot('cork', { bus: u, db: 0 });
        sparkle(0.1, 9, 0.42, undefined, 'glock', 0.05);
        shot('cheer', { bus: u, db: -11, delay: 0.42 });
        break;
      case 'best':
        fanfare(t + nextStep(), 1);
        break;
    }
  },

  /** The losing sting: a wobble, a raspberry, and one cheeky note that asks "again?". */
  over(best: boolean): void {
    const b = buses();
    if (!live() || !b) return;
    const t = now() + 0.03;
    stopScore(0.03);
    silence();
    quietUntil = t + (best ? 3.4 : 2.5);
    const u = b.ui;
    // the band falls down the stairs
    [67, 64, 61, 58].forEach((m, i) => note('pizz', m, t + i * 0.075, 0.2, 0.55, u, 0.1));
    hit('tomL', t + 0.32, 0.55, u);
    // wah, waaah
    const wah = (m: number, at: number, d: number) => {
      const g = note('tuba', m, t + at, d, 0.62, u, 0.15);
      if (g) g.gain.setValueAtTime(0.35, t + at), g.gain.linearRampToValueAtTime(0.75, t + at + d * 0.5);
      boingNote(m + 12, t + at, d, 0.13, u);
    };
    wah(50, 0.48, 0.2);
    wah(49, 0.74, 0.2);
    wah(43, 1.0, 0.5);
    shot('deflate', { bus: u, db: -4, delay: 1.0, take: 0, jitter: 0.08 });
    if (best) fanfare(t + 1.55, 0.9);
    else {
      // ...and then: hm? hm!
      note('uke', 67, t + 1.86, 0.2, 0.5, u, 0.2);
      note('uke', 72, t + 2.02, 0.4, 0.62, u, 0.4);
      note('glock', 84, t + 2.02, 0.4, 0.3, u, 0.5);
    }
  },

  // ------------------------------------------------------------------- the simulation

  event(e: SimEvent, w: World): void {
    const b = buses();
    if (!live() || !b) return;
    if (world !== w) this.scene(w, scene);
    const cr = creature(w, e.cr);
    const x = e.x ?? (cr ? w.centroid(cr).x : undefined);
    const size = cr?.stats.size ?? 150;
    const loud = near(x);
    if (loud < 0.05 && e.type !== 'eraserWakes' && e.type !== 'guyDied') return;
    const feel = (m: Mood, d = 0) => cr && creatureFeels(cr, m, x, d, true);
    switch (e.type) {
      case 'born':
        born = true;
        if (cr) creatureHello(cr, x, 0.36);
        if (scene === 'walk') guySays('ooh', gx, 0.95);
        break;
      case 'graft':
        if (!shot('slap', { bus: b.world, x, db: 2 })) S.sticker(x);
        sparkle(0.08, 4, 0.2);
        feel('happy', 0.16);
        break;
      case 'piece':
        S.bloop(x, 620, 0.02, 0.2, 'creatures');
        feel('wah', 0.06);
        break;
      case 'tear': {
        const [why, , rest] = (e.text ?? '').split(':');
        if (why === 'snip') return; // 'snip' speaks for the whole cut
        if (why === 'erase') {
          if (gate('nib', 0.09)) M.nibble(x);
          return;
        }
        if (why === 'spike') {
          if (gate('spike', 0.12)) M.spikeCut(x);
          return;
        }
        if (why === 'stamp' || why === 'boulder') {
          if (gate('crunch', 0.15)) S.snap(x, 0.5);
          return;
        }
        if (!gate('snap', 0.05)) return;
        S.snap(x, isFinite(+rest) ? Math.max(0.4, Math.min(1, +rest / 30)) : 0.7);
        if (gate('rip', 0.4)) world1('rip', x, -8);
        break;
      }
      case 'dust': {
        const p = e.pts ?? [];
        if (gate('dust', 0.1)) S.poof(p[0], Math.min(1, p.length / 120));
        break;
      }
      case 'leap': {
        const v = Math.min(1, (e.v ?? 60) / 220);
        if (v > 0.35) S.boing(x, size, 0.3 + 0.5 * v);
        else if (gate('hop', 0.25)) S.whoosh(x, size, 0.3, 0.2);
        if (v > 0.5) feel('effort');
        if (v > 0.6 && cr?.id === w.guy?.ride && gate('whee', 5)) guySays('whee', gx, 0.12);
        break;
      }
      case 'board':
        world1('tap', x, -4, 1.25);
        S.gripSqueak(x);
        if (gate('board', 3)) guySays('squeak', x, 0.05);
        break;
      case 'bail':
        S.whoosh(x, 60, 0.7, 0.3);
        guySays('eek', x);
        break;
      case 'bridge':
        world1('slap', x, -2, 0.7);
        M.creak(x, 0.6, 180);
        feel('effort', 0.1);
        break;
      case 'swift': {
        // a run of notes that climbs with every one in a row
        const n = Math.min(6, e.v ?? 1);
        for (let k = 0; k < 3 + Math.min(3, n); k++) note('glock', scaleNote(k + n, 72), now() + 0.06 * k, 0.3, 0.34, b.ui, 0.4);
        guySays('yay', gx, 0.1);
        break;
      }
      case 'crossed':
        for (const k of [2, 4]) note('uke', scaleNote(k, 60), now() + 0.07 * k, 0.4, 0.42, b.ui, 0.3);
        guySays('yay', gx, 0.15);
        break;
      case 'gasp':
        world1('rip', x, 3);
        S.whoosh(x, 220, 1, 0.5);
        for (const [d, m] of [[0, 45], [0.12, 39]] as const) note('tuba', m, now() + d, 0.25, 0.7, b.world, 0.1);
        guySays('eek', gx, 0.05);
        break;
      case 'stub':
        world1('cork', x, -3, 1.3);
        S.whoosh(x, 40, 0.5, 0.6);
        break;
      case 'aboard':
        S.boing(x, size, 0.4);
        world1('tap', x, -5, 1.4);
        break;
      case 'bowled':
        S.bonk(x, 0.9);
        S.boing(x, 90, 0.9);
        guySays('eek', gx, 0.05);
        break;
      case 'flag':
        world1('cork', x, 0, 1.2);
        sparkle(0.05, 6, 0.36);
        guySays('yay', gx, 0.2);
        break;
      case 'quick':
        duck(8, 1.2);
        for (const k of [0, 1, 2]) note('uke', 67 + k * 2, now() + 0.06 * k, 0.25, 0.5, b.ui, 0.15);
        for (let k = 0; k < 6; k++) hit('wood', now() + 0.45 + k * 0.5, 0.32, b.ui, k % 2 ? 0.86 : 1);
        break;
      case 'arm':
        world1(e.text === 'sword' ? 'shing' : 'bloom', x, 1);
        for (const k of [0, 4, 7]) note('glock', 72 + k, now() + 0.05 * k, 0.4, 0.34, b.ui, 0.4);
        break;
      case 'thud':
        world1('slam', x, -4, 1.3);
        break;
      case 'gearOver':
        world1('sticks', x, -2, 1.2);
        break;
      case 'big':
        if (e.text === 'cat') shot('meow', { bus: b.world, db: 0, delay: 0.25 });
        else if (e.text === 'moon') shot('shimmer', { bus: b.world, db: 0, delay: 0.3 });
        else if (e.text === 'sneeze') shot('sneeze', { bus: b.world, db: -7, delay: 0.1, jitter: 0 });
        else if (e.text === 'stampede') {
          // small feet, low enough to be feet, with a floor under them; and back again, in more of a hurry
          for (const [d, rate] of [[0.35, 0.68], [4.5, 0.8]] as const) {
            shot('herd', { bus: b.world, db: 1, delay: d, rate });
            for (let k = 0; k < 14; k++) hit(k % 3 ? 'tomL' : 'tomH', now() + d + 0.1 + k * (0.13 / rate) * 0.7 + rnd(0, 0.03), 0.34 * Math.sin((Math.PI * (k + 1)) / 15), b.world);
          }
        }
        else for (let k = 0; k < 6; k++) note('glock', scaleNote(9 - k, 72), now() + 0.2 + 0.16 * k, 0.4, 0.3, b.ui, 0.5);
        break;
      case 'swat':
        duck(6, 0.4);
        shot('swat', { bus: b.world, db: -3, jitter: 0 });
        shot('purr', { bus: b.world, db: 0, delay: 1.1 });
        guySays('yay', gx, 1.2);
        break;
      case 'choo':
        duck(5, 0.3);
        guySays('eek', gx, 0.15);
        break;
      case 'bit':
        // a poke in the roadside: each in its own voice
        if (e.text === 'bell') for (const [d, m] of [[0, 88], [0.16, 84], [0.32, 88], [0.48, 84]] as const) note('glock', m, now() + d, 0.5, 0.5, b.world, 0.3);
        else if (e.text === 'mushroom') world1('deflate', x, -6, 1.5);
        else if (e.text === 'flower') world1('sneeze', x, -7, 1.7);
        else if (e.text === 'bird') whistle(88, now(), 0.16, 0.14, b.world, 79), whistle(91, now() + 0.2, 0.2, 0.12, b.world, 84);
        else boingNote(e.text === 'mole' ? 52 : 64, now(), 0.3, 0.32, b.world);
        this.ui('coin');
        break;
      case 'letgo':
        M.creak(x, 0.35, 260);
        feel('happy', 0.1);
        break;
      case 'stuck':
        if (gate('stuck', 2)) {
          guySays('hm', gx, 0.1);
          note('uke', scaleNote(3, 60), now() + nextStep(), 0.3, 0.36, b.ui, 0.2);
        }
        break;
      case 'plane':
        world1('plane', undefined, -2, 0.7);
        guySays('eek', gx, 0.55);
        break;
      case 'rumble':
        world1('crumple', x, -2, 0.55, () => S.poof(x, 0.8));
        guySays('eek', gx, 0.25);
        break;
      case 'snipsCome':
        world1('shing', x, 1, 1, () => M.snip(x, 0.9));
        guySays('eek', gx, 0.2);
        break;
      case 'snip':
        world1('snip', x, 3, 1, () => M.snip(x, 0.9));
        feel('ow');
        break;
      case 'jam':
        world1('snip', x, 0, 0.7, () => M.snip(x, 0.6));
        M.knockHit(x, 'scissors');
        feel('boast', 0.18);
        break;
      case 'boom':
        if (shot('boom', { bus: b.world, x, db: nearDb(x) })) {
          // what a phone can play of it: paper and a pop
          S.bonk(x, 0.7 * loud);
          shot('crumple', { bus: b.world, x, db: -6 + nearDb(x), delay: 0.06 });
          duck(8, 0.25);
        } else S.boom(x);
        break;
      case 'smash':
        world1('crumple', x, 1, 0.85, () => S.poof(x, 0.7));
        S.snap(x, 0.9);
        feel('ow', 0.03);
        break;
      case 'shatter':
        world1('crumple', x, 5, 1, () => S.poof(x, 1), 2);
        S.bonk(x, 1);
        duck(5, 0.12);
        sparkle(0.12, 4, 0.22);
        feel('boast', 0.25);
        break;
      case 'throw':
        S.whoosh(x, size, 0.9);
        feel('effort');
        break;
      case 'grab':
        S.gripSqueak(x);
        break;
      case 'stamp': {
        const v = e.v ?? 0;
        world1('slam', x, v ? 0 : -5, 1, () => S.thump(x, 0.9, 420));
        if (loud > 0.4) hit('tomL', now(), 0.5 * loud, b.world);
        if (v) duck(6, 0.1);
        break;
      }
      case 'rub':
        rubHit = Math.min(1, rubHit + 0.25);
        if (gate('rub', 0.35)) feel('ow');
        break;
      case 'rescue':
        world1('sticks', x, 3, 1, () => S.snap(x, 1));
        sparkle(0.12, 8, 0.4);
        shot('cheer', { bus: b.world, x, db: -5, delay: 0.22 });
        feel('happy', 0.35);
        guySays('yay', gx, 0.7);
        break;
      case 'pickup':
        if (e.text === 'ink') {
          world1('cork', x, 1);
          M.slosh(x, 0.7);
          sparkle(0.1, 4, 0.3, undefined, 'kalim');
        } else this.ui('coin');
        break;
      case 'eraserWakes':
        awake = true;
        void want('rub');
        for (const [d, m] of [[0, 40], [0.22, 41], [0.44, 40]] as const) note('tuba', m, now() + d, 0.2, 0.7, b.world, 0.12);
        rubHit = 1;
        guySays('hm', gx, 0.5);
        break;
      case 'squish':
        M.squish(x);
        feel('happy', 0.1);
        break;
      case 'left':
        whistle(74, now(), 0.35, 0.12, b.world, 79);
        break;
      case 'fell':
        S.fallWhistle(x);
        feel('wah');
        break;
      case 'guyDied':
        duck(10, 0.5);
        guySays('die', x);
        if (e.text === 'blast') world1('boom', x, -4);
        else if (e.text === 'fell') S.fallWhistle(x);
        else if (e.text === 'squashed') world1('crumple', x, 4, 0.8);
        else if (e.text === 'stamped') world1('slam', x, 2, 0.9);
        else if (e.text === 'snipped') world1('snip', x, 3);
        else if (e.text === 'drowned') world1('splash', x, 2), M.drownBubbles(x);
        else S.poof(x, 0.9);
        break;
      // ---- a dare
      case 'bell':
        for (const [d, k] of [[0, 1], [0.16, 0.8]] as const) note('glock', 79, now() + d, 0.7, 0.7 * k, b.world, 0.4), note('glock', 91, now() + d, 0.5, 0.35 * k, b.world, 0.4);
        hit('crash', now(), 0.4, b.world);
        break;
      case 'windup':
        M.creak(x, 0.35, 330);
        feel('effort', 0.05);
        break;
      case 'bonk': {
        const v = Math.min(1, (e.v ?? 0) / 900);
        S.bonk(x, 0.55 + 0.45 * v);
        world1('slap', x, -6 + 7 * v, 1.1 - 0.35 * v);
        if (v > 0.5) S.boing(x, size, 0.5 * v), hit('tomL', now(), 0.6 * v, b.world);
        if (v > 0.35) duck(5 * v, 0.1);
        feel('ow', 0.05);
        break;
      }
      case 'crumble':
        if (gate('crumble', 0.2)) M.nibble(x), S.poof(x, 0.35);
        break;
      case 'out':
        S.fallWhistle(x);
        feel('wah');
        break;
      case 'duelOver':
        shot('cheer', { bus: b.world, db: -2, delay: 0.55 });
        sparkle(0.4, 6, 0.35);
        break;
      case 'secondWind':
        quietUntil = 0;
        sparkle(0, 9, 0.45);
        guySays('phew', x, 0.35);
        break;
      default:
        break;
    }
  },

  /** Once per rendered frame. */
  frame(w: World | null, timeScale: number, i: SoundInfo): void {
    pencilFrame();
    if (!live()) return;
    if (w !== world || i.scene !== scene) this.scene(w, i.scene);
    const t = now();
    const walking = i.scene === 'walk' || i.scene === 'duel';
    const paused = i.paused && walking;
    slowV = walking ? Math.max(0, Math.min(1, (1 - timeScale) / 0.8)) : 0;
    setSlow(paused ? 1 : slowV, paused ? 0.85 : i.drawing ? 1 : 0);
    if (w?.guy) {
      const g = w.guy;
      let sx = 0;
      if (g.alive && g.ids.length) {
        for (const q of g.ids) sx += w.P.x[q];
        gx = w.duel ? 0 : sx / g.ids.length; // a dare is heard from the middle of the scrap
      }
      setPanView(gx + 60, 760);
    } else setPanView(360, 720);

    // ---- music
    if (i.scene !== 'band' && t >= quietUntil) {
      if (!scorePlaying()) startScore();
      want01s.arr = i.scene === 'home' ? HOME : i.scene === 'duel' ? DUEL : ((i.place % 7) + 7) % 7;
      want01s.tune = i.scene === 'over' ? false : born || i.scene !== 'walk';
      want01s.beat = i.scene === 'duel' || (i.scene === 'walk' && awake);
      want01s.danger = i.scene === 'walk' && !paused ? i.danger : 0;
      scoreFrame(want01s);
    }

    // ---- the place
    for (const k of LOOPS) want01[k] = 0;
    if (i.scene === 'walk' && !paused) {
      const P = WILD[((i.place % 7) + 7) % 7];
      for (const k in P.beds) want01[k as LoopName] = P.beds[k as LoopName]!;
      for (const [name, every, spread] of P.calls) {
        const at = callAt.get(name);
        if (at === undefined || at < t - 60) callAt.set(name, t + rnd(1.5, every));
        else if (t >= at) {
          shot(name, { bus: buses()!.ambience, db: rnd(-6, 0), delay: 0, x: gx + rnd(-300, 300) });
          callAt.set(name, t + every + rnd(0, spread));
        }
      }
    }
    // ---- the Eraser: a scrub you can hear coming
    if (awake && i.scene === 'walk' && !paused && w?.guy?.alive) {
      rubHit *= 0.94;
      const d = Math.max(0, Math.min(1, i.danger));
      want01.rub = Math.min(0.8, 0.05 + 0.66 * d * d + 0.3 * rubHit);
      rubRate = 0.82 + 0.4 * d;
    }
    if (w && walking && !paused) walkFrame(w);
    else fuseWhirr(0, 0, 0, 0);
    for (const k of LOOPS) setLoop(k, want01[k], k === 'rub' ? rubRate : k === 'roll' ? rollRate : 1, k === 'rub' ? gx - 500 : k === 'roll' ? rollX : undefined);

    // ---- home: somebody yawns now and then
    if (i.scene === 'home' && w && w.creatures.length && t > sleepyAt) {
      if (sleepyAt) {
        const c = w.creatures[Math.floor(Math.random() * w.creatures.length)];
        if (c.alive) creatureFeels(c, Math.random() < 0.7 ? 'sleepy' : 'happy', w.centroid(c).x);
      }
      sleepyAt = t + rnd(7, 15);
    }
  },
};

const want01s: ScoreState = { arr: HOME, tune: true, beat: false, danger: 0 };
let rubRate = 1;
let rollRate = 1;
let rollX = 0;

function fanfare(t: number, g: number) {
  const b = buses()!;
  const u = b.ui;
  const k = scaleNote(0);
  const seq: [number, number][] = [[0, -5], [0.11, 0], [0.22, 4], [0.36, 7], [0.58, 4], [0.7, 7], [0.82, 12]];
  for (const [d, n] of seq) {
    note('pizz', k + n, t + d, 0.25, 0.6 * g, u, 0.15);
    note('glock', k + n + 12, t + d, 0.3, 0.34 * g, u, 0.4);
  }
  for (const n of [-12, 0, 4, 7]) note('uke', k + n, t + 0.82 + (n + 12) * 0.002, 0.7, 0.4 * g, u, 0.4);
  hit('cymb', t + 0.82, 0.4 * g, u);
  hit('kick', t + 0.82, 0.6 * g, u);
  shot('cheer', { bus: u, db: -2 + 20 * Math.log10(g), delay: Math.max(0, t - now()) + 0.8, take: 0 });
}

function fuseWhirr(burn: number, bx: number, spin: number, sx: number) {
  if (burn > 0) (fuses ??= S.hissLoop())?.update(burn, 0, bx);
  else if (fuses) fuses.stop(), (fuses = null);
  if (spin > 0) (whirr ??= M.whirrLoop())?.update(spin, 0, sx);
  else if (whirr) whirr.stop(), (whirr = null);
}

/** What keeps sounding: feet, landings, water, the ball, fuses, blades, wind. */
function walkFrame(w: World) {
  const R = w.walk;
  let burn = 0,
    bx = 0,
    spin = 0,
    sx = 0;
  for (const b of w.bodies) {
    if (!b.alive || (b.data.sleep ?? 0) > w.t) continue;
    const n = near(b.x);
    if (n <= 0) continue;
    if (b.kind === 'boulder') {
      const v = Math.hypot(b.x - b.px, b.y - b.py) / SUBSTEP_H;
      const a = v < 20 ? 0 : Math.min(1, v / 260) * n;
      if (a > want01.roll) (want01.roll = a), (rollX = b.x), (rollRate = 0.7 + 0.5 * Math.min(1, v / 300));
    } else if (b.kind === 'bomb') {
      const f = (0.35 + 0.65 * (1 - Math.max(0, Math.min(1, (b.data.fuse ?? 0) / 2.5)))) * n;
      if (f > burn) (burn = f), (bx = b.x);
    } else if (b.kind === 'snips' && b.data.kin && n > spin) (spin = n * 0.8), (sx = b.x);
  }
  fuseWhirr(burn, bx, spin, sx);

  if (R) {
    for (const h of R.hurdles) {
      if (h.x1 < gx - 500 || h.x0 > gx + 700) continue;
      if (h.kind === 'wind') {
        const inside = gx > h.x0 - 80 && gx < h.x1 + 40;
        want01.gust = Math.max(want01.gust, inside ? 1 : 0.35 * near((h.x0 + h.x1) / 2));
      } else if (h.kind === 'pond') want01.sea = Math.max(want01.sea, 0.3 * near((h.x0 + h.x1) / 2));
    }
  }

  for (const cr of w.creatures) {
    if (!cr.alive) {
      tracks.delete(cr.id);
      continue;
    }
    const c = w.centroid(cr);
    const n = near(c.x);
    let q = tracks.get(cr.id);
    const step = Math.floor(cr.brain.gaitPhase * 2);
    if (!q) {
      tracks.set(cr.id, { step, bounceAt: cr.bounceAt, t: w.t, y: c.y, vy: 0, landed: w.t, slosh: 0 });
      continue;
    }
    if (n > 0.1 && !cr.bridge) {
      const lead = w.guy?.ride === cr.id ? 1 : 0.5;
      // feet: big ones knock, small ones tick
      if ((cr.gait === 'walk' || cr.gait === 'scurry') && step > q.step && step - q.step <= 2) {
        S.footstep(c.x, cr.stats.size, (cr.gait === 'scurry' ? 0.55 : 0.95) * lead * n);
        if (cr.stats.size > 260 && lead === 1) hit('tomL', now(), 0.16 * n, buses()!.world, 0.8);
      }
      // the legless go in bounces
      if (q.bounceAt >= 0 && cr.bounceAt < 0 && w.t > cr.leapUntil && gate('bounce' + cr.id, 0.12)) {
        const b = buses()!;
        boingNote(Math.max(45, 74 - cr.stats.size / 12), now(), 0.16, 0.13 * lead * n, b.world);
      }
      // a pond under it
      if (R && w.t > q.slosh) {
        for (const h of R.hurdles)
          if (h.kind === 'pond' && c.x > h.x0 && c.x < h.x1 && Math.abs(c.y - h.y0) < cr.stats.h) {
            if (q.slosh === 0 || w.t - q.slosh > 1.2) world1('splash', c.x, -2, 1, () => M.splash(c.x, 0.7));
            else M.slosh(c.x, 0.5 * n);
            q.slosh = w.t + rnd(0.28, 0.5);
          }
      }
      const dt = w.t - q.t;
      const vy = dt > 0 ? (c.y - q.y) / dt : q.vy;
      if (q.vy > 300 && vy < q.vy * 0.35 && w.t - q.landed > 0.25) {
        S.thump(c.x, Math.max(0.12, Math.min(1, (q.vy - 300) / 900)) * n * (0.6 + 0.4 * lead), cr.stats.size);
        q.landed = w.t;
      }
      q.vy = vy;
    }
    q.t = w.t;
    q.y = c.y;
    q.step = step;
    q.bounceAt = cr.bounceAt;
  }
}
