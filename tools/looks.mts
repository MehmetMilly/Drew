// One moment of the walk, posed and filmed close up: an ending, a mark, a trick. For looking at.
//   npx tsx tools/looks.mts <out dir> <what> [...]   what: card:cat, dare:lion:hat, end:fell, end:blast, gag:cow, idle, big:cat, home:12:night, band:9 (friends, hour) ...
import { createServer } from 'vite';
import { chromium, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { doodle } from './walkbot';

const [out, ...what] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const port = 5500 + (process.pid % 300);
const server = await createServer({ server: { port, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
await server.listen();
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu-rasterization'] });
const { defaultBrowserType: _, ...phone } = devices['Pixel 7'];
await Promise.all(
  what.map(async (w, n) => {
    const [kind, arg = '', extra = ''] = w.split(':');
    const p = await (await b.newContext(phone)).newPage();
    p.on('pageerror', (e) => console.log(w, 'ERROR', e.message));
    const atHome = kind === 'home' || kind === 'band';
    if (atHome) {
      const hour = extra === 'night' ? 23 : extra === 'dusk' ? 18 : 12;
      await p.clock.setFixedTime(new Date(2026, 11, 20, hour)).catch(() => {});
      await p.goto(`http://127.0.0.1:${port}/lab.html`);
      const data = await p.evaluate(`(async () => {
        const { strangers } = await import('/src/walk/strangers.ts');
        const f = strangers().slice(${n}, ${n + (+arg || 9)}).map((q, k) => ({ ...q, from: undefined, id: 'f' + k, metres: 80 * k + 31, walks: 1, born: '2026-12-20', scars: [] }));
        return JSON.stringify({ v: 1, best: 412, walks: 9, metres: 2300, friends: f, guide: {}, stubs: 1, wish: 'giraffe', letter: '', tricks: [] });
      })()`);
      await p.addInitScript(`localStorage.setItem('drew2', ${JSON.stringify(data)})`);
    } else if (kind !== 'idle') await p.addInitScript(`if (!localStorage.drew2) localStorage.setItem('drew2', JSON.stringify({ v: 1, walks: 3, best: 90, metres: 400, friends: [] }))`);
    await p.goto(`http://127.0.0.1:${port}/${atHome ? '' : `?place=${+extra || n % 7}`}`);
    await p.waitForFunction('window.drew');
    const shots: string[] = [];
    const film = async (count: number, every: number) => {
      for (let k = 0; k < count; k++) {
        const t = Date.now();
        const f = `${out}/${w.replace(/\W/g, '_')}-${String(shots.length).padStart(2, '0')}.jpg`;
        await p.screenshot({ path: f, type: 'jpeg', quality: 80, scale: 'css' });
        shots.push(f);
        await p.waitForTimeout(Math.max(0, every - (Date.now() - t)));
      }
    };
    const put = (cat: string, k: number, size: number) => {
      const s = doodle(cat, k, size);
      return p.evaluate(`(() => { const g = drew.game, s = ${JSON.stringify(s)}, t = performance.now() / 1000; let tt = t - 1, x0 = 1e9, y1 = -1e9;
        for (const q of s) for (const a of q) (x0 = Math.min(x0, a.x)), (y1 = Math.max(y1, a.y));
        const gx = g.R.far; g.wet = s.map((q) => ({ pts: q.map((a) => ({ x: a.x - x0 + gx - 20, y: a.y - y1 + g.world.land.floor(gx + 40) - 8, t: (tt += 0.012), p: 0.5 })), upAt: t, width: null })); g.wetLen = 200; g.lastUp = t; })()`);
    };
    if (kind === 'home') {
      await p.waitForTimeout(1500);
      await film(18, 1500);
    } else if (kind === 'band') {
      await p.waitForTimeout(900);
      await p.click('.side[aria-label="Play as a band"]');
      await film(6, 500);
      await p.evaluate(`drew.home.onBandTap(drew.home.band.players[0].id)`);
      await film(6, 500);
      // the last bar
      await p.evaluate(`(() => { const b = drew.band; b.last = Math.ceil(b.step / (b.song.bar * 2)); })()`);
      await film(6, 1000);
      await p.click('.bandbar [aria-label="Film the band"]');
      await p.waitForSelector('.cinema.in', { timeout: 30000 });
      await p.waitForTimeout(1500);
      await film(2, 700);
      shots.splice(18);
    } else if (kind === 'dare') {
      // somebody else's doodle, a cat to fight it, and a scribble in the middle
      const foe = doodle(arg || 'elephant', 2, 0.8);
      const xs = foe.flat().map((q) => q.x), y1 = Math.max(...foe.flat().map((q) => q.y)), cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      await p.evaluate(`drew.ring({ id: 'x', name: 'Big Susan', strokes: ${JSON.stringify(foe.map((q) => q.map((a) => ({ x: Math.round(a.x - cx), y: Math.round(a.y - y1) }))))}, color: 3, label: 'elephant', p: 0.8, temper: 'grumpy', wins: 0, beat: '' })`);
      await p.waitForTimeout(900);
      const pen = async (pts: [number, number][]) => {
        await p.mouse.move(...pts[0]);
        await p.mouse.down();
        for (const q of pts) await p.mouse.move(...q), await p.waitForTimeout(12);
        await p.mouse.up();
      };
      const cat = doodle('cat', 1, 0.5), all = cat.flat(), mx = Math.min(...all.map((q) => q.x)), my = Math.max(...all.map((q) => q.y));
      for (const s of cat) await pen(s.map((q) => [40 + q.x - mx, 560 + q.y - my]));
      await p.waitForFunction('drew.game.quick', null, { timeout: 20000 });
      await film(2, 350);
      const C = (a: number, r: number): [number, number] => [200 + Math.cos(a) * r, 380 + Math.sin(a) * r];
      if (extra === 'hat') await pen(Array.from({ length: 24 }, (_, i) => C((i / 23) * 6.5, 40)));
      else if (extra === 'rock') await pen(Array.from({ length: 60 }, (_, i) => C(i * 0.62, 12 + (i % 5) * 7)));
      else await pen(Array.from({ length: 14 }, (_, i) => [130 + i * 9, 430 - i * 8]));
      await film(15, 330);
    } else if (kind === 'idle') {
      await p.waitForTimeout(2000);
      await film(18, 900);
    } else if (kind === 'bits') {
      // the roadside, one after another, each poked once
      await put('cat', 1, 0.85);
      await p.waitForTimeout(1500);
      const shot = async (name: string) => { const f = `${out}/${w.replace(/\W/g, '_')}-${String(shots.length).padStart(2, '0')}.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 80, scale: 'css' }); shots.push(f); void name; };
      for (let k = 0; k < 6; k++) {
        await p.evaluate(`(() => { const g = drew.game, b = g.bits; q = { id: 90 + ${k}, seen: -1, poked: -1, pokes: 0, mark: '4' }; b.list = [q]; b.next = 1e9; q.x = g.world.P.x[g.world.guy.head] + 150; q.y = g.world.land.y(q.x); if (!isFinite(q.y)) q.y = 700; q.kind = ['mole','snail','bell','flower','bird','mushroom'][${k}]; window.bit = q; })()`);
        await p.waitForTimeout(700);
        await shot('see');
        await p.evaluate(`drew.game.poke({ x: bit.x, y: bit.y - 40 })`);
        await p.waitForTimeout(180);
        await shot('poke');
        await p.waitForTimeout(450);
        await shot('after');
      }
    } else {
      await put(kind === 'gag' ? arg : 'cat', kind === 'gag' ? 3 : 1, 0.85);
      if (kind === 'gag') {
        await p.waitForTimeout(5200);
        await film(12, 420);
      } else if (kind === 'card') {
        // the end of a longer walk: the card, the strip, the film
        await p.waitForTimeout(2500);
        await p.evaluate(`(() => { const R = drew.game.R; R.startX -= 92 * 20; R.def.bigs = ['${arg}']; R.bigs = 0; R.bigNext = 0; R.eraser.awakeAt = 0; })()`);
        await p.waitForTimeout(8500);
        await p.evaluate(`drew.kill('blast')`);
        await p.waitForSelector('.sheet.over');
        await film(4, 600);
        await p.click('.sheet.over .btn.plain');
        await p.waitForTimeout(500);
        await film(1, 0);
        await p.waitForTimeout(2500);
        if (await p.$('.strip .btn.plain')) await p.click('.strip .btn.plain'), await p.waitForTimeout(2500), await film(4, 700);
      } else if (kind === 'end') {
        await p.waitForTimeout(3600);
        await p.evaluate(`(() => { const w = drew.game.world, g = w.guy; const h = w.walk.hurdles.find((q) => q.kind === 'hole');
          if ('${arg}' === 'fell' && h) for (const i of g.ids) w.P.x[i] = w.P.px[i] = (h.x0 + h.x1) / 2;
          drew.kill('${arg}'); })()`);
        await film(12, 210);
      } else {
        await p.waitForTimeout(3000);
        await p.evaluate(`(() => { const R = drew.game.R; R.def.bigs = ['${arg}']; R.bigs = 0; R.bigNext = 0; R.big = null; if (R.eraser.awakeAt < 0) R.eraser.awakeAt = 0; })()`);
        await film(18, 420);
      }
    }
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-pattern_type', 'glob', '-i', `${out}/${w.replace(/\W/g, '_')}-*.jpg`, '-vf', 'scale=230:-1,tile=6x3:padding=4', '-frames:v', '1', `${out}/sheet-${w.replace(/\W/g, '_')}.jpg`]);
  }),
);
await b.close();
await server.close();
