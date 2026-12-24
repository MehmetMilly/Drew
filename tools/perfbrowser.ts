// The walk at 60 fps in a real browser with the processor slowed down 4× (DevTools' "mid-tier
// mobile"): a horse carries him along for six seconds. Returns fps and the 95th percentile.
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { doodle } from './walkbot';

export async function browserPerf(throttle = 4) {
  const server = await createServer({ server: { port: 5196, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
  await server.listen();
  // GPU raster like a real phone; headless software raster is not representative
  const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--enable-gpu'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.goto('http://127.0.0.1:5196/?place=0');
    await page.waitForFunction(() => (window as unknown as { drew?: unknown }).drew);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    // a string, so esbuild's helper names don't leak into the page
    return (await page.evaluate(`(async () => {
      const g = window.drew.game, strokes = ${JSON.stringify(doodle('horse', 2, 0.7))};
      const y = g.world.land.y(70) - 10;
      const t = performance.now() / 1000;
      let tt = t - 2;
      g.wet = strokes.map((s) => ({ pts: s.map((p) => ({ x: p.x + 70, y: p.y + y, t: (tt += 0.02), p: 0.5 })), upAt: t, width: null }));
      g.lastUp = t;
      // it steps over whatever is in the way: a line across each hole
      const help = setInterval(() => {
        const h = g.R.stuck;
        if (!h || g.wet.length || g.world.creatures.some((c) => c.alive && c.bridge)) return;
        const q = performance.now() / 1000, pts = [];
        for (let k = 0; k <= 24; k++) pts.push({ x: h.x0 - 50 + ((h.x1 - h.x0 + 100) * k) / 24, y: h.y0 - 12, t: q + k * 0.01, p: 0.5 });
        g.wet = [{ pts, upAt: q, width: null }];
        g.lastUp = q;
      }, 150);
      await new Promise((r) => setTimeout(r, 2500)); // born, coloured in, aboard
      const frames = [];
      let last = performance.now();
      const t0 = last;
      await new Promise((done) => {
        const tick = (n) => { frames.push(n - last); last = n; n - t0 < 6000 ? requestAnimationFrame(tick) : done(); };
        requestAnimationFrame(tick);
      });
      clearInterval(help);
      frames.splice(0, 5);
      const sorted = frames.slice().sort((a, b) => a - b);
      return { metres: g.metresNow, fps: 1000 / (frames.reduce((a, b) => a + b, 0) / frames.length), p95: sorted[Math.floor(sorted.length * 0.95)] };
    })()`)) as { metres: number; fps: number; p95: number };
  } finally {
    await browser.close();
    await server.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(await browserPerf());
