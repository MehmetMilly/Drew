// Runs the parts of `npm run verify` side by side (4 at a time), then the frame-rate check
// alone so nothing disturbs its timing, and prints one table.
import { spawn } from 'node:child_process';

type Row = { check: string; result: string; pass: boolean };
const PARTS = ['levels0', 'levels1', 'levels2', 'modes', 'motion', 'walk', 'base'];

function part(name: string): Promise<Row[]> {
  return new Promise((done) => {
    const p = spawn('npx', ['tsx', 'tools/verify.ts', `--part=${name}`, ...process.argv.slice(2)], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.on('close', (code) => {
      const at = out.lastIndexOf('@@');
      if (at < 0) return done([{ check: `part ${name}`, result: `stopped early (exit ${code}): ${out.slice(-300)}`, pass: false }]);
      process.stdout.write(out.slice(0, at));
      done(JSON.parse(out.slice(at + 2)));
    });
  });
}

export async function runParts(): Promise<never> {
  const results = new Map<string, Row[]>();
  const queue = PARTS.slice();
  await Promise.all(
    [0, 1, 2, 3].map(async () => {
      for (let n = queue.shift(); n; n = queue.shift()) results.set(n, await part(n));
    }),
  );
  results.set('browser', await part('browser'));
  const rows = ['base', 'motion', 'modes', 'walk', 'levels0', 'levels1', 'levels2', 'browser'].flatMap((n) => results.get(n) ?? []);
  console.log('\n| check | result | pass |\n|---|---|---|');
  for (const r of rows) console.log(`| ${r.check} | ${r.result} | ${r.pass ? 'PASS' : 'FAIL'} |`);
  const ok = rows.every((r) => r.pass);
  console.log(ok ? '\nALL GREEN' : '\nRED');
  process.exit(ok ? 0 : 1);
}
