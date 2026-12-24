// The app: one screen, the walk on it, and the paper on top (HUD, cards).
import { attachPen } from '../input/pen';
import { Screen } from './screen';
import { WalkGame, type RunEnd } from './game';
import { placeAt, startPlace } from './scenery';

const el = (tag: string, cls = '', html = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

export const ICONS = {
  pause: '<svg viewBox="0 0 40 40"><path d="M14 9v22M27 9v22"/><path class="i" d="M14 9v22M27 9v22"/></svg>',
};

export class App {
  screen: Screen;
  game: WalkGame;
  private hud = el('div', 'hud off');
  private metresEl = el('div', 'metres', '0<small> m</small>');
  private under = el('div', 'under');
  private placeEl = el('div', 'place');
  private title = el('div', 'title', '<h1>Drew</h1><p>draw someone to carry him home</p>');
  private last = 0;

  constructor(sky: HTMLCanvasElement, page: HTMLCanvasElement, private ui: HTMLElement) {
    this.screen = new Screen(sky, page);
    if (import.meta.env.DEV) startPlace(+(new URLSearchParams(location.search).get('place') ?? 0));
    this.game = new WalkGame(this.screen, {
      metres: (m) => this.metres(m),
      place: (n) => this.place(n),
      born: (first) => {
        if (!first) return;
        this.title.classList.add('off');
        this.hud.classList.remove('off');
      },
      over: (r) => this.over(r),
      sound: () => {},
      pen: () => {},
      dry: () => {},
      frame: () => {},
      guess: () => null,
    });
    const pause = el('button', 'icon pause', ICONS.pause);
    pause.setAttribute('aria-label', 'Pause');
    pause.onclick = () => (this.game.paused = !this.game.paused);
    this.hud.append(this.metresEl, this.under, pause, this.placeEl);
    ui.append(this.hud, this.title);
    attachPen(page, {
      toPage: (x, y) => this.game.toWorld(x, y),
      down: (p) => this.game.down(p),
      move: (pts) => this.game.move(pts),
      up: (p, _e, cancelled) => this.game.up(p, cancelled),
      multiTap: (n) => n === 2 && this.game.undo(),
    });
    requestAnimationFrame((t) => this.frame(t));
  }

  private frame(ms: number) {
    requestAnimationFrame((t) => this.frame(t));
    const now = ms / 1000;
    const dt = Math.min(0.1, Math.max(0, now - this.last));
    this.last = now;
    const t0 = performance.now();
    this.game.frame(now, dt);
    this.screen.adapt(performance.now() - t0);
    this.ui.classList.toggle('night', placeAt(this.game.view.x + 200).a.night);
  }

  private metres(m: number) {
    this.metresEl.innerHTML = `${m}<small> m</small>`;
    if (m && m % 50 === 0) {
      this.metresEl.classList.remove('bump');
      void this.metresEl.offsetWidth;
      this.metresEl.classList.add('bump');
    }
  }

  private place(name: string) {
    this.placeEl.textContent = name;
    this.placeEl.classList.remove('show');
    void this.placeEl.offsetWidth;
    this.placeEl.classList.add('show');
  }

  private over(r: RunEnd) {
    void r;
    setTimeout(() => {
      this.title.classList.remove('off');
      this.hud.classList.add('off');
      this.game.start({ seed: Math.floor(Math.random() * 1e9) });
    }, 600);
  }
}
