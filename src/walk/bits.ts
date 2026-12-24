// Somebody to poke. Between two problems the roadside has a small resident every few seconds: a
// mole who marks your drawing out of ten, a snail with somewhere to be, a bell that says not to.
// They never touch anyone; a poke is worth a drop of crayon and a joke (design.md §11).
import type { World } from '../sim/world';
import { mulberry32 } from '../sim/rng';
import { BITS } from '../tuning';
import { shape } from './cottage';

type Ctx = CanvasRenderingContext2D;
type P2 = [number, number];
export type BitKind = 'mole' | 'snail' | 'bell' | 'flower' | 'bird' | 'mushroom';
const KINDS: BitKind[] = ['mole', 'snail', 'flower', 'bell', 'bird', 'mushroom'];
const INK = '#1B1B1F';

export interface Bit {
  kind: BitKind;
  id: number;
  x: number;
  y: number;
  /** when it noticed somebody, and when it was last poked; -1 not yet */
  seen: number;
  poked: number;
  pokes: number;
  mark: string;
}

/** what each says when it is noticed (the mole holds up a card instead) and when it is poked */
const SAYS: Record<BitKind, { see: string[]; poke: string[] }> = {
  mole: { see: [], poke: ['FINE. 9', 'I am a professional', 'bribes go in the hole', 'recount!'] },
  snail: { see: ['on your left', 'coming through', 'late late late'], poke: ["we're closed", 'nobody home', 'rude'] },
  bell: { see: [], poke: ['it SAID do not', 'can you read?', 'every time'] },
  flower: { see: ['ah... ah...'], poke: ['ACHOO!', 'ACHOO! ...sorry'] },
  bird: { see: ['nope', 'not my problem'], poke: ['NOPE NOPE', 'I was leaving anyway'] },
  mushroom: { see: [], poke: ['pffffft', 'excuse me', 'that was the mushroom'] },
};
const MARKS = ['7', '4', '9', '2½', '10', '6', '8', '3', '?', '11', '5-ish'];
const pick = <T>(a: readonly T[], r: number) => a[Math.min(a.length - 1, Math.floor(r * a.length))];

export class Bits {
  list: Bit[] = [];
  private r = mulberry32(1);
  private next = 0;
  private n = 0;
  private bag: BitKind[] = [];

  reset(seed: number, from: number) {
    this.r = mulberry32(seed * 131 + 17);
    this.list = [];
    this.next = from + BITS.first;
    this.bag = [];
  }

  /** Settle the next stretch of road, wherever there is nothing in the way. */
  lay(w: World) {
    const R = w.walk!;
    while (this.next < R.genX - 120) {
      const x = this.next;
      const y = w.land!.y(x);
      const clear = isFinite(y) && Math.abs(w.land!.y(x - 45) - y) < 16 && Math.abs(w.land!.y(x + 45) - y) < 16 && !R.hurdles.some((h) => x > h.x0 - BITS.clear && x < h.x1 + BITS.clear) && !R.signs.some((s) => Math.abs(s.x - x) < 70);
      if (!clear) {
        this.next += 30;
        continue;
      }
      if (!this.bag.length) this.bag = KINDS.slice().sort(() => this.r() - 0.5);
      this.list.push({ kind: this.bag.pop()!, id: this.n++, x, y, seen: -1, poked: -1, pokes: 0, mark: pick(MARKS, this.r()) });
      this.next += BITS.every + BITS.more * this.r();
    }
    while (this.list.length && this.list[0].x < R.far - 1600) this.list.shift();
  }

  /** Whoever comes near is noticed. Returns what is said about it, if anything. */
  notice(x: number, t: number): { bit: Bit; text: string } | null {
    for (const b of this.list) {
      if (b.seen >= 0 || Math.abs(b.x - x) > BITS.near) continue;
      b.seen = t;
      const s = SAYS[b.kind].see;
      if (s.length) return { bit: b, text: pick(s, Math.random()) };
    }
    return null;
  }

  /** The nearest one under the finger. */
  at(x: number, y: number): Bit | null {
    let best: Bit | null = null,
      bd: number = BITS.finger;
    for (const b of this.list) {
      const d = Math.hypot(b.x - x, b.y - (b.kind === 'bell' || b.kind === 'bird' ? 56 : 26) - y);
      if (d < bd) (bd = d), (best = b);
    }
    return best && !(best.kind === 'bird' && best.poked >= 0) ? best : null;
  }

