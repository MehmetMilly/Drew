// Pictures taken along the way (design.md §12): how it began, the best thing that happened and
// how it ended, for a comic strip of the walk; and the last seconds over and over, for the card.
import type { SimEvent } from '../sim/world';
import { SHOTS } from '../tuning';
import type { WalkGame } from './game';
import type { Screen } from './screen';

const INK = '#1B1B1F';
const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

/** What is worth a picture: how much, when after it happened (s), and the words under it. */
const MOMENTS: Record<string, [worth: number, after: number, words: string[]]> = {
  'big:cat': [9, 1.12, ['Then a cat got involved.', 'Then: cat.']],
  'big:moon': [8, 3.1, ['Gravity took a break.', 'The moon came to look.']],
  'big:sneeze': [8, 2.05, ['A cloud sneezed on everybody.', 'Bless you, cloud.']],
  'big:stampede': [8, 1.75, ['Everyone ran past. Nobody said why.']],
  'big:rain': [7, 2.6, ['It rained ink.', 'Excellent weather, for once.']],
  gasp: [7, 0.45, ['Something pink took a bite.', 'That was close.']],
  bowled: [7, 0.3, ['He was run over. Politely.', 'He met a big paper ball.']],
  boom: [6, 0.1, ['There was a bomb.', 'Somebody dropped something.']],
  shatter: [5, 0.12, ['The rock lost.', 'Rock: 0. Head: 1.']],
  rescue: [5, 0.8, ['They made a friend.', 'Somebody was let out of a cage.']],
  smash: [5, 0.15, ['Ow.', 'Parts came off.']],
  snip: [5, 0.15, ['Scissors. Of course.', 'A quick haircut.']],
  bridge: [3, 1.1, ['Somebody was walked on.', 'A friend is a bridge.']],
  leap: [1, 0.3, ['There was some jumping.']],
};

export interface Panel {
  pic: HTMLCanvasElement;
  words: string;
}

export class Album {
  birth: Panel | null = null;
  moment: Panel | null = null;
  end: Panel | null = null;
  /** the last seconds, small, oldest first once it is over */
  loop: HTMLCanvasElement[] = [];
  private at = 0;
  private due = 0;
  private stop = 0;
  private best = 0;
  private wants: { t: number; put: (c: HTMLCanvasElement) => void; focus: 'who' | 'ground' | 'him' }[] = [];
  private on = false;
  private birthWords = '';

  constructor(private s: Screen, private game: WalkGame) {}

  start() {
    this.birth = this.moment = this.end = null;
    this.at = this.due = this.stop = this.best = 0;
    this.wants = [];
    this.on = true;
  }
  close() {
    this.on = false;
  }

  born(words: string, now: number) {
    this.birthWords = words;
    this.wants.push({ t: now + 1.05, focus: 'who', put: (pic) => (this.birth = { pic, words: this.birthWords }) });
  }

  event(e: SimEvent, now: number) {
    if (!this.on || this.stop) return;
    const m = MOMENTS[e.type === 'big' ? 'big:' + e.text : e.type];
    if (!m || m[0] < this.best) return;
    if (e.type === 'leap' && (e.v ?? 0) < 200) return;
    this.best = m[0];
    const words = m[2][Math.floor(Math.random() * m[2].length)];
    this.wants = this.wants.filter((w) => w.focus !== 'ground');
    this.wants.push({ t: now + m[1], focus: 'ground', put: (pic) => (this.moment = { pic, words }) });
  }

  /** He is gone: one more picture of how, then the loop is complete. */
  over(words: string, now: number, leaves: number, picture: number) {
    if (this.stop) return;
    this.wants = this.wants.filter((w) => w.focus !== 'ground');
    this.wants.push({ t: now + picture, focus: 'him', put: (pic) => (this.end = { pic, words }) });
    this.stop = now + leaves + 0.35;
  }

  /** After each painted frame. */
  frame(now: number) {
    if (!this.on) return;
    for (const w of this.wants) if (now >= w.t) w.put(this.shoot(SHOTS.w, SHOTS.h, w.focus, w.focus === 'him' ? 0.66 : 1));
    this.wants = this.wants.filter((w) => now < w.t);
    if (this.stop && now > this.stop && !this.wants.length) return void (this.on = false);
    if (now < this.due || (this.stop && now > this.stop)) return;
    this.due = now + 1 / SHOTS.fps;
    const k = this.at++ % SHOTS.frames;
    this.loop[k] ??= canvas(SHOTS.lw, SHOTS.lh);
    this.shoot(SHOTS.lw, SHOTS.lh, 'him', SHOTS.near, this.loop[k]);
  }

  /** The loop in order; however short the walk was. */
  film(): HTMLCanvasElement[] {
    const n = Math.min(this.at, SHOTS.frames);
    return Array.from({ length: n }, (_, k) => this.loop[(this.at - n + k) % SHOTS.frames]);
  }

