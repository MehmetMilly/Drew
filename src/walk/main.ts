import { App } from './app';

const sky = document.getElementById('sky') as HTMLCanvasElement;
const page = document.getElementById('page') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
Promise.all([document.fonts.load('26px "Gochi Hand"'), document.fonts.load('20px "Patrick Hand"')])
  .catch(() => {})
  .then(() => {
    const app = new App(sky, page, ui);
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).drew = app;
  });

if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
