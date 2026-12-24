// A robot player for the Long Walk: draws real doodles (tests/fixtures/doodles.json) and answers
// what stops the party with simple lines, the way a person would. Reports how far each kind of
// player gets and what ends their walks. Skill -1 draws once and never again.
// `npx tsx tools/walkbot.ts [runs] [skill 0..1] [trace]`
import { readFileSync } from 'node:fs';
import { World } from '../src/sim/world';
import { startWalk, metres, type WalkDef } from '../src/sim/walk';
import { WALK, WORLD } from '../src/tuning';
import { mulberry32 } from '../src/sim/rng';
import { guyCentre } from '../src/sim/littleguy';

type P = { x: number; y: number; t?: number };
const raw = JSON.parse(readFileSync(new URL('../tests/fixtures/doodles.json', import.meta.url), 'utf8')) as Record<string, number[][][]>;
export const cats = Object.keys(raw);
export function doodle(cat: string, k: number, scale = 1): P[][] {
  const list = raw[cat];
  return list[k % list.length].map((s) => {
    const out: P[] = [];
    for (let i = 0; i < s.length; i += 2) out.push({ x: s[i] * scale, y: s[i + 1] * scale });
    return out;
  });
}
export const inkOf = (ss: P[][]) => ss.reduce((a, s) => a + s.reduce((b, p, i) => (i ? b + Math.hypot(p.x - s[i - 1].x, p.y - s[i - 1].y) : 0), 0), 0);

const at = (ss: P[][], x: number, y: number) => ss.map((s) => s.map((p, i) => ({ x: p.x + x, y: p.y + y, t: i * 0.02 })));
const wobble = (a: P, b: P, r: () => number, lift = 0): P[] => {
  const n = Math.max(6, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 24));
  return Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n - lift * Math.sin((Math.PI * i) / n) + (r() - 0.5) * 6, t: i * 0.02 }));
};

export interface RunResult {
  m: number;
  t: number;
  cause: string;
  draws: number;
  inkLeft: number;
  ms: number;
  worst: number;
  party: number;
  cat: string;
  log: string[];
  /** kinds of hurdle left behind him */
  passed: string[];
}

