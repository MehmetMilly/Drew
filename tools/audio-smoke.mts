// Live check of the walk's sound in a real AudioContext: every call before the first touch, in a
// browser without audio, right after unlocking, through a hush and back; the band; and that the
// old page (classic.html) still starts its audio. Usage: npx tsx tools/audio-smoke.mts
import { createServer } from 'vite';
import { chromium } from '@playwright/test';

const PORT = 5260 + (process.pid % 30);
const server = await createServer({ server: { port: PORT, strictPort: true, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
let bad = 0;
const check = (name: string, ok: boolean, more = '') => (console.log(ok ? 'ok  ' : 'FAIL', name, more), ok || bad++);

async function blank(noAudio: boolean) {
  const page = await browser.newPage();
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.route('**/__blank', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>x</title><button style="width:300px;height:300px">go</button>' }));
  if (noAudio) await page.addInitScript('delete window.AudioContext; delete window.webkitAudioContext;');
  await page.goto(`http://127.0.0.1:${PORT}/__blank`);
  await page.evaluate('globalThis.__name = (f) => f');
  const out = await page.evaluate(async () => {
    const at = (u: string) => import(/* @vite-ignore */ u);
    const [{ sound }, { BandSound }, mixer, kit, { World }, { startWalk }] = await Promise.all([at('/src/walk/sound.ts'), at('/src/walk/bandsound.ts'), at('/src/audio/mixer.ts'), at('/src/audio/kit.ts'), at('/src/sim/world.ts'), at('/src/sim/walk.ts')]);
    const w = new World({ floor: false, wide: 3200, seed: 2 });
    startWalk(w, { seed: 2 });
    const cr = w.addStrokes([Array.from({ length: 24 }, (_, i) => ({ x: 60 + 50 * Math.cos(i / 3.6), y: w.land.floor(60) - 70 + 50 * Math.sin(i / 3.6), t: i * 0.02 })), [{ x: 60, y: w.land.floor(60) - 20, t: 0 }, { x: 60, y: w.land.floor(60) - 4, t: 0.1 }]], 0, 2)[0];
    const all = () => {
      sound.volumes(1, 1);
      sound.scene(w, 'home');
      sound.pen(300);
      sound.pen(0);
      sound.dry();
      for (const k of ['tap', 'back', 'page', 'unlock', 'best', 'metres', 'stick', 'nope', 'pluck', 'coin']) sound.ui(k);
      for (const m of ['happy', 'ow', 'effort', 'wah', 'boast', 'sleepy']) sound.voice(cr, m);
      for (const type of ['born', 'graft', 'piece', 'tear', 'dust', 'board', 'bail', 'leap', 'bridge', 'letgo', 'stuck', 'plane', 'boom', 'rumble', 'smash', 'shatter', 'snipsCome', 'snip', 'jam', 'throw', 'stamp', 'rub', 'rescue', 'pickup', 'eraserWakes', 'squish', 'left', 'fell', 'guyDied', 'secondWind', 'whatever']) sound.event({ t: 0, type, cr: 0, x: 360, y: 0 }, w);
      sound.frame(w, 1, { scene: 'walk', place: 1, drawing: false, paused: false, danger: 0.5, riding: true });
      sound.frame(null, 1, { scene: 'home', place: 0, drawing: false, paused: false, danger: 0, riding: false });
      sound.over(false);
      sound.over(true);
    };
    all();
    (window as any).go = () => {
      const t0 = performance.now();
      sound.unlock();
      sound.pen(300);
      const ms = performance.now() - t0;
      setTimeout(all, 30);
      return ms;
    };
    const notes: number[] = [];
    const band = new BandSound([{ id: 7, part: 'tuba', pitch: 0.2 }], (id: number) => notes.push(id));
    Object.assign(window, { sound, mixer, kit, band, notes, w });
    return { ctx: !!mixer.audioCtx() };
  });
  return { page, errs, out };
}

const [silent, live, classic] = await Promise.all([
  (async () => {
    const { page, errs } = await blank(true);
    const r = await page.evaluate(async () => {
      const W = window as any;
      W.go();
      W.band.start();
      for (let i = 0; i < 40; i++) W.band.frame(), await new Promise((r) => setTimeout(r, 25));
      return { beat: W.band.beat, notes: W.notes.length, toggled: W.band.solo(7) };
    });
    return { errs, r };
  })(),
  (async () => {
    const { page, errs, out } = await blank(false);
    await page.evaluate(() => document.querySelector('button')!.addEventListener('pointerdown', () => ((window as any).ms = (window as any).go())));
    // the browser's own first AudioContext takes about 100 ms; only ours is on trial
    await page.evaluate(() => void new AudioContext().close());
    await page.click('button');
    const r = await page.evaluate(async () => {
      const W = window as any;
      const t0 = performance.now();
      const wait = async (f: () => boolean, max = 8000) => { while (!f() && performance.now() - t0 < max) await new Promise((r) => setTimeout(r, 10)); return Math.round(performance.now() - t0); };
      const birth = await wait(() => W.kit.have('fx0'));
      const music = await wait(() => W.kit.have('pizz', 'uke', 'bass', 'drums', 'glock'));
      const rest = await wait(() => W.kit.have('fx1', 'whistle', 'clar', 'rub', 'wild', 'kalim', 'tuba'));
      let worst = 0;
      const info = { scene: 'walk', place: 0, drawing: false, paused: false, danger: 0.9, riding: true };
      for (let i = 0; i < 90; i++) { W.w.step(); const a = performance.now(); W.sound.frame(W.w, 1, { ...info, place: Math.floor(i / 30) }); worst = Math.max(worst, performance.now() - a); await new Promise((r) => requestAnimationFrame(r)); }
      const c = W.mixer.audioCtx();
      W.sound.hush();
      await new Promise((r) => setTimeout(r, 200));
      const hushed = c.state;
      W.sound.unlock();
      await new Promise((r) => setTimeout(r, 200));
      const back = c.state;
      W.sound.frame(null, 1, { ...info, scene: 'band' });
      W.band.start();
      for (let i = 0; i < 90; i++) W.band.frame(), await new Promise((r) => requestAnimationFrame(r));
      const beat = W.band.beat;
      const on = W.band.solo(7), off = W.band.solo(7);
      W.band.stop();
      return { ms: W.ms, birth, music, rest, worst, hushed, back, beat, notes: W.notes.length, off, on };
    });
    return { errs, r, out };
  })(),
  (async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
    const errs: string[] = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(`http://127.0.0.1:${PORT}/classic.html`);
    await page.waitForFunction(() => (window as any).drew, null, { timeout: 20000 });
    await page.mouse.click(200, 300);
    await page.waitForTimeout(1200);
    const r = await page.evaluate(async () => { const u = '/src/audio/mixer.ts'; const m = await import(/* @vite-ignore */ u); return { state: m.audioCtx()?.state, master: m.buses()?.master.gain.value }; });
    return { errs, r };
  })(),
]);
check('no audio at all: nothing throws', !silent.errs.length, silent.errs[0]);
check('no audio at all: the band still beats time', silent.r.beat > 0.5 && silent.r.notes > 0 && silent.r.toggled === true, JSON.stringify(silent.r));
check('before the first touch: silent and safe', !live.errs.length && !live.out.ctx, live.errs[0]);
check('first touch is quick', live.r.ms < 40, `${live.r.ms.toFixed(0)} ms (birth sound ready after ${live.r.birth} ms, music ${live.r.music}, all ${live.r.rest})`);
check('a frame is cheap', live.r.worst < 12, `worst ${live.r.worst.toFixed(1)} ms`);
check('hush and back', live.r.hushed === 'suspended' && live.r.back === 'running', `${live.r.hushed}, ${live.r.back}`);
check('band plays, solos and stops soloing', live.r.beat > 1 && live.r.notes > 1 && !live.r.off && live.r.on, `beat ${live.r.beat.toFixed(2)}, ${live.r.notes} notes`);
check('classic page still has sound', !classic.errs.length && classic.r.state === 'running' && classic.r.master > 0.5, JSON.stringify(classic.r) + (classic.errs[0] ?? ''));
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