  poke(b: Bit, t: number): string {
    b.poked = t;
    if (b.seen < 0) b.seen = t;
    if (b.kind === 'mole') b.mark = b.pokes ? pick(MARKS, Math.random()) : '9';
    return SAYS[b.kind].poke[Math.min(b.pokes++, SAYS[b.kind].poke.length - 1)];
  }

  draw(g: Ctx, x0: number, x1: number, t: number, frame: number) {
    for (const b of this.list) if (b.x > x0 - 90 && b.x < x1 + 90) one(g, b, t, frame);
  }
}

const ring = (x: number, y: number, r: number, ry = r, n = 12): P2[] => Array.from({ length: n }, (_, k) => [x + Math.cos((k / n) * Math.PI * 2) * r, y + Math.sin((k / n) * Math.PI * 2) * ry]);

function eyes(g: Ctx, x: number, y: number, r: number, gap: number, shut: boolean, look = 0.3) {
  g.lineWidth = 2.2;
  g.strokeStyle = INK;
  for (const s of [-1, 1]) {
    g.beginPath();
    if (shut) g.arc(x + s * gap, y - r * 0.3, r * 0.8, 0.3, Math.PI - 0.3);
    else g.arc(x + s * gap, y, r, 0, 7), (g.fillStyle = '#fff'), g.fill();
    g.stroke();
    if (shut) continue;
    g.fillStyle = INK;
    g.beginPath();
    g.arc(x + s * gap + r * look, y + r * 0.1, r * 0.5, 0, 7);
    g.fill();
  }
}

