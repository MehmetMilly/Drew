// npx tsx tools/monkey.mts [seconds]: three careless players mash the real page (scribbles, taps,
// buttons, drags, the back button, leaving the app) and nothing may break or get stuck.
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { mulberry32 } from '../src/sim/rng';

const secs = +(process.argv[2] ?? 45);
const server = await createServer({ server: { port: 5193, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu-rasterization'] });
const errors: string[] = [];
await Promise.all([1, 2, 3].map(async (seed) => {
  const r = mulberry32(seed * 977 + (+(process.argv[3] ?? 0)));
  const W = [390, 360, 820][seed - 1],
    H = [844, 640, 1180][seed - 1];
  const p = await (await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true })).newPage();
  p.on('pageerror', (e) => errors.push(`#${seed} ${e.message} ${(e.stack ?? '').split('\n')[1] ?? ''}`));
  p.on('console', (m) => m.type() === 'error' && !/404|preload/.test(m.text()) && errors.push(`#${seed} console: ${m.text()}`));
  // the second one has been here before, the third opens a friend's dare first
  if (seed > 1) {
    await p.goto('http://127.0.0.1:5193/lab.html');
    const q = (await p.evaluate(`(async () => { const { strangers } = await import('/src/walk/strangers.ts'); const { dareText } = await import('/src/walk/dares.ts'); const f = strangers().slice(0, 9).map((q, k) => ({ ...q, from: undefined, id: 'f' + k, metres: 9, walks: 1, born: '2026-12-20', scars: [] })); localStorage.setItem('drew2', JSON.stringify({ v: 1, walks: 5, best: 90, metres: 700, friends: f })); return dareText({ ...f[4], id: 'x' }); })()`)) as string;
    await p.goto('http://127.0.0.1:5193/' + (seed === 3 ? '#d=' + q : ''));
  } else await p.goto('http://127.0.0.1:5193/');
  await p.waitForFunction('window.drew');
  const seen: Record<string, number> = {};
  const until = Date.now() + secs * 1000;
  let acts = 0,
    stuckAt = 0,
    lastMode = '';
  while (Date.now() < until) {
    acts++;
    const mode = (await p.evaluate(`drew.mode + (drew.game.paused ? '+paused' : '') + (drew.sheets.open ? '+card' : '')`)) as string;
    seen[mode] = (seen[mode] ?? 0) + 1;
    if (mode !== lastMode) (lastMode = mode), (stuckAt = Date.now());
    const k = r();
    const press = mode.includes('card') || mode.includes('over') ? 0.6 : /^(home|band)/.test(mode) ? 0.35 : 0.04;
    if (k < press) {
      // only what a finger could really reach
      await p.evaluate(`(() => {
        const ok = [...document.querySelectorAll('button, .cast > *, .friend')].filter((b) => {
          const q = b.getBoundingClientRect(), at = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2);
          return at && b.contains(at) && !b.disabled && !/start all over|erase/.test(b.textContent);
        });
        ok[Math.floor(${r()} * ok.length)]?.click();
      })()`);
    } else if (k < 0.84) {
      let x = r() * W,
        y = H * (0.25 + 0.55 * r());
      await p.mouse.move(x, y);
      await p.mouse.down();
      const n = 2 + Math.floor(r() * 14);
      for (let i = 0; i < n; i++) {
        x = Math.max(2, Math.min(W - 2, x + (r() - 0.45) * 120));
        y = Math.max(2, Math.min(H - 2, y + (r() - 0.5) * 120));
        await p.mouse.move(x, y, { steps: 2 });
      }
      await p.mouse.up();
    } else if (k < 0.87) await p.evaluate('void drew.goBack()');
    else if (k < 0.985) await p.evaluate(`(() => { const w = drew.game.world; if (drew.mode === 'walk' && w.guy?.alive && !drew.game.paused) { w.walk.eraser.awakeAt = Math.max(0, w.walk.eraser.awakeAt); w.walk.eraser.x = w.P.x[w.guy.head] + 40; } })()`); // time's up
    else await p.evaluate(`(Object.defineProperty(document, 'hidden', { value: true, configurable: true }), document.dispatchEvent(new Event('visibilitychange')), delete document.hidden, 1)`);
    await p.waitForTimeout(k >= 0.87 && k < 0.985 ? 2600 : r() < 0.2 ? 900 : 40); // the world stands still while they scribble
    if (Date.now() - stuckAt > (/^duel/.test(mode) ? 50000 : 25000) && !/^(walk|band)/.test(mode)) errors.push(`#${seed} stuck in ${mode} ${await p.evaluate(`(() => { const g = drew.game, D = g.world.duel; return JSON.stringify({ t: g.world.t, wet: g.wet.length, wetLen: g.wetLen, limit: g.limit, live: !!g.live, cast: g.cast.length, quick: !!g.quick, phase: D && D.phase, scale: g.scale }); })()`)}`), (stuckAt = Date.now());
  }
  const s = (await p.evaluate(`({ nan: drew.game.world.nanSeen, walks: JSON.parse(localStorage.drew2).walks, friends: JSON.parse(localStorage.drew2).friends.length, sheets: document.querySelectorAll('.wrap').length, wipes: document.querySelectorAll('.wipe').length })`)) as Record<string, unknown>;
  if (s.nan) errors.push(`#${seed} NaN`);
  console.log(`#${seed} ${W}x${H}: ${acts} acts`, JSON.stringify(seen), JSON.stringify(s));
}));
console.log(errors.length ? [...new Set(errors)].join('\n') : 'nothing broke');
await browser.close();
await server.close();
process.exit(errors.length ? 1 : 0);
