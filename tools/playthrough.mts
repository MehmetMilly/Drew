// An ordinary person's first minutes, filmed: a fresh phone, a finger drawing strangers' doodles at
// human speed, wobbly lines when he is stuck, presses on the yellow button. For looking at with your own eyes.
//   npx tsx tools/playthrough.mts <new out dir> [seconds] [seed] [webkit|chromium] [friends]
import { createServer } from 'vite';
import { chromium, webkit, devices } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { mulberry32 } from '../src/sim/rng';
import { cats, doodle } from './walkbot';

const [out = `review/play-${Date.now()}`, secs = '60', seedArg = '1', engine = 'webkit', friends = '0'] = process.argv.slice(2);
const seed = +seedArg;
const r = mulberry32(seed * 7919);
const dir = `${out}/${engine}-${seed}`;
mkdirSync(dir, { recursive: true });
const port = 5300 + seed;
const server = await createServer({ server: { port, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
await server.listen();
const base = `http://127.0.0.1:${port}/`;
const b = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu-rasterization'] });
const { defaultBrowserType: _, ...phone } = engine === 'webkit' ? devices['iPhone 15'] : devices['Pixel 7'];
const p = await (await b.newContext(phone)).newPage();
const log: string[] = [];
const t0 = Date.now();
const say = (s: string) => log.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${s}`);
p.on('pageerror', (e) => say('ERROR ' + e.message));
p.on('console', (m) => m.type() === 'error' && !/404|preload/.test(m.text()) && say('console: ' + m.text()));
if (+friends) {
  await p.goto(base + 'lab.html');
  await p.evaluate(`(async () => { const { strangers } = await import('/src/walk/strangers.ts'); const f = strangers().slice(3, 3 + ${friends}).map((q, k) => ({ ...q, from: undefined, id: 'f' + k, metres: 60 * k + 9, walks: 1, born: '2026-12-20', scars: [] })); localStorage.setItem('drew2', JSON.stringify({ v: 1, walks: 5, best: 190, metres: 900, friends: f })); })()`);
}
await p.goto(base);
await p.waitForFunction('window.drew');
const { width: W, height: H } = p.viewportSize()!;
const wait = (ms: number) => p.waitForTimeout(ms);

let done = false;
const shots: string[] = [];
const film = (async () => {
  while (!done) {
    const at = Date.now();
    const f = `${dir}/${String(shots.length).padStart(4, '0')}.jpg`;
    shots.push(((at - t0) / 1000).toFixed(1));
    await p.screenshot({ path: f, type: 'jpeg', quality: 80, scale: 'css' }).catch((e) => say('no picture: ' + e.message.split('\n')[0]));
    await new Promise((q) => setTimeout(q, Math.max(0, 500 - (Date.now() - at))));
  }
})();

const pen = async (s: { x: number; y: number }[], speed = 600) => {
  await p.mouse.move(s[0].x, s[0].y);
  await p.mouse.down();
  for (let i = 1; i < s.length; i++) {
    await p.mouse.move(s[i].x, s[i].y);
    await wait(Math.min(60, (Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y) / speed) * 1000));
  }
  await p.mouse.up();
};
interface Now {
  mode: string;
  card: boolean;
  live: number;
  m: number;
  stuck: null | { kind: string; x0: number; y0: number; x1: number; y1: number };
  wet: number;
  floor: number;
}
const look = () =>
  p.evaluate(`(() => {
    const g = drew.game, w = g.world, v = g.view, k = v.k / g.s.dpr, X = (x) => (x - v.x) * k, Y = (y) => (y - v.y) * k, h = g.R?.stuck;
    return { mode: drew.mode, card: !!drew.sheets.open, live: w.creatures.filter((c) => c.alive).length, m: Math.round(g.metresNow ?? 0), wet: g.wet.length,
      stuck: h ? { kind: h.kind, x0: X(h.x0), y0: Y(h.y0), x1: X(h.x1), y1: Y(h.y1) } : null, floor: Y(w.land ? w.land.floor(v.x + v.w * 0.4) : 0) };
  })()`) as Promise<Now>;
const someone = async (n: Now, cx: number) => {
  const cat = cats[Math.floor(r() * cats.length)];
  let d = doodle(cat, Math.floor(r() * 30), 1).filter((s) => s.length > 1);
  if (!d.length) return;
  const all = d.flat(),
    x0 = Math.min(...all.map((q) => q.x)),
    x1 = Math.max(...all.map((q) => q.x)),
    y0 = Math.min(...all.map((q) => q.y)),
    y1 = Math.max(...all.map((q) => q.y));
  const size = 110 + r() * 110,
    k = size / Math.max(x1 - x0, y1 - y0, 1);
  const ox = Math.max(12, Math.min(W - 12 - (x1 - x0) * k, cx - ((x1 - x0) * k) / 2)),
    oy = Math.min(H * 0.8, n.floor || H * 0.65) - (y1 - y0) * k - 12;
  d = d.map((s) => s.map((q) => ({ x: ox + (q.x - x0) * k, y: oy + (q.y - y0) * k })));
  say(`draws a ${cat} (${d.length} strokes, ${Math.round(size)}px) at ${n.m} m, ${n.stuck?.kind ?? 'free'}`);
  for (const s of d) {
    await pen(s, 700);
    await wait(120 + r() * 160);
  }
};
/** Presses the first button with these words that a finger could really reach. */
const press = async (re: RegExp) => {
  const all = (await p.evaluate(`[...document.querySelectorAll('button')].map((b) => {
    const q = b.getBoundingClientRect(), x = q.x + q.width / 2, y = q.y + q.height / 2, at = document.elementFromPoint(x, y);
    return { t: (b.textContent || b.ariaLabel || '').trim(), x, y, ok: !!at && b.contains(at) && !b.disabled };
  })`)) as { t: string; x: number; y: number; ok: boolean }[];
  const q = all.find((b) => b.ok && re.test(b.t));
  if (!q) return false;
  say(`presses "${q.t}"`);
  await p.touchscreen.tap(q.x, q.y);
  return true;
};

let last = '',
  tries = 0,
  lastM = 0;
while (Date.now() - t0 < +secs * 1000) {
  const n = await look();
  if (n.mode !== last) say(`-> ${n.mode} (${n.m} m)`), (last = n.mode);
  if (n.mode === 'over') {
    await wait(3200);
    if (!(await press(r() < 0.55 ? /^(again|walk)/i : /home/i))) await press(/again|home|walk|done/i);
    await wait(900);
  } else if (n.mode === 'home') {
    await wait(2500);
    if (r() < 0.35) await p.mouse.click(W * (0.3 + 0.4 * r()), H * 0.7), say('taps somebody at home'), await wait(2200);
    if ((await look()).card) await press(/close|×|ok|walk/i);
    else await press(/^walk/i);
    await wait(900);
  } else if (n.mode === 'walk') {
    if (n.wet) await wait(200);
    else if (!n.live) {
      await wait(600 + r() * 900);
      await someone(await look(), W * 0.45);
      await wait(900);
    } else if (n.stuck && n.stuck.x0 < W && n.stuck.x0 > -60) {
      await wait(700 + r() * 900);
      const q = (await look()).stuck;
      if (!q) continue;
      if (r() < 0.25 && tries++ < 2) await someone(await look(), (q.x0 + q.x1) / 2);
      else {
        const a = { x: Math.max(8, q.x0 - 25 - r() * 25), y: q.y0 - 6 },
          z = { x: Math.min(W - 6, q.x1 + 25 + r() * 30), y: q.y1 - 6 };
        say(`draws a line at ${n.m} m, ${q.kind}`);
        await pen(Array.from({ length: 22 }, (_, i) => ({ x: a.x + ((z.x - a.x) * i) / 21, y: a.y + ((z.y - a.y) * i) / 21 + (r() - 0.5) * 5 - 8 * Math.sin((i / 21) * Math.PI) })), 650);
      }
      await wait(1300);
    } else {
      if (n.m - lastM > 40 && r() < 0.2) (lastM = n.m), await someone(n, W * 0.6);
      await wait(350);
    }
  } else await wait(500);
}
done = true;
await film;
say('end');
await b.close();
await server.close();
writeFileSync(`${dir}/log.txt`, log.join('\n') + '\n\nframe:seconds ' + shots.map((s, i) => `${i}:${s}`).join(' ') + '\n');
// sheets of 18 pictures, half a second or so apart, read left to right
for (let i = 0, s = 0; i < shots.length; i += 18, s++) {
  const last = Math.min(i + 17, shots.length - 1);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-start_number', String(i), '-i', `${dir}/%04d.jpg`, '-frames:v', '1', '-vf', `trim=end_frame=${last - i + 1},scale=300:-1,tile=6x3:padding=6:color=0x333333`, `${dir}/sheet-${String(s).padStart(2, '0')}_${shots[i]}s-${shots[last]}s.jpg`]);
}
console.log(log.join('\n'));
process.exit(0);
