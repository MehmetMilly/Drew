// Dares (design.md §12): a whole doodle inside a link. The part after the # never leaves the
// phone that opens it, so there is no server, no account and nothing to moderate.
import { LABELS } from '../guess/labels';
import type { Creature } from '../sim/creature';
import { CRAYONS } from '../render/crayons';
import { packStrokes, toBytes, toText, unpackStrokes, type Pt } from './codec';
import { inkOf, type Doodle } from './store';
import { aThing } from './things';

export interface Dare {
  name: string;
  strokes: Pt[][];
  color: number;
  label: string | null;
  p: number;
  temper: NonNullable<Doodle['temper']>;
  /** fights it has won */
  wins: number;
  /** this is an answer: the name of the doodle it pushed off */
  beat: string;
}

export const SITE = 'https://drew.skyzad.com/';
const TEMPERS: Creature['temper'][] = ['sweet', 'jumpy', 'proud', 'sleepy', 'grumpy'];
const VERSION = 1;

const putName = (b: number[], s: string) => {
  const u = [...new TextEncoder().encode([...s].slice(0, 14).join(''))].slice(0, 40);
  b.push(u.length, ...u);
};

export function dareText(d: Doodle, beat = ''): string {
  const b: number[] = [VERSION, d.color & 63, (d.label ? LABELS.indexOf(d.label) : -1) + 1, Math.round(100 * Math.max(0, Math.min(1, d.p))), Math.max(0, TEMPERS.indexOf(d.temper ?? 'sweet')), Math.min(255, d.wins ?? 0)];
  putName(b, d.name);
  putName(b, beat);
  b.push(...packStrokes(inkOf(d), 4, 4));
  // two bytes that catch a link cut short by a chat app
  let h = 7;
  for (const v of b) h = (h * 31 + v) & 65535;
  b.push(h >> 8, h & 255);
  return toText(b);
}

/** Reads a dare; null for anything that is not one. A link can hold anything, so nothing is trusted. */
export function readDare(t: string): Dare | null {
  if (t.length > 6000 || !/^[\w-]+$/.test(t)) return null;
  const b = toBytes(t);
  const n = b.length - 2;
  let h = 7;
  for (let k = 0; k < n; k++) h = (h * 31 + b[k]) & 65535;
  if (n < 12 || b[0] !== VERSION || b[n] !== h >> 8 || b[n + 1] !== (h & 255)) return null;
  let i = 6;
  const name = () => {
    const L = Math.min(40, b[i++] ?? 0);
    const s = new TextDecoder().decode(new Uint8Array(b.slice(i, i + L)));
    i += L;
    return [...s.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim()].slice(0, 14).join('');
  };
  const who = name(),
    beat = name();
  const s = unpackStrokes(b.slice(0, n), i);
  if (!s) return null;
  return { name: who || 'Nobody', strokes: s.strokes, color: b[1] % CRAYONS.length, label: LABELS[b[2] - 1] ?? null, p: Math.min(1, b[3] / 100), temper: TEMPERS[b[4]] ?? 'sweet', wins: b[5], beat };
}

export function dareLink(d: Doodle, beat = ''): string {
  const native = location.protocol !== 'https:' || /^(localhost|127\.|192\.168\.)/.test(location.hostname);
  return `${native && !import.meta.env.DEV ? SITE : location.origin + location.pathname}#d=${dareText(d, beat)}`;
}

/** What goes in the message, above the link. */
export function dareWords(d: Doodle, beat = '', lostTo = ''): string {
  if (lostTo) return `${lostTo} pushed ${d.name} off the page. ${d.name} wants a word:`;
  if (beat) return `${d.name} just pushed ${beat} off the page. Your turn:`;
  const it = d.label && d.p > 0.3 ? `This is ${d.name}, ${aThing(d.label)}.` : `This is ${d.name}. I drew it.`;
  return `${it} Draw something that can push ${d.name} off the page:`;
}

/** The dare in the address bar, if there is one; it is taken out so a reload starts clean. */
export function takeDare(): Dare | null {
  const q = /[#&]d=([\w-]+)/.exec(location.hash);
  if (!q) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return readDare(q[1]);
}
