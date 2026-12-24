// The phone's screen: a static sky behind, one live canvas in front, sized to the window at a
// resolution that adapts to how fast the phone paints.
import { safeInsets } from '../game/view';
import { paintSky, type Place } from './scenery';

export class Screen {
  w = 0;
  h = 0;
  /** resolution of the live canvas (adapts) and of the sky */
  dpr = 2;
  private max = 2;
  safe = { t: 0, r: 0, b: 0, l: 0 };
  readonly g: CanvasRenderingContext2D;
  private bg: CanvasRenderingContext2D;
  private skyKey = '';
  private avg = 6;
  private cool = 0;
  /** the resolution to change to before the next picture */
  private next = 0;
  onResize: (() => void)[] = [];

  constructor(
    readonly back: HTMLCanvasElement,
    readonly canvas: HTMLCanvasElement,
  ) {
    this.bg = back.getContext('2d', { alpha: false })!;
    this.g = canvas.getContext('2d')!;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  private resize() {
    this.w = innerWidth;
    this.h = innerHeight;
    this.max = Math.min(2.5, devicePixelRatio || 1);
    this.dpr = Math.min(this.dpr, this.max);
    if (this.dpr < 1) this.dpr = 1;
    this.next = this.dpr;
    this.safe = safeInsets();
    const s = Math.min(1.5, this.max);
    this.back.width = Math.round(this.w * s);
    this.back.height = Math.round(this.h * s);
    this.size();
    this.skyKey = '';
    for (const f of this.onResize) f();
  }

  private size() {
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }

  /** Repaint the sky only when it changes. */
  sky(a: Place, b: Place, t: number) {
    const key = `${a.id}|${t > 0 ? b.id : ''}|${Math.round(t * 24)}`;
    if (key === this.skyKey) return;
    this.skyKey = key;
    paintSky(this.bg, this.back.width, this.back.height, this.back.width / this.w, a, b, Math.round(t * 24) / 24);
  }

  /** The phone has time to spare. */
  get easy() {
    return this.avg < 9;
  }

  /** Before a frame is painted: a canvas forgets its picture when its size changes, so never after. */
  begin() {
    if (!this.next || this.next === this.dpr) return;
    this.dpr = this.next;
    this.size();
  }

  /** Called with the ms of work each frame took. */
  adapt(ms: number) {
    this.avg = this.avg * 0.94 + ms * 0.06;
    if (--this.cool > 0) return;
    if (this.avg > 11 && this.dpr > 1.25) (this.next = Math.max(1.25, this.dpr - 0.25)), (this.cool = 50);
    else if (this.avg < 5 && this.dpr < this.max) (this.next = Math.min(this.max, this.dpr + 0.25)), (this.cool = 260);
  }
}
