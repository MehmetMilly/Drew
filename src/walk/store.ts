// Everything the phone remembers (design.md §16): who lives at Home, the Field Guide, crayons,
// how far, settings. One versioned object in localStorage; every read and write is wrapped, so
// the game runs with storage empty, full or missing.
import { CRAYONS } from '../render/crayons';
import { META } from '../tuning';
import type { Creature } from '../sim/creature';
import { strokesText, textStrokes, type Pt } from './codec';

export interface Doodle {
  id: string;
  name: string;
  /** strokesText: feet at y = 0, centred on x = 0 */
  ink: string;
  color: number;
  /** what the game thinks it is, and how sure it was */
  label: string | null;
  p: number;
  /** day it was born, YYYY-MM-DD */
  born: string;
  walks: number;
  metres: number;
  /** plasters, where it was hurt (drawn coordinates) */
  scars: [number, number][];
  loved?: boolean;
  temper?: Creature['temper'];
  /** where it came from, when nobody here drew it */
  from?: string;
  /** dares won */
  wins?: number;
}

export interface GuidePage {
  ink: string;
  color: number;
  name: string;
  day: string;
}

export interface SaveData {
  v: 1;
  best: number;
  walks: number;
  metres: number;
  friends: Doodle[];
  guide: Record<string, GuidePage>;
  /** crayon ids owned, in the order they are used */
  box: string[];
  /** owned, but put away: newborns do not use these */
  away: string[];
  /** crayon ends found, toward the next crayon */
  stubs: number;
  /** day of the last letter read */
  letter: string;
  taught: string[];
  graves: { metres: number; text: string }[];
  /** the thing Little Guy is asking for */
  wish: string | null;
  wishes: number;
  day: { last: string; streak: number; walked: boolean; best: number };
  /** bought */
  owned: string[];
  /** a crayon borrowed for a day: id, until (ms) */
  lent: { id: string; until: number } | null;
  duels: { won: number; lost: number };
  /** things whose trick has been seen (knows.ts) */
  tricks: string[];
  /** big surprises seen so far (sim/big.ts): the next walk starts with the one after */
  bigs: number;
  born: number;
  settings: { sound: number; music: number; buzz: boolean; calm: boolean };
}

const KEY = 'drew2';

const fresh = (): SaveData => ({
  v: 1,
  best: 0,
  walks: 0,
  metres: 0,
  friends: [],
  guide: {},
  box: CRAYONS.filter((c) => c.pack === 'start').map((c) => c.id),
  away: [],
  stubs: 0,
  letter: '',
  taught: [],
  graves: [],
  wish: null,
  wishes: 0,
  day: { last: '', streak: 0, walked: false, best: 0 },
  owned: [],
  lent: null,
  duels: { won: 0, lost: 0 },
  tricks: [],
  bigs: 0,
  born: 0,
  settings: { sound: 1, music: 0.8, buzz: true, calm: false },
});

let data: SaveData | null = null;

export function save(): SaveData {
  if (data) return data;
  let d = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const q = JSON.parse(raw) as Partial<SaveData>;
      if (q && q.v === 1) d = { ...d, ...q, settings: { ...d.settings, ...(q.settings ?? {}) }, day: { ...d.day, ...(q.day ?? {}) } };
    }
  } catch {
    /* play on without */
  }
  d.friends = d.friends.filter((f) => f && typeof f.ink === 'string' && textStrokes(f.ink).length);
  d.box = d.box.filter((id) => CRAYONS.some((c) => c.id === id));
  if (!d.box.length) d.box = fresh().box;
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches && !d.walks) d.settings.calm = true;
  return (data = d);
}

let queued = false;
/** Write soon: many changes in a row are one write. */
export function keep() {
  if (queued) return;
  queued = true;
  setTimeout(flush, 250);
}
export function flush() {
  queued = false;
  try {
    localStorage.setItem(KEY, JSON.stringify(save()));
  } catch {
    /* full or blocked: keep playing */
  }
}
if (typeof addEventListener === 'function') {
  addEventListener('pagehide', flush);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => document.hidden && flush());
}

export function forgetAll() {
  data = fresh();
  flush();
}

export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Same number for everyone on the same day. */
export function dayNumber(d = new Date()): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
}

export const inkOf = (d: { ink: string }): Pt[][] => textStrokes(d.ink);
export const packInk = (s: readonly (readonly Pt[])[]) => strokesText(s);

/** The colours the player can draw with, as indices into CRAYONS. */
export function crayonBox(): number[] {
  const s = save();
  const ids = s.box.slice();
  if (s.lent && s.lent.until > Date.now() && !ids.includes(s.lent.id)) ids.push(s.lent.id);
  const use = ids.filter((id) => !s.away.includes(id));
  return (use.length ? use : ids).map((id) => CRAYONS.findIndex((c) => c.id === id)).filter((i) => i >= 0);
}

/** Crayon ends needed for the next found crayon, and which one it is (null: found them all). */
export function nextCrayon(): { id: string; need: number } | null {
  const s = save();
  const found = CRAYONS.filter((c) => c.pack === 'walk');
  const k = found.findIndex((c) => !s.box.includes(c.id));
  return k < 0 ? null : { id: found[k].id, need: META.stubs[Math.min(k, META.stubs.length - 1)] };
}

/** Crayon ends picked up on a walk. Returns crayons that just became whole. */
export function addStubs(n: number): string[] {
  const s = save();
  const won: string[] = [];
  s.stubs += n;
  for (let q = nextCrayon(); q && s.stubs >= q.need; q = nextCrayon()) {
    s.stubs -= q.need;
    s.box.push(q.id);
    won.push(q.id);
  }
  keep();
  return won;
}

/** Field Guide rewards: a crayon at so many things found. */
export function guideCrayon(): string | null {
  const s = save();
  const n = Object.keys(s.guide).length;
  for (const [need, id] of META.guideCrayons) if (n >= need && !s.box.includes(id)) return s.box.push(id), keep(), id;
  return null;
}

/** Someone moves in at Home. The oldest nobody is fond of moves to the country. */
export function settle(d: Doodle) {
  const s = save();
  const k = s.friends.findIndex((f) => f.id === d.id);
  if (k >= 0) s.friends[k] = d;
  else s.friends.push(d);
  while (s.friends.length > META.friendsMax) {
    const i = s.friends.findIndex((f) => !f.loved && f.id !== d.id);
    s.friends.splice(i < 0 ? 0 : i, 1);
  }
  keep();
}

export const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
