// A doodle's picture for cards and books: the real creature, awake, painted once and kept.
import { World } from '../sim/world';
import { CreaturePainter } from '../render/creature';
import { makeCanvas } from '../render/materials';
import type { Mood } from '../render/face';
import type { Pt } from './codec';

let w: World | null = null;
let painter: CreaturePainter | null = null;
let used = 0;
const cache = new Map<string, HTMLCanvasElement>();

export interface Subject {
  strokes: Pt[][];
  color: number;
  scars?: [number, number][];
}

/** Paint `s` to fit a box of `size` css px, standing on its lower edge. */
export function portrait(key: string, s: Subject, size: number, mood: Mood = 'happy', dpr = Math.min(2.5, globalThis.devicePixelRatio || 1), most = 1.1): HTMLCanvasElement {
  const id = `${key}|${s.color}|${size}|${mood}|${s.scars?.length ?? 0}`;
  const hit = cache.get(id);
  if (hit) return copy(hit, size);
  if (!w || used++ > 60) (w = new World({ floor: false })), (painter = new CreaturePainter(w)), (used = 0);
  const c = makeCanvas(Math.round(size * dpr), Math.round(size * dpr)) as HTMLCanvasElement;
  const g = c.getContext('2d')!;
  const made = w.addStrokes(s.strokes.map((q) => q.map((p, k) => ({ x: 400 + p.x, y: 700 + p.y, t: k * 0.01 }))), 0, s.color, true);
  if (made.length) {
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const cr of made) {
      const b = painter!.extent(cr);
      (x0 = Math.min(x0, b.x0)), (x1 = Math.max(x1, b.x1)), (y0 = Math.min(y0, b.y0)), (y1 = Math.max(y1, b.y1));
    }
    const pad = 16;
    const k = Math.min(most, size / (x1 - x0 + pad * 2), size / (y1 - y0 + pad * 2));
    g.setTransform(k * dpr, 0, 0, k * dpr, (size / 2 - ((x0 + x1) / 2) * k) * dpr, (size - (y1 + pad * 0.7) * k) * dpr);
    if (s.scars?.length) painter!.patch(made[0], s.scars.map(([x, y]) => ({ x: 400 + x, y: 700 + y })));
    w.t += 20;
    for (const cr of made) {
      cr.turned = false;
      cr.face.surprise = cr.face.hurt = cr.face.fear = 0;
      cr.face.doubleBlink = false;
      cr.face.blinkT = 0;
      const L = painter!.look(cr);
      for (let q = 0; q < 60; q++) L.rig.step(0.03, mood);
      painter!.draw(g, cr, { alpha: 1, realT: 1, dt: 0, frame: 1, mood });
    }
    for (const cr of made) w.removeCreature(cr);
    w.events.length = 0;
  }
  if (cache.size > 220) cache.delete(cache.keys().next().value!);
  cache.set(id, c);
  return copy(c, size);
}

function copy(c: HTMLCanvasElement, size: number): HTMLCanvasElement {
  const o = document.createElement('canvas');
  o.width = c.width;
  o.height = c.height;
  o.style.width = o.style.height = size + 'px';
  o.getContext('2d')!.drawImage(c, 0, 0);
  return o;
}