export function play(seed: number, skill: number, opts: { trace?: boolean; maxT?: number; def?: Partial<WalkDef>; onStep?: (w: World) => void; cat?: string } = {}): RunResult {
  const r = mulberry32(seed * 7919 + 13);
  const w = new World({ floor: false, wide: 3200, seed });
  const cat = opts.cat ?? cats[Math.floor(r() * cats.length)];
  const friends = ['cat', 'duck', 'octopus', 'frog'].map((c, i) => ({ name: c, strokes: doodle(c, seed + i, 0.6), color: 2 + i }));
  startWalk(w, { seed, friends, ...opts.def });
  const R = w.walk!;
  let draws = 0,
    last = 0,
    thinkAt = -1;
  const react = 1.5 - skill * 0.9;
  const log: string[] = [];
  let seen = 0;
  const say = (s: string) => log.push(`${w.t.toFixed(1)}s ${metres(w)}m ${s}`);
  const draw = (ss: P[][], free = false) => {
    const L = inkOf(ss);
    if (!free) {
      if (L > R.ink) return false;
      R.ink -= L;
    }
    w.addStrokes(ss, 0, 2 + (draws % 6));
    draws++;
    last = w.t;
    return true;
  };
  const maxT = opts.maxT ?? 400;
  let ms = 0,
    worst = 0,
    party = 0;
  // the first drawing: free, as big as people draw on a phone
  draw(at(doodle(cat, Math.floor(r() * 12), 0.62 + r() * 0.3), 40, WALK.startY - 14), true);
  while (w.t < maxT && R.overAt < 0) {
    const t0 = performance.now();
    w.step();
    const dt = performance.now() - t0;
    ms += dt;
    worst = Math.max(worst, dt);
    opts.onStep?.(w);
    for (; seen < w.events.length; seen++) {
      const e = w.events[seen];
      if (['tear', 'jump', 'swing', 'rub', 'hit', 'land', 'dust'].includes(e.type)) continue;
      say(`${e.type} ${e.cr ?? ''} ${e.text ?? ''}${e.v !== undefined ? ' ' + Math.round(e.v) : ''}`);
    }
    party = Math.max(party, w.creatures.filter((c) => c.alive).length);
    const g = w.guy!;
    if (!g.alive || (w.steps & 3)) continue;
    R.ink = Math.min(WALK.inkMax, R.ink); // (metres give ink in the game layer)
    const c = guyCentre(w, g);
    const carriers = w.creatures.filter((q) => q.alive && !q.bridge && w.t - q.bornAt < 90 && Math.abs(w.centroid(q).x - c.x) < 420);
    const stuck = R.stuck ?? null;
    const alone = g.ride < 0 && g.heldBy < 0 && !carriers.length;
    if (skill < 0) continue; // one drawing, then hands off
    if (!stuck && !alone) {
      thinkAt = -1;
      continue;
    }
    if (thinkAt < 0) thinkAt = w.t + react * (0.7 + 0.6 * r());
    if (w.t < thinkAt || w.t - last < 1.6) continue;
    thinkAt = -1;
    if (stuck && !w.creatures.some((q) => q.alive && q.bridge && q.bridge.x1 > stuck.x1 - 8 && q.bridge.x0 < stuck.x0 + 8)) {
      if (r() > 0.35 + skill * 0.65) {
        // a wrong idea: some doodle
        draw(at(doodle(cats[Math.floor(r() * cats.length)], Math.floor(r() * 12), 0.5), c.x + 60, w.land!.floor(c.x + 60) - 60));
        continue;
      }
      const L = { y: (x: number) => (isFinite(w.land!.y(x)) ? w.land!.y(x) : x < stuck.x0 + 1 ? stuck.y0 : stuck.y1) };
      if (stuck.kind === 'cliff') draw([wobble({ x: stuck.x0 - 40 - (stuck.y0 - stuck.y1) * 0.8, y: stuck.y0 - 8 }, { x: stuck.x0 + 36, y: stuck.y1 - 10 }, r)]);
      else draw([wobble({ x: stuck.x0 - 44 - r() * 20, y: L.y(stuck.x0 - 50) - 10 }, { x: stuck.x1 + 44 + r() * 20, y: L.y(stuck.x1 + 50) - 10 }, r, stuck.kind === 'pond' ? 6 : 10)]);
      continue;
    }
    if (alone) {
      const k = 0.35 + r() * 0.3;
      for (let tries = 0; tries < 6; tries++) if (draw(at(doodle(cats[Math.floor(r() * cats.length)], Math.floor(r() * 12), k), c.x + 50, w.land!.floor(c.x + 50) - 14))) break;
    }
  }
  if (opts.trace) for (const l of log) console.log('  ' + l);
  return { m: metres(w), t: w.t, cause: R.overAt < 0 ? 'time' : R.cause, draws, inkLeft: R.ink, ms: ms / w.steps, worst, party, cat, log, passed: R.hurdles.filter((h) => h.x1 < R.far - 30).map((h) => h.kind) };
}

if (process.argv[1]?.endsWith('walkbot.ts')) {
  const [n = 20, skill = 0.7, trace = ''] = process.argv.slice(2);
  const out: RunResult[] = [];
  for (let s = 1; s <= +n; s++) {
    const q = play(s, +skill, { trace: trace === 'trace' });
    out.push(q);
    console.log(`#${String(s).padStart(2)} ${q.cat.padEnd(12)} ${String(q.m).padStart(4)} m ${q.t.toFixed(0).padStart(4)} s  ${q.cause.padEnd(11)} draws ${q.draws} party ${q.party}  ${q.ms.toFixed(2)} ms/step (worst ${q.worst.toFixed(1)})`);
  }
  const ms = out.map((o) => o.m).sort((a, b) => a - b);
  const causes: Record<string, number> = {};
  for (const o of out) causes[o.cause] = (causes[o.cause] ?? 0) + 1;
  console.log(`median ${ms[ms.length >> 1]} m, best ${ms[ms.length - 1]}, worst ${ms[0]}; median time ${out.map((o) => o.t).sort((a, b) => a - b)[out.length >> 1].toFixed(0)} s;`, causes);
  void WORLD;
}
