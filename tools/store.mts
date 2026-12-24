// npm run store: the pictures outside the game, painted by the game itself.
//   public/icons/*, public/og.png          the web version
//   android/app/src/main/res/mipmap-*      the phone's icon (plain, round and in two layers)
//   store/icon.png, store/feature.png      Google Play's listing
import { createServer } from 'vite';
import { chromium, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const server = await createServer({ server: { port: 5197, host: '127.0.0.1', hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const page: Page = await browser.newPage();
await page.goto('http://127.0.0.1:5197/lab.html');
await page.evaluate(`(async () => {
  for (const [f, u] of [['Gochi Hand', 'gochi-hand'], ['Patrick Hand', 'patrick-hand']]) document.fonts.add(await new FontFace(f, 'url(/fonts/' + u + '.woff2)').load());
  window.art = await import('/src/dev/storeart.ts');
  // painted once at a big size and brought down, so small icons stay crisp
  window.make = (size, part, round) => {
    const big = art.icon(1024, part), c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    if (round) { g.beginPath(); round === 'circle' ? g.arc(size / 2, size / 2, size / 2, 0, 7) : g.roundRect(0, 0, size, size, size * 0.2); g.clip(); }
    let from = big;
    for (let s = 512; s > size * 1.5; s /= 2) { const h = document.createElement('canvas'); h.width = h.height = s; const q = h.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(from, 0, 0, s, s); from = h; }
    g.drawImage(from, 0, 0, size, size);
    return c.toDataURL('image/png');
  };
})()`);
const save = async (file: string, js: string) => {
  const d = (await page.evaluate(js)) as string;
  writeFileSync(file, Buffer.from(d.split(',')[1], 'base64'));
  console.log(file);
};
mkdirSync('store', { recursive: true });
await save('store/icon.png', `make(512, 'all')`);
await save('store/feature.png', `art.banner(1024, 500, 'everything you draw comes alive').toDataURL('image/png')`);
await save('public/og.png', `art.banner(1200, 630, 'everything you draw comes alive').toDataURL('image/png')`);
await save('public/icons/icon-192.png', `make(192, 'all', 'square')`);
await save('public/icons/icon-512.png', `make(512, 'all', 'square')`);
await save('public/icons/apple-touch-icon.png', `make(180, 'all')`);
await save('public/icons/maskable-512.png', `make(512, 'all')`);
const RES = 'android/app/src/main/res';
for (const [d, s] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]] as [string, number][]) {
  const at = `${RES}/mipmap-${d}`;
  mkdirSync(at, { recursive: true });
  await save(`${at}/ic_launcher.png`, `make(${s}, 'all', 'square')`);
  await save(`${at}/ic_launcher_round.png`, `make(${s}, 'all', 'circle')`);
  await save(`${at}/ic_launcher_foreground.png`, `make(${(s * 108) / 48}, 'front')`);
  await save(`${at}/ic_launcher_background.png`, `make(${(s * 108) / 48}, 'back')`);
}
await browser.close();
await server.close();
