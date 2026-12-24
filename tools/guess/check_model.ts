// Runs src/guess/model.ts over the held-out drawings train.py saved, and compares its answers
// with PyTorch's (float, and the same int8 weights).   npx tsx tools/guess/check_model.ts <check.json>
import { readFileSync } from 'node:fs';
import { createGuesser } from '../../src/guess/model';
import { LABELS } from '../../src/guess/labels';

type Case = { label: number; strokes: [number, number][][]; float: number; p: number[]; top: number[] };

const cases = JSON.parse(readFileSync(process.argv[2], 'utf8')) as Case[];
const file = readFileSync(new URL('../../src/guess/model.bin', import.meta.url));
const guess = createGuesser(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);

let ts1 = 0,
  ts3 = 0,
  fl1 = 0,
  agreeFloat = 0,
  agreeInt8 = 0,
  maxGap = 0;
const times: number[] = [];
for (const c of cases) {
  const strokes = c.strokes.map((s) => s.map(([x, y]) => ({ x, y })));
  const t = performance.now();
  const out = guess(strokes, 3);
  times.push(performance.now() - t);
  const got = out.map((g) => LABELS.indexOf(g.label));
  ts1 += +(got[0] === c.label);
  ts3 += +got.includes(c.label);
  fl1 += +(c.float === c.label);
  agreeFloat += +(got[0] === c.float);
  agreeInt8 += +(got[0] === c.top[0]);
  maxGap = Math.max(maxGap, Math.abs(out[0].p - c.p[0]));
}
times.sort((a, b) => a - b);
const pct = (n: number) => ((100 * n) / cases.length).toFixed(2) + '%';
console.log(`drawings ${cases.length}`);
console.log(`TypeScript int8: top-1 ${pct(ts1)}, top-3 ${pct(ts3)}   PyTorch float top-1 ${pct(fl1)}`);
console.log(`top-1 agreement: with float ${pct(agreeFloat)}, with PyTorch int8 ${pct(agreeInt8)}; largest probability gap ${maxGap.toExponential(1)}`);
console.log(`per guess: median ${times[times.length >> 1].toFixed(2)} ms, 99th percentile ${times[Math.floor(times.length * 0.99)].toFixed(2)} ms`);
