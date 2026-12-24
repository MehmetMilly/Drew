// Dares between strangers' doodles, nobody watching. `npx tsx tools/duelbot.ts [fights]`
import { World } from '../src/sim/world';
import { startDuel } from '../src/sim/duel';
import { mulberry32 } from '../src/sim/rng';
import { cats, doodle } from './walkbot';

export interface Fight {
  a: string;
  b: string;
  winner: number | null;
  t: number;
  bonks: number;
  /** where everything ended up, for telling two runs apart */
  hash: number;
}

function stand(c: string, i: number, k: number) {
  const s = doodle(c, i, k);
  let x0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const l of s) for (const p of l) (x0 = Math.min(x0, p.x)), (x1 = Math.max(x1, p.x)), (y1 = Math.max(y1, p.y));
  return s.map((l) => l.map((p) => ({ x: p.x - (x0 + x1) / 2, y: p.y - y1 })));
}

export function fight(seed: number): Fight {
  const r = mulberry32(seed * 104729 + 7);
  const one = () => ({ c: cats[Math.floor(r() * cats.length)], i: Math.floor(r() * 12), k: 0.45 + 0.4 * r() });
  const A = one(),
    B = one();
  const w = new World({ floor: false, wide: 3200, seed: 3 });
  startDuel(w, { seed: 3 + seed, foe: { name: B.c, strokes: stand(B.c, B.i, B.k), color: 1 } });
  for (let i = 0; i < 30; i++) w.step();
  w.addStrokes(stand(A.c, A.i, A.k).map((s) => s.map((p, k) => ({ x: p.x - 150, y: p.y + w.land!.y(-150) - 10, t: k * 0.01 }))), 0, 0);
  const d = w.duel!,
    t0 = w.t;
  for (let i = 0; i < 60 * 45 && d.phase !== 'over'; i++) w.step();
  let h = 7;
  for (let i = 0; i < w.P.n; i++) h = (Math.imul(h, 31) + Math.round(w.P.x[i] * 1000) + Math.round(w.P.y[i] * 1000)) | 0;
  return { a: `${A.c}:${A.i}`, b: `${B.c}:${B.i}`, winner: d.phase === 'over' ? (d.winner as number) : null, t: w.t - t0, bonks: d.bonks, hash: h };
}

if (process.argv[1]?.endsWith('duelbot.ts')) {
  for (let s = 1; s <= +(process.argv[2] ?? 20); s++) {
    const f = fight(s);
    console.log(`${f.a.padEnd(16)} ${f.b.padEnd(16)} ${f.winner === null ? 'nobody' : f.winner === 0 ? 'first' : 'second'}  ${f.t.toFixed(1)} s  ${f.bonks} bonks`);
  }
}
