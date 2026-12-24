// npm run verify: headless checks; prints one table.
// Phase 1: classifier fixtures, determinism (Node ×3 + browser), no-noise tearing,
// monkey, distinct bodies, step time. Level rows join from Phase 3.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { World } from '../src/sim/world';
import { WORLD } from '../src/tuning';
import { PF } from '../src/sim/store';
import { CANON, line } from '../src/sim/canon';
import { randomCreature, rngFor } from '../src/sim/monkey';
import { generateFixtures } from '../tests/fixtures/synth';
import { scoreFixtures } from './fixtures';
import { spawn, run, walkSpeed, reachHeight, jumpHeight } from './measure';
import { detScenario } from './detscenario';

const quick = process.argv.includes('--quick');
// The checks split into independent parts so several processes can share the work. With no
// --part this process runs them all side by side and prints one table.
const partArg = process.argv.find((a) => a.startsWith('--part='))?.slice(7);
const only0 = process.argv.some((a) => a.startsWith('--only='));
if (!partArg && !only0) {
  const { runParts } = await import('./verifyparts');
  await runParts();
}
const want = (name: string) => !partArg || partArg === name;
const skipBrowser = process.argv.includes('--no-browser');
type Row = { check: string; result: string; pass: boolean };
const rows: Row[] = [];
const add = (check: string, result: string, pass: boolean) => {
  rows.push({ check, result, pass });
  process.stdout.write(`  ${pass ? '✓' : '✗'} ${check}: ${result}\n`);
};

