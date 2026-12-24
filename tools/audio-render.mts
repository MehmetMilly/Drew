// Renders the real sound engine offline in headless Chromium, faster than real time, and measures
// it: loudness (LUFS), peaks, silence, tuning and timing. Nothing here is a mock: the same
// modules the game loads run on an OfflineAudioContext, stepped 60 times a second.
//   npx tsx tools/audio-render.mts <out dir> [job ...]
// jobs: place0..6 home duel over drawing | band<song>:<part,part,...>[:soloist's id, or end] | walk<seed> | fx
import { createServer } from 'vite';
import { chromium, type Browser } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { bands, db, lufs, midi, peak, rms, tone, pitch, wav } from './audio-lib.mjs';

const OUT = process.argv[2] ?? 'review/audio';
mkdirSync(OUT, { recursive: true });
const PORT = 5207 + Math.floor(process.pid % 40);
const TAPS = ['music', 'pencil', 'creatures', 'world', 'ui', 'ambience'] as const;
const PARTS = ['tuba', 'boing', 'hoot', 'drums', 'kazoo', 'pluck', 'whistle', 'bells', 'choir'];
let jobs = process.argv.slice(3);
if (!jobs.length) jobs = ['place0', 'place1', 'place2', 'place3', 'place4', 'place5', 'place6', 'home', 'duel', 'fx', 'walk3', 'walk8', ...PARTS.map((p) => `band0:${p}`), `band0:${PARTS.join()},tuba`, 'band1:pluck,whistle', 'band2:tuba,hoot,drums'];

