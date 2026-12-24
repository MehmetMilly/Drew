// How long does a player sit there with nothing happening, and could they have done anything about it?
// A walk with a wasteful player (draws extra doodles, sloppy lines, a real crayon). A dead spell is
// 4 s or more without getting anywhere, sorted by what the player was told and had.
//   npx tsx tools/deadtime.ts [runs] [first seed] [trace]
import { World } from '../src/sim/world';
import { guyCentre } from '../src/sim/littleguy';
import { metres, startWalk } from '../src/sim/walk';
import { mulberry32 } from '../src/sim/rng';
import { WALK, WALKVIEW, WORLD } from '../src/tuning';
import { cats, doodle, inkOf } from './walkbot';

type P = { x: number; y: number; t?: number };
export interface Dead { seed: number; m: number; from: number; s: number; why: 'no hint' | 'no ink' | 'thinking'; what: string }
export interface Spent { m: number; t: number; cause: string; dead: Dead[]; draws: number }

export function waste(seed: number, trace = false, onStep?: (w: World) => void): Spent {
  const r = mulberry32(seed * 7919 + 13);
  const w = new World({ floor: false, wide: 3200, seed });
  startWalk(w, { seed, friends: ['cat', 'duck', 'frog'].map((c, i) => ({ name: c, strokes: doodle(c, seed + i, 0.6), color: 2 + i })) });
  const R = w.walk!,
    g = w.guy!;
  const dead: Dead[] = [];
  let draws = 0,
    last = 0,
    think = -1,
    lastM = 0,
    best = -1e9,
    since = 0,
    noHint = 0,
    noInk = 0,
    extra = 30;
  const put = (ss: P[][], free = false) => {
    // a crayon that runs out stops mid-line, as it does under a finger
    let left = free ? WALKVIEW.firstInk : R.ink;
    const cut: P[][] = [];
    for (const s of ss) {
      const o: P[] = [s[0]];
      for (let i = 1; i < s.length && left > 0; i++) (left -= Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y)), left > 0 && o.push(s[i]);
      if (o.length > 1) cut.push(o);
      if (left <= 0) break;
    }
    if (!free) R.ink = Math.max(0, R.ink - inkOf(cut));
    if (inkOf(cut) >= 20) w.addStrokes(cut, 0, 2 + (draws % 6));
    draws++;
    last = w.t;
  };
  const someone = (x: number, size: number) => {
    const d = doodle(cats[Math.floor(r() * cats.length)], Math.floor(r() * 20), size);
    const y1 = Math.max(...d.flat().map((q) => q.y));
    const f = w.land!.floor(x + 40);
    put(d.map((s) => s.map((q, i) => ({ x: q.x + x, y: q.y - y1 + (isFinite(f) ? f : guyCentre(w, g).y) - 10, t: i * 0.02 }))), draws === 0);
  };
  someone(40, 0.6 + r() * 0.35);
  while (w.t < 150 && R.overAt < 0) {
    w.step();
    onStep?.(w);
    if (trace) for (const e of w.events.splice(0)) if (!['tear', 'jump', 'swing', 'rub', 'hit', 'land', 'dust'].includes(e.type)) console.log(`  ${w.t.toFixed(1)}s ${metres(w)}m ${e.type} ${e.cr ?? ''} ${e.text ?? ''}`);
    if (!g.alive) continue;
    const c = guyCentre(w, g);
    const m = metres(w);
    if (m > lastM) (R.ink = Math.min(WALK.inkMax, R.ink + (m - lastM) * WALK.inkPerMetre)), (lastM = m);
    // what a line across the thing he is stuck at would cost
    const h = R.stuck;
    const need = h ? Math.hypot(h.x1 - h.x0 + 70, h.y1 - h.y0) : 0;
    if (R.far > best + 30) {
      const s = w.t - since;
      if (s >= 4 && best > -1e8) dead.push({ seed, m, from: since, s, why: noHint > s * 0.5 ? 'no hint' : noInk > s * 0.4 ? 'no ink' : 'thinking', what: `ride ${g.ride} ${h?.kind ?? ''}` });
      (best = R.far), (since = w.t), (noHint = noInk = 0);
    } else if (!h) noHint += WORLD.dt;
    else if (R.ink < need) noInk += WORLD.dt;
    if (w.steps & 3 || w.t - last < 1.5) continue;
    const alone = g.ride < 0 && !w.creatures.some((q) => q.alive && !q.bridge && Math.abs(w.centroid(q).x - c.x) < 420);
    // people also draw for fun
    if (m > extra && !h) (extra = m + 25 + r() * 40), someone(c.x + 60, 0.35 + r() * 0.35);
    else if (h || alone || w.t - since > 5) {
      if (think < 0) think = w.t + 0.8 + r();
      if (w.t < think) continue;
      think = -1;
      if (h && r() > 0.2) {
        const a = { x: h.x0 - 20 - r() * 30 - (h.kind === 'cliff' ? (h.y0 - h.y1) * 0.6 : 0), y: h.y0 - 8 },
          b = { x: h.x1 + 15 + r() * 35, y: h.y1 - 8 };
        put([Array.from({ length: 20 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 19, y: a.y + ((b.y - a.y) * i) / 19 + (r() - 0.5) * 6, t: i * 0.02 }))]);
      } else someone(c.x + 50, 0.35 + r() * 0.3);
    }
  }
  if (g.alive === false && w.t - since >= 4) dead.push({ seed, m: metres(w), from: since, s: w.t - since, why: noHint > (w.t - since) * 0.5 ? 'no hint' : noInk > (w.t - since) * 0.4 ? 'no ink' : 'thinking', what: `then ${R.cause}` });
  return { m: metres(w), t: w.t, cause: R.overAt < 0 ? 'time' : R.cause, dead, draws };
}

if (process.argv[1]?.endsWith('deadtime.ts')) {
  const [n = '60', first = '1', trace = ''] = process.argv.slice(2);
  const all: Spent[] = [];
  for (let s = +first; s < +first + +n; s++) all.push(waste(s, trace === 'trace'));
  const T = all.reduce((a, q) => a + q.t, 0);
  for (const why of ['no hint', 'no ink', 'thinking'] as const) {
    const d = all.flatMap((q) => q.dead).filter((q) => q.why === why);
    console.log(`${why.padEnd(9)} ${String(d.length).padStart(3)} spells, ${((100 * d.reduce((a, q) => a + q.s, 0)) / T).toFixed(1)}% of all play, longest ${Math.max(0, ...d.map((q) => q.s)).toFixed(0)} s, ended the walk ${d.filter((q) => q.what.startsWith('then')).length}×`);
    for (const q of d.sort((a, b) => b.s - a.s).slice(0, 7)) console.log(`   #${q.seed} at ${q.m} m from ${q.from.toFixed(0)} s for ${q.s.toFixed(0)} s  ${q.what}`);
  }
  const ms = all.map((q) => q.m).sort((a, b) => a - b);
  const causes: Record<string, number> = {};
  for (const q of all) causes[q.cause] = (causes[q.cause] ?? 0) + 1;
  console.log(`median ${ms[ms.length >> 1]} m, worst ${ms[0]}, median time ${all.map((q) => q.t).sort((a, b) => a - b)[all.length >> 1].toFixed(0)} s, draws ${(all.reduce((a, q) => a + q.draws, 0) / all.length).toFixed(1)}`, causes);
}