  private shoot(w: number, h: number, focus: 'who' | 'ground' | 'him', wide: number, c = canvas(w, h)) {
    const s = this.s,
      g = c.getContext('2d')!;
    const W = Math.min(s.w, s.h) * wide,
      H = (W * h) / w;
    const him = this.game.himAt(),
      ground = this.game.groundAt();
    let cx = s.w > s.h ? him.x : s.w / 2,
      cy = ground + H * 0.12 - H / 2;
    if (focus === 'him') (cx = him.x), (cy = Math.min(him.y - H * 0.02, ground + H * 0.2 - H / 2));
    const x = Math.max(0, Math.min(s.w - W, cx - W / 2)),
      y = Math.max(0, Math.min(s.h - H, cy - H / 2));
    for (const [src, k] of [[s.back, s.back.width / s.w], [s.canvas, s.canvas.width / s.w]] as const) g.drawImage(src, x * k, y * k, W * k, H * k, 0, 0, w, h);
    return c;
  }

  // ------------------------------------------------------------------- the comic strip

  strip(t: { title: string; big: string; sub: string; site: string }): HTMLCanvasElement | null {
    const A = this.birth,
      Z = this.end;
    if (!A || !Z) return null;
    const c = canvas(1080, 1350),
      g = c.getContext('2d')!;
    g.fillStyle = '#FFFDF6';
    g.fillRect(0, 0, 1080, 1350);
    g.lineJoin = g.lineCap = 'round';
    const frame = (x: number, y: number, w: number, h: number, seed: number) => {
      const j = (k: number) => Math.sin(seed * 12.9 + k * 7.7) * 5;
      g.beginPath();
      g.moveTo(x + j(1), y + j(2));
      g.lineTo(x + w + j(3), y + j(4));
      g.lineTo(x + w + j(5), y + h + j(6));
      g.lineTo(x + j(7), y + h + j(8));
      g.closePath();
    };
    const panel = (p: Panel, x: number, y: number, w: number, h: number, seed: number) => {
      const sw = p.pic.width,
        sh = p.pic.height;
      const k = Math.max(w / sw, h / sh);
      g.save();
      frame(x, y, w, h, seed);
      g.clip();
      g.drawImage(p.pic, x + (w - sw * k) / 2, y + (h - sh * k) * 0.55, sw * k, sh * k);
      g.restore();
      frame(x, y, w, h, seed);
      g.strokeStyle = INK;
      g.lineWidth = 9;
      g.stroke();
      // the words, on a slip of paper stuck over the corner
      g.font = '40px "Patrick Hand", sans-serif';
      const lines = wrap(g, p.words, w - 76);
      const bw = Math.max(...lines.map((l) => g.measureText(l).width)) + 36,
        bh = lines.length * 44 + 18;
      g.save();
      g.translate(x + 12, y + 12);
      g.rotate((seed % 2 ? -1 : 1) * 0.014);
      g.fillStyle = '#FFFFFF';
      g.lineWidth = 6;
      g.beginPath();
      g.roundRect(0, 0, bw, bh, 8);
      g.fill();
      g.stroke();
      g.fillStyle = INK;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      lines.forEach((l, i) => g.fillText(l, 18, 31 + i * 44));
      g.restore();
    };
    const L = 40,
      W = 1000,
      G = 24;
    if (this.moment) {
      panel(A, L, 40, W, 560, 1);
      panel(this.moment, L, 40 + 560 + G, (W - G) / 2, 500, 2);
      panel(Z, L + (W + G) / 2, 40 + 560 + G, (W - G) / 2, 500, 3);
    } else {
      panel(A, L, 40, W, 530, 1);
      panel(Z, L, 40 + 530 + G, W, 530, 3);
    }
    g.fillStyle = INK;
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.font = '118px "Gochi Hand", cursive';
    g.fillText(t.big, L + 4, 1262);
    const bw = g.measureText(t.big).width;
    g.font = '36px "Patrick Hand", sans-serif';
    g.fillText(fitText(g, t.sub, 560), L + 8, 1312);
    g.textAlign = 'right';
    g.fillStyle = '#F2C230';
    g.font = '88px "Gochi Hand", cursive';
    const nw = g.measureText(t.title).width;
    if (bw + nw < 900) {
      g.save();
      g.translate(L + W - nw / 2, 1236);
      g.rotate(-0.03);
      g.beginPath();
      g.roundRect(-nw / 2 - 24, -52, nw + 44, 84, 14);
      g.fill();
      g.restore();
    }
    g.fillStyle = INK;
    g.fillText(t.title, L + W, 1256);
    g.font = '36px "Patrick Hand", sans-serif';
    g.fillText(t.site, L + W, 1312);
    return c;
  }
}

function wrap(g: CanvasRenderingContext2D, s: string, max: number): string[] {
  const out: string[] = [];
  let l = '';
  for (const w of s.split(' ')) {
    const q = l ? l + ' ' + w : w;
    if (l && g.measureText(q).width > max) out.push(l), (l = w);
    else l = q;
  }
  return [...out, l];
}
function fitText(g: CanvasRenderingContext2D, s: string, max: number): string {
  while (s.length > 4 && g.measureText(s).width > max) s = s.slice(0, -2) + '…';
  return s;
}
