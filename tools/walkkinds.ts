// How each kind of trouble on the walk treats real doodles: six in a row, answered by the robot.
// `npx tsx tools/walkkinds.ts [runs] [kind,kind]`
import { play } from './walkbot';
import type { HurdleKind } from '../src/sim/walk';
const all: HurdleKind[] = ['hole', 'cliff', 'drop', 'spikes', 'pond', 'bombs', 'boulder', 'snips', 'smudgers', 'stamp', 'wind', 'cage'];
const n = +(process.argv[2] ?? 10);
const kinds = (process.argv[3]?.split(',') as HurdleKind[]) ?? all;
for (const k of kinds) {
  const c: Record<string, number> = {};
  let m = 0,
    d = 0,
    done = 0;
  for (let s = 1; s <= n; s++) {
    const r = play(s, 0.85, { maxT: 55, def: { opening: Array(6).fill(k) } });
    const ok = r.passed.filter((q) => q === k).length;
    done += Math.min(6, ok);
    c[r.cause] = (c[r.cause] ?? 0) + 1;
    m += r.m;
    d += r.draws;
  }
  console.log(`${k.padEnd(9)} passed ${(done / n).toFixed(1)} of 6   ${(m / n).toFixed(0).padStart(4)} m   draws ${(d / n).toFixed(1)}   ${JSON.stringify(c)}`);
}
