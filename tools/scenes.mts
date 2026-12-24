// The game's own moments, played for real and photographed.
//   npm run shots:walk    every scene at phone size, side by side: review/scenes.png
//   npm run store         the same with words over them, 1080 x 1920: store/shot-1.png ...
import { createServer } from 'vite';
import { chromium, type Browser, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { doodle } from './walkbot';

const forStore = process.argv.includes('store');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');

interface Scene {
  name: string;
  words: string;
  paper: string;
  /** what stands in the page before it loads */
  hash?: string;
  query?: string;
  friends?: number;
  hour?: number;
  play(p: Page): Promise<void>;
}

const wait = (p: Page, s: number) => p.waitForTimeout(s * 1000);

/** Puts wet ink on the page, as if a finger had just lifted. `x` is px from the start of the walk. */
const draw = (p: Page, cat: string, k: number, size: number, x: number, from = 1) =>
  p.evaluate(
    `(() => {
      const g = drew.game, s = ${JSON.stringify(doodle(cat, k, size))}, t = performance.now() / 1000;
      let tt = t - ${from}, x0 = 1e9, y1 = -1e9;
      for (const q of s) for (const a of q) (x0 = Math.min(x0, a.x)), (y1 = Math.max(y1, a.y));
      g.wet = s.map((q) => ({ pts: q.map((a) => ({ x: a.x - x0 + ${x}, y: a.y - y1 + g.world.land.floor(${x} + 40) - 8, t: (tt += 0.012), p: 0.5 })), upAt: t, width: null }));
      g.wetLen = 200; g.lastUp = t;
    })()`,
  );
/** A line across whatever he is stuck at, for as long as the page is open. */
const helper = (p: Page) =>
  p.evaluate(`(() => { setInterval(() => {
    const g = drew.game, h = g.R?.stuck;
    if (drew.mode !== 'walk' || !h || g.wet.length || g.live || g.world.creatures.some((c) => c.alive && c.bridge)) return;
    const a = { x: h.x0 - (h.kind === 'cliff' ? 40 + (h.y0 - h.y1) * 0.8 : 50), y: h.y0 - 10 }, z = { x: h.x1 + 50, y: h.y1 - 10 }, t = performance.now() / 1000, pts = [];
    for (let k = 0; k <= 24; k++) pts.push({ x: a.x + ((z.x - a.x) * k) / 24, y: a.y + ((z.y - a.y) * k) / 24 - 12 * Math.sin((Math.PI * k) / 24) + Math.sin(k * 2.3) * 2, t: t + k * 0.01, p: 0.5 });
    g.wetLen = 200; g.wet = [{ pts, upAt: t, width: null }]; g.lastUp = t;
  }, 200); })()`);

const SCENES: Scene[] = [
  {
    name: 'born',
    words: 'Draw anything.\nIt comes alive.',
    paper: '#FFA365',
    query: 'place=0',
    async play(p) {
      await wait(p, 0.6);
      await draw(p, 'horse', 2, 0.95, 60);
      await wait(p, 2.6);
    },
  },
  {
    name: 'home',
    words: 'Your doodles\nmove in.',
    paper: '#86DCC1',
    friends: 12,
    hour: 12,
    play: (p) => wait(p, 3),
  },
  {
    name: 'eraser',
    words: 'Something pink\nis coming.',
    paper: '#FFA6C1',
    query: 'place=1',
    async play(p) {
      await wait(p, 0.6);
      await draw(p, 'octopus', 1, 0.9, 50);
      await helper(p);
      await wait(p, 5);
      await p.evaluate(`(() => { const E = drew.game.world.walk.eraser, g = drew.game.world.guy; E.awakeAt = Math.max(0, E.awakeAt); E.x = drew.game.world.P.x[g.head] - 105; })()`);
      await wait(p, 0.35);
    },
  },
  {
    name: 'dare',
    words: 'Dare a friend\nwith a link.',
    paper: '#8CC4F8',
    hash: 'cat',
    async play(p) {
      await wait(p, 1.2);
      await draw(p, 'penguin', 4, 0.8, -200);
      await wait(p, 3.4);
    },
  },
  {
    name: 'band',
    words: 'They started\na band.',
    paper: '#BBA3F5',
    friends: 14,
    hour: 22,
    async play(p) {
      await wait(p, 0.8);
      await p.click('.dash button[aria-label="Band"], .dash button:has-text("band")');
      await wait(p, 3.4);
    },
  },
  {
    name: 'guide',
    words: 'It guesses what\nyou drew.',
    paper: '#BFE07A',
    friends: 24,
    hour: 12,
    async play(p) {
      await wait(p, 0.6);
      await p.click('.dash button:has-text("guide")');
      await wait(p, 1.2);
    },
  },
];

const server = await createServer({ server: { port: 5195, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
await server.listen();
const BASE = 'http://127.0.0.1:5195/';
const browser: Browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu-rasterization'] });
const [W, H, dpr] = forStore ? [390, 634, 960 / 390] : [390, 844, 2];

async function shoot(s: Scene): Promise<Buffer> {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log(s.name, 'ERROR', e.message));
  if (s.hour !== undefined) await p.addInitScript(`{ const h = ${s.hour}; Date.prototype.getHours = function () { return h; }; }`);
  if (s.friends || s.hash) {
    await p.goto(BASE + 'lab.html');
    const made = (await p.evaluate(`(async () => {
      const { strangers } = await import('/src/walk/strangers.ts');
      const all = strangers().filter((_, k) => k % 2 === 0);
      const f = all.slice(0, ${s.friends ?? 1}).map((q, k) => ({ ...q, from: undefined, id: 'f' + k, metres: 80 * k + 31, walks: 1 + (k % 4), born: '2026-12-20', scars: k % 5 === 0 ? [[0, -60]] : [] }));
      const save = { v: 1, best: 412, walks: 9, metres: 2300, friends: f, guide: {}, stubs: 1, wish: 'giraffe', letter: new Date().toISOString().slice(0, 10), day: { last: '', streak: 0, walked: true, best: 200 } };
      for (const q of f) save.guide[q.label] = { ink: q.ink, color: q.color, name: q.name, day: '2026-12-20' };
      const { dareText } = await import('/src/walk/dares.ts');
      const foe = strangers().find((q) => q.label === ${JSON.stringify(s.hash ?? 'cat')}) ?? strangers()[3];
      return { save: JSON.stringify(save), dare: dareText({ ...foe, id: 'x', temper: 'proud', wins: 3 }) };
    })()`)) as { save: string; dare: string };
    if (s.friends) await p.addInitScript(`localStorage.setItem('drew2', ${JSON.stringify(made.save)})`);
    await p.goto(BASE + (s.hash ? `#d=${made.dare}` : ''));
  } else await p.goto(`${BASE}?${s.query ?? ''}`);
  await p.waitForFunction('window.drew');
  await s.play(p);
  const shot = await p.screenshot();
  await ctx.close();
  return shot;
}

const list = SCENES.filter((s) => !only || only.includes(s.name));
const shots = new Map<string, Buffer>();
const queue = list.slice();
await Promise.all([0, 1, 2].map(async () => {
  for (let s = queue.shift(); s; s = queue.shift()) shots.set(s.name, await shoot(s));
}));

const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
const FACE = `<style>@font-face{font-family:G;src:url(${BASE}fonts/gochi-hand.woff2)}*{margin:0;box-sizing:border-box}`;
const img = (n: string) => `data:image/png;base64,${shots.get(n)!.toString('base64')}`;
await page.goto(BASE + 'lab.html');
if (forStore) {
  mkdirSync('store', { recursive: true });
  for (const [k, s] of list.entries()) {
    await page.setContent(`${FACE}body{width:1080px;height:1920px;overflow:hidden;background:${s.paper}}
      h1{position:absolute;left:0;right:0;top:0;height:308px;display:flex;align-items:center;justify-content:center;text-align:center;font:400 118px/1.02 G;color:#17171B;white-space:pre-line;transform:rotate(-1.4deg);-webkit-text-stroke:22px #fffdf6;paint-order:stroke fill}
      img{position:absolute;left:60px;top:308px;width:960px;height:1560px;border:10px solid #17171B;border-radius:64px;box-shadow:0 0 0 10px #fffdf6}</style>
      <h1>${s.words}</h1><img src="${img(s.name)}">`);
    await page.evaluate(() => document.fonts.load('118px G').then((f) => { if (!f.length) throw new Error('the lettering did not load'); }));
    await page.waitForTimeout(150);
    writeFileSync(`store/shot-${SCENES.indexOf(s) + 1}-${s.name}.png`, await page.screenshot());
    if (k === 0) console.log('store/shot-*.png');
  }
} else {
  mkdirSync('review', { recursive: true });
  await page.setViewportSize({ width: list.length * 400, height: 866 });
  await page.setContent(`${FACE}body{background:#444;display:flex;gap:10px}img{width:390px}</style>${list.map((s) => `<img src="${img(s.name)}">`).join('')}`);
  await page.waitForTimeout(200);
  writeFileSync('review/scenes.png', await page.screenshot());
  console.log('review/scenes.png');
}
await browser.close();
await server.close();
