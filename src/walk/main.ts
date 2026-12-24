import { App } from './app';
import { inApp } from './native';

const sky = document.getElementById('sky') as HTMLCanvasElement;
const page = document.getElementById('page') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
Promise.all([document.fonts.load('26px "Gochi Hand"'), document.fonts.load('20px "Patrick Hand"')])
  .catch(() => {})
  .then(() => {
    const app = new App(sky, page, ui);
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).drew = app;
      // for tools/looks.mts: end him in a given way
      void import('../sim/littleguy').then((q) => ((app as unknown as Record<string, unknown>).kill = (cause: string) => app.game.world.guy && q.killGuy(app.game.world, app.game.world.guy, cause)));
    }
    if (inApp()) void import('./phone').then((p) => p.start({ back: () => app.goBack(), link: (u) => app.openLink(u) }));
  });

if (import.meta.env.PROD && !inApp() && 'serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