const server = await createServer({ server: { port: PORT, strictPort: true, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();

interface Out {
  ch: Float32Array[];
  sr: number;
  notes: { t: number; id: number; s: number; m: number }[];
  marks: { t: number; name: string }[];
  played: [string, number, number, number, number, number][];
  /** render time over play time, main thread included */
  load: number;
}

async function render(b: Browser, job: string): Promise<Out> {
  const page = await b.newPage();
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.route('**/__blank', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>x</title>' }));
  await page.goto(`http://127.0.0.1:${PORT}/__blank`);
  const doodles = job.startsWith('walk') || job === 'fx' ? readFileSync('tests/fixtures/doodles.json', 'utf8') : '{}';
  await page.evaluate('globalThis.__name = (f) => f'); // tsx leaves this helper in the function
  const r = await page.evaluate(
    async ([job, doodles, TAPS]) => {
      const at = (u: string) => import(/* @vite-ignore */ u);
      const [mixer, kit, sound, bandsound, world, walk, tuning, guy] = await Promise.all(['/src/audio/mixer.ts', '/src/audio/kit.ts', '/src/walk/sound.ts', '/src/walk/bandsound.ts', '/src/sim/world.ts', '/src/sim/walk.ts', '/src/tuning.ts', '/src/sim/littleguy.ts'].map(at));
      const SR = 44100;
      const notes: any[] = [],
        marks: any[] = [];
      const secs = job.startsWith('band') ? (job[4] === '1' ? 48 : 64) : job.startsWith('walk') ? 60 : job === 'fx' ? 100 : 52;
      const c = new OfflineAudioContext(2 + TAPS.length, SR * secs, SR);
      mixer.initOffline(c);
      const B = mixer.buses();
      const merge = c.createChannelMerger(2 + TAPS.length);
      const tap: Record<string, AudioNode> = { music: B.musicDuck, pencil: B.pencil, creatures: B.creatures, world: B.worldSlow, ui: B.ui, ambience: B.ambDuck };
      TAPS.forEach((k, i) => {
        const mono = c.createGain();
        mono.channelCount = 1;
        mono.channelCountMode = 'explicit';
        tap[k].connect(mono).connect(merge, 0, 2 + i);
      });
      merge.connect(c.destination);
      const wanted = await kit.want('fx0', 'fx1', 'fx2', 'wild', 'pizz', 'uke', 'bass', 'glock', 'whistle', 'hoot', 'clar', 'harmo', 'tuba', 'marim', 'vibes', 'kalim', 'bsn', 'drums', 'rub', 'roll', 'sea', 'crickets', 'lava', 'gust');
      if (wanted.includes(false)) throw new Error('a sprite did not load');
      const pen = await at('/src/audio/pencil.ts');
      pen.unlockAudio();
      mixer.setVolumes(sound.TRIMS);
      const played: any[] = [];
      kit.spy.on = (...a: any[]) => void played.push(a);
      const S = sound.sound;
      let tick: (t: number, n: number) => void;
      const info = (o: object) => ({ scene: 'walk', place: 0, drawing: false, paused: false, danger: 0, riding: true, ...o });

      if (job.startsWith('band')) {
        const [head, parts, mute] = job.split(':');
        const band = new bandsound.BandSound(
          parts.split(',').map((p: string, i: number) => ({ id: i, part: p, pitch: (i * 0.37 + 0.5) % 1 })),
          (id: number, s: number, m: number) => notes.push({ t: c.currentTime, id, s, m }),
          +head.slice(4),
        );
        if (mute === 'end') band.last = 4; // four bars, and then how a song ends
        else if (mute) setTimeout(() => band.solo(+mute), 4000);
        S.scene(null, 'band');
        tick = (t, n) => {
          if (n === 1) band.start();
          band.frame();
          if (t > secs - 1.2) band.stop();
        };
      } else if (job === 'fx') {
        const { World } = world;
        const D = JSON.parse(doodles);
        const w = new World({ floor: false, wide: 3200, seed: 4 });
        walk.startWalk(w, { seed: 4 });
        const mk = (cat: string, k: number, x: number) => w.addStrokes(D[cat][k].map((s: number[]) => Array.from({ length: s.length / 2 }, (_, i) => ({ x: s[i * 2] * k + x, y: s[i * 2 + 1] * k + 300, t: i * 0.02 }))), 0, 2)[0];
        void mk;
        const cat = w.addStrokes(D.cat[1].map((s: number[]) => Array.from({ length: s.length / 2 }, (_, i) => ({ x: s[i * 2] * 0.7 + 60, y: s[i * 2 + 1] * 0.7 + tuning.WALK.startY - 20, t: i * 0.02 }))), 0, 2)[0];
        const x = guy.guyCentre(w, w.guy).x + 30;
        const list: [string, () => void][] = [
          ...['tap', 'back', 'page', 'stick', 'nope', 'pluck', 'coin', 'coin', 'metres', 'unlock'].map((k) => ['ui ' + k, () => S.ui(k)] as [string, () => void]),
          ['birth', () => (S.dry(), S.event({ t: 0, type: 'born', cr: cat.id }, w))],
          ...['happy', 'happy', 'happy', 'ow', 'ow', 'ow', 'effort', 'effort', 'effort', 'wah', 'wah', 'boast', 'boast', 'boast', 'sleepy', 'sleepy'].map((m) => ['voice ' + m, () => S.voice(cat, m)] as [string, () => void]),
          ...(['graft', 'piece', 'tear', 'leap', 'board', 'bail', 'bridge', 'letgo', 'stuck', 'plane', 'rumble', 'snipsCome', 'snip', 'jam', 'boom', 'smash', 'shatter', 'throw', 'stamp', 'rub', 'rescue', 'pickup:ink', 'pickup:crayon', 'eraserWakes', 'squish', 'left', 'fell', 'guyDied:fell', 'guyDied:drowned', 'secondWind', 'big:cat', 'swat', 'big:sneeze', 'choo', 'big:stampede', 'big:moon', 'quick', 'arm:sword', 'thud', 'bit:mole', 'bit:bell', 'bit:flower', 'bit:bird', 'bit:mushroom'] as string[]).map((k) => {
            const [type, text] = k.split(':');
            return ['event ' + k, () => S.event({ t: w.t, type, cr: cat.id, x, y: 0, v: type === 'leap' ? 200 : 3, text: text ?? 'over:1:20' }, w)] as [string, () => void];
          }),
          ['over', () => S.over(false)],
          ['over best', () => S.over(true)],
        ];
        S.scene(w, 'walk');
        let k = 0,
          nextAt = 0.3;
        mixer.setVolumes({ music: 0 });
        tick = (t) => {
          S.frame(null, 1, info({ scene: 'band' }));
          if (t >= nextAt && k < list.length) {
            marks.push({ t: c.currentTime, name: list[k][0] });
            list[k][1]();
            nextAt = t + (list[k][0].startsWith('over') ? 4 : list[k][0] === 'birth' || list[k][0] === 'ui unlock' ? 2.2 : 1.15);
            k++;
          }
        };
      } else if (job.startsWith('walk')) {
        // a whole walk with a robot at the pen: tools/walkbot.ts plays it one step per tick
        const D = JSON.parse(doodles);
        const cats = Object.keys(D);
        const { World } = world;
        const seed = +job.slice(4);
        const w = new World({ floor: false, wide: 3200, seed });
        const strokes = (cat: string, k: number, s: number, x: number, y: number) => D[cat][k % D[cat].length].map((q: number[]) => Array.from({ length: q.length / 2 }, (_, i) => ({ x: q[i * 2] * s + x, y: q[i * 2 + 1] * s + y, t: i * 0.02 })));
        walk.startWalk(w, { seed, friends: ['cat', 'duck'].map((n: string, i: number) => ({ name: n, strokes: D[n][i].map((q: number[]) => Array.from({ length: q.length / 2 }, (_, z) => ({ x: q[z * 2] * 0.5, y: q[z * 2 + 1] * 0.5 }))), color: 3 })) });
        const R = w.walk;
        let seen = 0,
          drawT = 1.2,
          drawing = 1,
          pending: any = strokes(cats[seed % cats.length], seed, 0.8, 40, tuning.WALK.startY - 14),
          scale = 1,
          acc = 0,
          over = false;
        S.scene(w, 'walk');
        tick = (t) => {
          const dt = 1 / 60;
          if (drawing) {
            S.pen(300 + 500 * Math.abs(Math.sin(t * 7)));
            drawT -= dt;
            if (drawT <= 0) {
              drawing = 0;
              S.pen(0);
              w.addStrokes(pending, 0, 2);
              S.dry();
              marks.push({ t: c.currentTime, name: 'dry' });
            }
          } else if (!R || R.overAt < 0) {
            const g = guy.guyCentre(w, w.guy);
            const st = R.stuck;
            const alone = w.guy.ride < 0 && !w.creatures.some((q: any) => q.alive && !q.bridge && Math.abs(w.centroid(q).x - g.x) < 420);
            if ((st || alone) && Math.random() < 0.02) {
              drawing = 1;
              drawT = 0.9;
              pending = st
                ? [Array.from({ length: 16 }, (_, i) => ({ x: st.x0 - 50 + ((st.x1 - st.x0 + 100) * i) / 15, y: (st.kind === 'cliff' ? st.y0 + ((st.y1 - st.y0) * i) / 15 : Math.min(st.y0, st.y1)) - 14, t: i * 0.02 }))]
                : strokes(cats[Math.floor(Math.random() * cats.length)], 3, 0.5, g.x + 40, w.land.floor(g.x + 50) - 14);
            }
          }
          scale += ((drawing ? 0.06 : 1) - scale) * 0.3;
          acc += dt * scale;
          while (acc >= dt) w.step(), (acc -= dt);
          for (; seen < w.events.length; seen++) S.event(w.events[seen], w), marks.push({ t: c.currentTime, name: w.events[seen].type });
          if (R.overAt >= 0 && !over) (over = true), S.over(false), marks.push({ t: c.currentTime, name: 'OVER' });
          const lag = R.far - R.eraser.x;
          S.frame(w, scale, info({ scene: over ? 'over' : 'walk', place: Math.floor(Math.max(0, R.far) / 4000) + seed, drawing: !!drawing, danger: R.eraser.awakeAt < 0 ? 0 : Math.max(0, Math.min(1, 1 - (lag - 60) / 600)), riding: w.guy.ride >= 0 }));
        };
      } else {
        const fake = { creatures: [], bodies: [], guy: null, walk: null, t: 0, centroid: () => ({ x: 0, y: 0 }) };
        const place = job.startsWith('place') ? +job[5] : 0;
        const scene = job === 'home' ? 'home' : job === 'duel' ? 'duel' : 'walk';
        S.scene(fake, scene);
        let begun = false;
        tick = (t) => {
          if (t > 2 && !begun && scene === 'walk') {
            begun = true;
            S.event({ t: 0, type: 'born' }, fake);
          }
          if (t > 20 && t < 20.02) S.event({ t: 0, type: 'eraserWakes' }, fake);
          S.frame(fake, 1, info({ scene, place, danger: t > 38 ? Math.min(1, (t - 38) / 6) : 0 }));
        };
      }

      const step = 1 / 60;
      const total = Math.floor(secs / step) - 1;
      for (let n = 1; n < total; n++) {
        const t = n * step;
        void c.suspend(t).then(() => {
          try {
            tick(t, n);
          } finally {
            void c.resume();
          }
        });
      }
      const began = performance.now();
      const buf = await c.startRendering();
      const took = (performance.now() - began) / 1000;
      const ch: string[] = [];
      for (let i = 0; i < buf.numberOfChannels; i++) {
        const u = new Uint8Array(buf.getChannelData(i).buffer);
        let s = '';
        for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode(...u.subarray(k, k + 32768));
        ch.push(btoa(s));
      }
      return { ch, sr: SR, notes, marks, played, load: took / secs };
    },
    [job, doodles, [...TAPS]] as const,
  );
  await page.close();
  if (errs.length) console.log(job, 'ERRORS', [...new Set(errs)].slice(0, 5));
  return { ...r, ch: r.ch.map((s) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }) };
}

function report(job: string, o: Out): string {
  const L = o.ch[0],
    R = o.ch[1],
    n = L.length;
  const lines: string[] = [];
  const M = lufs([L, R]);
  let clip = 0;
  for (let i = 0; i < n; i++) if (Math.abs(L[i]) > 0.999 || Math.abs(R[i]) > 0.999) clip++;
  const mono = L.map((v, i) => (v + R[i]) / 2);
  const bd = bands(mono);
  const hole = M.curve.filter((v) => v < -55).length / 10;
  lines.push(`${job.padEnd(14)} ${M.I.toFixed(1)} LUFS, peak ${db(Math.max(peak(L), peak(R))).toFixed(1)}, clipped ${clip}, near-silent ${hole.toFixed(1)} s, bands(<100..>12k) ${bd.map((v) => v.toFixed(0)).join(' ')}`);
  // what a phone speaker is left with
  const hp = (x: Float32Array) => { const y = new Float32Array(x.length); let a = 0, b = 0; const k = Math.exp((-2 * Math.PI * 300) / o.sr); for (let i = 0; i < x.length; i++) (a = x[i] * (1 - k) + a * k), (b = (x[i] - a) * (1 - k) + b * k), (y[i] = x[i] - a - b); return y; };
  lines.push(`   on a phone ${lufs([hp(L), hp(R)]).I.toFixed(1)} LUFS; costs ${(o.load * 100).toFixed(1)}% of a core here`);
  if (/^(place|home|duel)/.test(job)) {
    const by = new Map<string, [number, number, number, number]>();
    for (const [i, m, , , , st] of o.played) { const q = by.get(i) ?? [999, 0, 0, 0]; by.set(i, [Math.min(q[0], m), Math.max(q[1], m), Math.max(q[2], Math.abs(st)), q[3] + 1]); }
    lines.push('   ' + [...by].map(([i, q]) => `${i} ${q[0].toFixed(0)}-${q[1].toFixed(0)}${q[2] > 4.5 ? ` STRETCH ${q[2].toFixed(1)}` : ''} (${q[3]})`).join(', '));
    // semitone rubs between different players that last: wrong notes, not colour
    let rubs = 0, pairs = 0;
    const which: string[] = [];
    const P = o.played.filter((q) => q[2] < 37 && q[3] > 0.12).sort((a, b) => a[2] - b[2]);
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length && P[j][2] < P[i][2] + 0.03; j++) { pairs++; const d = Math.round(Math.abs(P[i][1] - P[j][1])); if (d % 12 === 1 || d % 12 === 11) rubs++, which.push(`${P[i][2].toFixed(1)}s ${P[i][0]}${Math.round(P[i][1])}/${P[j][0]}${Math.round(P[j][1])}`); }
    lines.push(`   ${rubs} semitone rubs in ${pairs} pairs sounding together [${which.slice(0, 6).join(' ')}]; most notes at once ${Math.max(...o.played.map((q) => o.played.filter((z) => z[2] <= q[2] && z[2] + z[3] > q[2]).length).slice(0, 4000))}`);
  }
  if (job.startsWith('walk')) {
    lines.push('   ' + TAPS.map((k, i) => { const c = lufs([o.ch[2 + i], o.ch[2 + i]]); const s = [...c.curve].sort((a, b) => a - b); return `${k} ${c.I.toFixed(1)} (p95 ${s[Math.floor(s.length * 0.95)].toFixed(1)})`; }).join(', '));
    lines.push('   ' + Object.entries(o.marks.reduce((a: Record<string, number>, m) => ((a[m.name] = (a[m.name] ?? 0) + 1), a), {})).map(([k, v]) => k + '×' + v).join(' '));
  }
  if (job === 'fx')
    o.marks.forEach((m, i) => {
      const a = Math.floor(m.t * o.sr),
        b = Math.min(n, Math.floor((o.marks[i + 1]?.t ?? m.t + 4) * o.sr));
      const seg = [L.slice(a, b), R.slice(a, b)];
      const c = lufs(seg).curve;
      lines.push(`   ${m.name.padEnd(22)} max ${Math.max(...c, -99).toFixed(1)} LUFS, peak ${db(Math.max(peak(seg[0]), peak(seg[1]))).toFixed(1)}, bright ${bands(mono.slice(a, b), [0, 250, 1000, 4000, 22050]).map((v) => v.toFixed(0)).join('/')}`);
    });
  if (job.startsWith('band')) {
    // tuning and timing of a lone player: what the bodies are told against what is in the air
    const solo = !job.split(':')[1].includes(',');
    if (solo && !job.includes('drums')) {
      const err: number[] = [];
      for (const q of o.notes.filter((q) => q.s > 0.8).slice(0, 90)) {
        const a = Math.floor((q.t + 0.09) * o.sr);
        const f0 = 440 * 2 ** ((q.m - 69) / 12);
        const f = f0 > 180 ? tone(mono, a, f0, o.sr, 0.12) : pitch(mono, a, o.sr, f0 / 1.08, f0 * 1.08, 0.08);
        if (f) err.push((midi(f) - q.m) * 100);
      }
      err.sort((a, b) => a - b);
      lines.push(`   ${o.notes.length} notes; tuning error median ${err[err.length >> 1]?.toFixed(0)} cents, 10..90% ${err[Math.floor(err.length * 0.1)]?.toFixed(0)}..${err[Math.floor(err.length * 0.9)]?.toFixed(0)}`);
    }
    if (!solo) {
      const by = new Map<number, typeof o.notes>();
      for (const q of o.notes) by.set(Math.round(q.t * 30), [...(by.get(Math.round(q.t * 30)) ?? []), q]);
      let rub = 0, same = 0, n2 = 0;
      const ids = job.split(':')[1].split(',');
      for (const g of by.values()) for (let i = 0; i < g.length; i++) for (let k = i + 1; k < g.length; k++) {
        if (g[i].id === g[k].id || ids[g[i].id] === 'drums' || ids[g[k].id] === 'drums') continue;
        n2++;
        const d = Math.abs(g[i].m - g[k].m);
        if (d % 12 === 1 || d % 12 === 11) rub++;
        if (d === 0 && ids[g[i].id] === ids[g[k].id]) same++;
      }
      lines.push(`   ${rub} semitone rubs, ${same} same-part unisons in ${n2} pairs`);
    }
    const lag: number[] = [];
    for (const q of o.notes.filter((q) => q.s > 0.7).slice(0, 60)) {
      const a = Math.floor((q.t - 0.03) * o.sr);
      const base = rms(mono, a, a + 900) + 1e-4;
      let best = 0, bv = 0;
      for (let k = 0; k < 40; k++) { const e = rms(mono, a + k * 110, a + k * 110 + 220); if (e / base > bv && e > base * 2) (bv = e / base), (best = k * 110); }
      if (best) lag.push((best / o.sr - 0.03) * 1000);
    }
    lag.sort((a, b) => a - b);
    lines.push(`   ${o.notes.length} notes for ${new Set(o.notes.map((q) => q.id)).size} players; sound lands ${lag[lag.length >> 1]?.toFixed(0) ?? '?'} ms after the body is told (median of ${lag.length})`);
  }
  return lines.join('\n');
}

const queue = [...jobs];
await Promise.all(
  Array.from({ length: Math.min(5, queue.length) }, async () => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      try {
        const o = await render(browser, j);
        const f = j.replace(/[^\w]+/g, '_').slice(0, 60);
        wav(`${OUT}/${f}.wav`, [o.ch[0], o.ch[1]], o.sr);
        if (j.startsWith('band') || j.startsWith('walk') || j === 'fx') writeFileSync(`${OUT}/${f}.json`, JSON.stringify({ notes: o.notes, marks: o.marks }));
        console.log(report(j, o));
      } catch (e) {
        console.log(j, 'FAILED', String(e).slice(0, 400));
      }
    }
  }),
);
await browser.close();
await server.close();