function one(g: Ctx, b: Bit, t: number, f: number) {
  const since = b.poked < 0 ? 99 : t - b.poked;
  const out = b.seen < 0 ? 0 : Math.min(1, (t - b.seen) / 0.22);
  const jolt = Math.exp(-since * 7) * Math.sin(since * 38);
  const key = 600 + b.id * 40;
  g.save();
  g.translate(b.x, b.y + 3);
  g.scale(1.22, 1.22);
  switch (b.kind) {
    case 'mole': {
      // up with a card; a poke and it ducks to think again
      const duck = since < 0.5 ? Math.abs(since - 0.25) / 0.25 : 1;
      const up = (out < 1 ? out * (1.5 - 0.5 * out) : 1) * duck;
      g.save();
      g.beginPath();
      g.rect(-60, -150, 120, 150);
      g.clip();
      g.translate(0, (1 - up) * 62);
      shape(g, [[14, -30], [21, -62]], null, f, key + 4, { open: true, lw: 4 });
      shape(g, [[3, -98], [47, -94], [44, -59], [1, -63]], '#FFFDF6', f, key + 8, { lw: 3.6 });
      g.fillStyle = INK;
      g.font = `${b.mark.length > 2 ? 21 : 32}px "Gochi Hand", cursive`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(b.mark, 24, -77);
      shape(g, [[-19, 6], [-20, -22], [-12, -38], [2, -42], [14, -36], [20, -20], [19, 6]], '#8F8494', f, key + 14, { lw: 4 });
      eyes(g, 1, -27, 5, 7, false, 0.35);
      g.fillStyle = '#FFA6B8';
      g.beginPath();
      g.ellipse(2, -17, 5, 3.6, 0, 0, 7);
      g.fill();
      g.stroke();
      g.restore();
      shape(g, [[-34, 6], [-22, -9], [-6, -4], [8, -10], [24, -6], [35, 6]], INK, f, key + 20, { lw: 3, edge: false });
      break;
    }
    case 'snail': {
      const hide = since < 2.2 ? 1 : 0;
      g.translate(Math.min(26, b.seen < 0 ? 0 : (t - b.seen) * 3) + jolt * 3, 0);
      if (!hide) {
        shape(g, [[-26, 0], [22, 0], [31, -20], [24, -27], [15, -20], [9, -9], [-14, -8]], '#F3E3C3', f, key, { lw: 3.6 });
        for (const s of [0, 7]) shape(g, [[23 + s, -25], [25 + s * 1.3, -37]], null, f, key + 8 + s, { open: true, lw: 3, edge: false });
        eyes(g, 29, -38, 4, 5, false, 0.4);
      }
      shape(g, ring(-3, -18, 18, 17), '#E2B08A', f, key + 20, { lw: 4 });
      g.beginPath();
      for (let k = 0; k < 24; k++) g.lineTo(-3 + Math.cos(k * 0.5) * (13 - k * 0.5), -18 + Math.sin(k * 0.5) * (13 - k * 0.5));
      g.lineWidth = 2.6;
      g.stroke();
      // a very small hat, for speed
      shape(g, [[-13, -35], [7, -35], [5, -38], [4, -49], [-10, -49], [-11, -38]], '#2B2B33', f, key + 30, { lw: 2.4 });
      break;
    }
    case 'bell': {
      shape(g, [[-14, 4], [-13, -72], [12, -72]], null, f, key, { open: true, lw: 5 });
      g.save();
      g.translate(4, -70);
      g.rotate(jolt * 0.9 + (since < 1.4 ? Math.sin(since * 30) * 0.5 * (1.4 - since) : Math.sin(t * 1.6 + b.id) * 0.05));
      shape(g, [[-4, 2], [4, 2], [9, 18], [14, 26], [-14, 26], [-9, 18]], '#EAD9B0', f, key + 8, { lw: 3.8 });
      g.fillStyle = INK;
      g.beginPath();
      g.arc(0, 30, 4.4, 0, 7);
      g.fill();
      g.restore();
      g.save();
      g.translate(-2, -16);
      g.rotate(-0.06);
      shape(g, [[-29, -15], [29, -15], [29, 12], [-29, 12]], '#FFFDF6', f, key + 16, { lw: 3.4 });
      g.fillStyle = INK;
      g.font = '18px "Gochi Hand", cursive';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('do NOT', 0, -1);
      g.restore();
      break;
    }
    case 'flower': {
      const wind = b.seen >= 0 && since > 3 ? 0.12 * Math.sin((t - b.seen) * 5) * Math.exp(-(t - b.seen)) : 0;
      g.rotate(Math.sin(t * 1.5 + b.id) * 0.05 + wind + jolt * 0.5);
      shape(g, [[0, 4], [3, -22], [0, -44]], null, f, key, { open: true, lw: 4.4 });
      shape(g, [[1, -16], [15, -27], [20, -18], [6, -11]], '#8CCF9C', f, key + 5, { lw: 3 });
      g.translate(0, -54);
      if (since < 0.4) g.scale(1.25, 0.8);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + 0.3;
        shape(g, ring(Math.cos(a) * 17, Math.sin(a) * 17, 10, 10, 9), '#FFC1D2', f, key + 9 + k, { lw: 3.2 });
      }
      shape(g, ring(0, 0, 14), '#FFF1D8', f, key + 20, { lw: 3.4, edge: false });
      eyes(g, 0, -2, 3.8, 5.4, since < 0.6, 0.3);
      g.beginPath();
      if (since < 0.6) g.arc(0, 6, 3.6, 0, 7), (g.fillStyle = INK), g.fill();
      else g.arc(0, 4, 3.6, 0.3, Math.PI - 0.3), g.stroke();
      break;
    }
    case 'bird': {
      shape(g, [[0, 4], [2, -46]], null, f, key, { open: true, lw: 6 });
      const fly = since < 9 ? since : 0;
      if (b.poked >= 0 && fly === 0) break;
      const flap = fly ? Math.sin(t * 38) : 0;
      g.translate(2 + fly * 190, -60 - fly * 150 - (fly ? 0 : Math.max(0, Math.sin(t * 2.2 + b.id)) * 2));
      shape(g, [[-17, 3], [-25, -5], [-11, -7], [-3, -15], [9, -15], [15, -7], [23, -4], [14, 1], [7, 11], [-8, 11]], '#BFD9EE', f, key + 6, { lw: 3.6 });
      shape(g, fly ? [[-9, -2], [6, -3], [-4, -24 * flap - 2]] : [[-10, -2], [5, -2], [-6, 7]], '#9DC3E2', f, key + 18, { lw: 3, edge: false });
      eyes(g, 9, -7, 3.2, 3.4, false, 0.3);
      break;
    }
    case 'mushroom': {
      const u = since < 1.3 ? 1 + 0.55 * Math.sin((since / 1.3) * Math.PI) * (since < 0.25 ? since / 0.25 : 1) : 1;
      g.scale(1 + (u - 1) * 0.8 - jolt * 0.1, 1 + (u - 1) * 0.5 + jolt * 0.14);
      shape(g, [[-10, 5], [-8, -24], [9, -24], [11, 5]], '#FFF6E4', f, key, { lw: 3.8 });
      eyes(g, 0, -12, 3.6, 5, since < 0.7, 0.3);
      shape(g, [[-30, -20], [-24, -40], [-6, -52], [12, -50], [27, -36], [31, -20], [0, -15]], '#C9B2FF', f, key + 8, { lw: 4.2 });
      g.fillStyle = '#FFFDF6';
      for (const [x, y, r] of [[-15, -31, 5], [3, -40, 6], [17, -28, 4]] as const) g.beginPath(), g.arc(x, y, r, 0, 7), g.fill();
      break;
    }
  }
  g.restore();
}