// ---- static: no Math.random / clock in src/sim
if (want('base')) {
  const bad: string[] = [];
  for (const f of readdirSync('src/sim')) {
    const s = readFileSync(`src/sim/${f}`, 'utf8');
    if (/Math\.random|Date\.now|performance\.now|new Date\(/.test(s)) bad.push(f);
  }
  add('sim purity (no Math.random/clock)', bad.length ? bad.join(', ') : 'clean', !bad.length);
}

// ---- classifier
if (want('base')) {
  const s = scoreFixtures(generateFixtures(1234, 30));
  add('classifier: synthetic fixtures', `${(s.rate * 100).toFixed(1)}% (${s.ok}/${s.n})`, s.rate >= 0.95);
  const dir = 'tests/fixtures/human';
  if (existsSync(dir)) {
    const fx = readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .flatMap((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')).strokes);
    if (fx.length) {
      const h = scoreFixtures(fx);
      add('classifier: human fixtures', `${(h.rate * 100).toFixed(1)}% (${h.ok}/${h.n})`, h.rate >= 0.95);
      if (h.rate < 0.95) console.log(h.table);
    }
    // multi-stroke drawings from the capture page should each be ONE creature
    const joins: { name: string; strokes: { x: number; y: number }[][] }[] = readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .flatMap((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')).joins ?? []);
    if (joins.length) {
      const split = joins.filter((j) => spawn(new World({ seed: 1 }), j.strokes).length !== 1);
      add('human sloppy joins → one creature', `${joins.length - split.length}/${joins.length}`, split.length === 0);
    }
  }
}

// ---- real strangers' strokes: Quick, Draw! regression corpus (CC BY 4.0)
if (want('base')) {
  const { scoreQuickDraw, FLOOR } = await import('./quickdraw');
  const per = scoreQuickDraw();
  if (per) {
    const low = Object.entries(per).filter(([c, e]) => e.ok / e.n < FLOOR[c]);
    const txt = Object.entries(per)
      .map(([c, e]) => `${c} ${Math.round((100 * e.ok) / e.n)}%`)
      .join(', ');
    add('classifier: Quick, Draw! strokes (1000)', txt, !low.length);
  }
}

// ---- determinism (Node ×3)
const nodeHash = want('base') || want('browser') ? detScenario() : 0;
if (want('base')) {
  const h2 = detScenario(),
    h3 = detScenario();
  add('determinism: Node ×3', `${nodeHash.toString(16)} ${h2 === nodeHash && h3 === nodeHash ? 'same' : 'DIFFERENT'}`, h2 === nodeHash && h3 === nodeHash);
}

// ---- no-noise tearing: 100 random creatures acting for 10 s
if (want('motion')) {
  let tears = 0,
    bad = 0;
  const N = quick ? 30 : 100;
  for (let k = 0; k < N; k++) {
    const r = rngFor(1000 + k);
    const w = new World({ seed: k });
    const strokes = randomCreature(r, 200 + r() * 320, 500 + r() * 500);
    spawn(w, strokes);
    for (let s = 0; s < 5; s++) {
      w.toyTarget = { x: 40 + r() * 640, y: 200 + r() * 980 };
      run(w, 2);
    }
    if (w.totalTears) bad++;
    tears += w.totalTears;
  }
  add(`no-noise tearing (${N} creatures × 10 s)`, `${tears} tears in ${bad} creatures`, tears === 0);
}

// ---- monkey: 300 random scribble sets
if (want('motion')) {
  const N = quick ? 60 : 300;
  let nan = 0,
    crash = 0,
    vmax = 0,
    left = 0;
  for (let k = 0; k < N; k++) {
    const r = rngFor(5000 + k);
    try {
      const w = new World({ seed: k });
      const sets = 1 + Math.floor(r() * 3);
      for (let s = 0; s < sets; s++) spawn(w, randomCreature(r, 60 + r() * 600, 100 + r() * 1000));
      for (let s = 0; s < 4; s++) {
        w.toyTarget = { x: r() * 720, y: r() * 1280 };
        run(w, 1, () => {
          const P = w.P;
          const h = WORLD.dt / WORLD.substeps;
          for (let i = 0; i < P.n; i++) {
            if (!(P.flags[i] & PF.ALIVE)) continue;
            const v = Math.hypot(P.x[i] - P.px[i], P.y[i] - P.py[i]) / h;
            if (!isFinite(v)) nan++;
            else if (v > vmax) vmax = v;
          }
        });
      }
      if (w.nanSeen) nan++;
      left += w.events.filter((e) => e.type === 'fell').length;
    } catch (e) {
      crash++;
      if (crash < 3) console.log(e);
    }
  }
  add(`monkey (${N} scribble sets)`, `crash ${crash}, NaN ${nan}, vmax ${vmax.toFixed(0)} px/s, fell off ${left}`, !crash && !nan && vmax <= WORLD.maxSpeed + 1);
}

// ---- anatomy read of the canonical bodies (catches snapping/weld regressions)
if (want('base')) {
  const want: Record<string, string> = {
    stick400: '1:biped:walk:f2h2',
    stick700: '1:biped:walk:f2h2',
    stick1100: '1:biped:walk:f2h2',
    spider: '1:many-legged:scurry:f6h0',
    worm: '1:worm:inch:f0h1',
    box: '1:tiny:roll:f0h0',
    giant: '1:giant:walk:f2h2',
    hopper: '1:springy:hop:f2h0',
    reacher: '1:biped:walk:f2h2',
    bruiser: '1:heavy:walk:f2h2',
    floater: '1:floaty:walk:f2h0',
    roof: '1:headless:walk:f2h0',
  };
  const bad: string[] = [];
  for (const [n, exp] of Object.entries(want)) {
    const crs = spawn(new World({ seed: 1 }), CANON[n](360));
    const c = crs[0];
    const got = c ? `${crs.length}:${c.kind}:${c.gait}:f${c.limbs.filter((l) => l.foot).length}h${c.limbs.filter((l) => !l.foot).length}` : 'none';
    if (got !== exp) bad.push(`${n} ${got} (want ${exp})`);
  }
  add('anatomy: canonical bodies (kind, gait, feet, hands)', bad.length ? bad.join('; ') : `${Object.keys(want).length}/${Object.keys(want).length}`, !bad.length);
}

// ---- grafting: a line drawn onto a living box grows it an arm (one creature, announced)
if (want('base')) {
  const w = new World({ seed: 1 });
  const [c] = spawn(w, CANON.box(300));
  run(w, 1.5);
  const ce = w.centroid(c);
  let right = -Infinity;
  for (const i of c.ids) right = Math.max(right, w.P.x[i]);
  const extra = spawn(w, [line(right - 2, ce.y, right + 90, ce.y - 40)]);
  const msg = w.events.find((e) => e.type === 'graft')?.text ?? 'none';
  const ok = extra.length === 0 && w.liveCreatures().length === 1 && c.limbs.some((l) => !l.foot);
  add('grafting: line onto a living box', `${w.liveCreatures().length} creature, "${msg}"`, ok);
}

// ---- distinct bodies
if (want('base')) {
  const names = ['stick700', 'spider', 'worm', 'box', 'giant', 'hopper'];
  const m = names.map((n) => ({ n, walk: walkSpeed(n), reach: reachHeight(n), jump: jumpHeight(n) }));
  for (const x of m) console.log(`      ${x.n.padEnd(9)} walk ${x.walk.toFixed(0).padStart(4)} px/s  reach ${x.reach.toFixed(0).padStart(4)} px  jump ${x.jump.toFixed(0).padStart(4)} px`);
  const differ = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-6) >= 0.2;
  const same: string[] = [];
  for (let i = 0; i < m.length; i++)
    for (let j = i + 1; j < m.length; j++) {
      const A = m[i],
        B = m[j];
      if (!(differ(A.walk, B.walk) || differ(A.reach, B.reach) || differ(A.jump, B.jump))) same.push(`${A.n}~${B.n}`);
    }
  add('distinct bodies (each pair ≥20% on a metric)', same.length ? same.join(', ') : '15/15 pairs distinct', !same.length);
}

// ---- the Long Walk: a robot walks it with strangers' doodles (tools/walkbot.ts)
if (want('walk') && !process.argv.some((a) => a.startsWith('--only='))) {
  const { play } = await import('./walkbot');
  const N = quick ? 12 : 40;
  const out: { m: number; ms: number; cause: string }[] = [];
  let crash = 0;
  for (let k = 1; k <= N; k++) {
    try {
      out.push(play(k, 0.7, { maxT: 200 }));
    } catch (e) {
      if (!crash++) console.log(e);
    }
  }
  const ms = out.map((o) => o.m).sort((x, y) => x - y);
  const causes = new Set(out.map((o) => o.cause));
  add(`the walk (${N} robot walks)`, `crash ${crash}, median ${ms[ms.length >> 1]} m, shortest ${ms[0]} m, ${causes.size} ways to go`, !crash && ms[ms.length >> 1] >= 180 && ms[ms.length >> 1] <= 450 && ms[0] >= 40 && causes.size >= 4);
  const slow = Math.max(...out.map((o) => o.ms));
  add('the walk: step time (Node)', `mean ${(out.reduce((x, o) => x + o.ms, 0) / out.length).toFixed(2)} ms, worst walk ${slow.toFixed(2)} ms`, slow < 3);
  const twice = [3, 17].map((k) => [play(k, 0.7, { maxT: 60 }), play(k, 0.7, { maxT: 60 })].map((o) => o.log.join('|')));
  add('the walk: same seed, same walk', twice.every(([x, y]) => x === y) ? '2/2 the same' : 'DIFFERENT', twice.every(([x, y]) => x === y));
}

// ---- dares (tools/duelbot.ts): always over, never decided by who drew first
if (want('duel') && !process.argv.some((a) => a.startsWith('--only='))) {
  const { fight } = await import('./duelbot');
  const N = quick ? 40 : 160;
  const out = Array.from({ length: N }, (_, k) => fight(k + 1));
  const done = out.filter((o) => o.winner !== null);
  const first = done.filter((o) => o.winner === 0).length / done.length;
  const t = done.map((o) => o.t).sort((x, y) => x - y);
  add(`dares (${N} fights)`, `${N - done.length} unfinished, first wins ${Math.round(first * 100)}%, median ${t[t.length >> 1].toFixed(1)} s, longest ${t[t.length - 1].toFixed(1)} s`, done.length === N && first > 0.38 && first < 0.62 && t[t.length - 1] < 25);
  add('dares: same seed, same fight', [1, 2, 3].every((k) => fight(k).hash === out[k - 1].hash) ? '3/3 the same' : 'DIFFERENT', [1, 2, 3].every((k) => fight(k).hash === out[k - 1].hash));
}

// ---- reading strangers' doodles: one creature each, with colour in it
if (want('duel') && !process.argv.some((a) => a.startsWith('--only='))) {
  const { cats, doodle } = await import('./walkbot');
  let n = 0,
    one = 0,
    bare = 0;
  for (const c of cats)
    for (let k = 0; k < 12; k++) {
      const s = doodle(c, k, 0.7).map((l) => l.map((p, i) => ({ x: p.x + 400, y: p.y + 600, t: i * 0.02 })));
      const made = new World({ floor: false }).addStrokes(s, 0, 0, true);
      const xs = s.flat().map((p) => p.x),
        ys = s.flat().map((p) => p.y);
      n++;
      if (made.length === 1) one++;
      if (made.reduce((q, cr) => q + cr.rooms.reduce((x, r) => x + r.area, 0), 0) < 0.12 * (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))) bare++;
    }
  add(`reading ${n} real doodles`, `${Math.round((100 * one) / n)}% are one creature, ${Math.round((100 * bare) / n)}% have no colour`, one / n >= 0.9 && bare / n <= 0.09);
}

// ---- levels (levels.md §3): refs win, robust under jitter, lazy baselines fail, pacing
if (!partArg || partArg.startsWith('levels')) {
  const { ALL_LEVELS } = await import('../src/levels');
  const { CHAPTER4 } = await import('../src/levels/ch4');
  const { CHAPTER5 } = await import('../src/levels/ch5');
  const { validate, baseText } = await import('./levels');
  // --only=4- validates just those level ids (chapters not yet in the index included)
  const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
  const pool = [...ALL_LEVELS, ...[...CHAPTER4, ...CHAPTER5].filter((l) => !ALL_LEVELS.some((a) => a.id === l.id))];
  // levels0 … levels2: every third level each
  const third = partArg ? +partArg.slice(6) : -1;
  for (const def of only ? pool.filter((l) => l.id.startsWith(only)) : ALL_LEVELS.filter((_, k) => third < 0 || k % 3 === third)) {
    const r = validate(def, quick ? 5 : 20);
    const b = baseText(r);
    add(`level ${def.id} ${def.title}`, `refs ${r.refs}, robust ${Math.round(r.robust * 100)}%, baselines ${b}${r.notes.length ? ' — ' + r.notes.join('; ') : ''}`, r.pass);
  }
}

// ---- performance: 900 particles
if (want('browser')) {
  const w = new World({ seed: 3 });
  const xs = [100, 250, 400, 550, 640, 180, 470];
  let i = 0;
  while (w.P.alive < 880 && i < 20) {
    spawn(w, CANON[['stick1100', 'spider', 'giant', 'bruiser', 'reacher'][i % 5]](xs[i % xs.length]));
    i++;
  }
  w.toyTarget = { x: 600, y: 600 };
  run(w, 0.5);
  const n = 600;
  const t0 = performance.now();
  run(w, n * WORLD.dt);
  const ms = (performance.now() - t0) / n;
  add(`step time @ ${w.P.alive} particles (Node)`, `${ms.toFixed(2)} ms`, ms < 4);
}

// ---- determinism: browser vs Node
if (!skipBrowser && want('browser')) {
  const { browserHash } = await import('./browserhash');
  const bh = await browserHash();
  add('determinism: browser vs Node', `${bh.toString(16)} vs ${nodeHash.toString(16)}`, bh === nodeHash);
}

if (!skipBrowser && want('browser')) {
  const { browserPerf } = await import('./perfbrowser');
  const p = await browserPerf(4);
  add('the walk in a browser, 4× CPU throttle', `${p.fps.toFixed(1)} fps, p95 ${p.p95.toFixed(1)} ms (${p.metres} m walked)`, p.fps >= 57 && p.p95 <= 17.5 && p.metres > 8);
}

if (partArg) console.log('@@' + JSON.stringify(rows));
if (partArg) process.exit(0);
console.log('\n| check | result | pass |\n|---|---|---|');
for (const r of rows) console.log(`| ${r.check} | ${r.result} | ${r.pass ? 'PASS' : 'FAIL'} |`);
const ok = rows.every((r) => r.pass);
console.log(ok ? '\nALL GREEN' : '\nRED');
process.exit(ok ? 0 : 1);
