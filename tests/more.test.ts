// The big surprises of a walk, the quick scribble in a dare, and the places to live at Home.
import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { startWalk } from '../src/sim/walk';
import { BIGS } from '../src/sim/big';
import { arm, gearKind, startDuel } from '../src/sim/duel';
import { hillY, perch, settle, startHome } from '../src/sim/home';
import { DUEL, HOME, WALK, WORLD } from '../src/tuning';

type Pt = { x: number; y: number; t?: number };
const ring = (x: number, y: number, r: number): Pt[] => Array.from({ length: 33 }, (_, k) => ({ x: x + r * Math.cos((k / 32) * Math.PI * 2), y: y + r * Math.sin((k / 32) * Math.PI * 2), t: k * 0.02 }));
const line = (x0: number, y0: number, x1: number, y1: number, n = 16): Pt[] => Array.from({ length: n + 1 }, (_, k) => ({ x: x0 + ((x1 - x0) * k) / n, y: y0 + ((y1 - y0) * k) / n, t: k * 0.02 }));
const dog = (x: number, k = 1, y: number = WALK.startY): Pt[][] => [ring(x, y - 95 * k, 45 * k), line(x - 25 * k, y - 55 * k, x - 32 * k, y - 8), line(x + 25 * k, y - 55 * k, x + 32 * k, y - 8)];
const hashOf = (w: World) => {
  let h = 7;
  for (let i = 0; i < w.P.n; i++) h = (Math.imul(h, 31) + Math.round(w.P.x[i] * 1000) + Math.round(w.P.y[i] * 1000)) | 0;
  return h;
};

describe('big surprises', () => {
  const run = (kind: (typeof BIGS)[number]) => {
    const w = new World({ floor: false, wide: 3200, seed: 4 });
    startWalk(w, { seed: 4, bigs: [kind], friends: [] });
    w.addStrokes(dog(60, 1.3));
    w.walk!.bigNext = 0;
    w.walk!.eraser.awakeAt = 0;
    w.walk!.eraser.x = -2600;
    const seen: string[] = [];
    for (let k = 0; k < 60 * 26; k++) w.step();
    for (const e of w.events) if (['big', 'bigEnd', 'swat', 'choo'].includes(e.type)) seen.push(e.type);
    return { w, seen, hash: hashOf(w) };
  };
  for (const kind of BIGS)
    it(`${kind}: comes, goes, leaves the world as it was, and is the same every time`, () => {
      const a = run(kind);
      expect(a.seen[0]).toBe('big');
      expect(a.seen).toContain('bigEnd');
      expect(a.w.gravity).toBe(WORLD.gravity);
      expect(Number.isFinite(a.w.P.x[0])).toBe(true);
      expect(run(kind).hash).toBe(a.hash);
    });
});

describe('the quick scribble', () => {
  it('a stick is a sword, a ring is a hat, a knot is a rock', () => {
    expect(gearKind([line(0, 0, 120, -80)])).toBe('sword');
    expect(gearKind([ring(0, 0, 40)])).toBe('hat');
    expect(gearKind([Array.from({ length: 80 }, (_, k) => ({ x: Math.cos(k * 0.6) * (5 + k * 0.4), y: Math.sin(k * 0.6) * (5 + k * 0.4) }))])).toBe('rock');
  });
  it('arms the player once the bell has gone, and never before', () => {
    const w = new World({ floor: false, wide: 3200, seed: 3 });
    startDuel(w, { seed: 9, foe: { name: 'foe', strokes: dog(0, 1, 0), color: 1 } });
    for (let k = 0; k < 30; k++) w.step();
    w.addStrokes(dog(-150), 0, 0);
    expect(arm(w, [line(0, 0, 90, -60)])).toBe(null);
    for (let k = 0; k < 60 * 6 && w.duel!.phase !== 'fight'; k++) w.step();
    expect(arm(w, [line(0, 0, 90, -60)])).toBe('sword');
    expect(w.duel!.gear!.uses).toBe(DUEL.gearUses.sword);
    for (let k = 0; k < 60 * 40 && w.duel!.phase !== 'over'; k++) w.step();
    expect(w.duel!.phase).toBe('over');
  });
});

describe('Home', () => {
  const home = () => {
    const w = new World({ floor: false, wide: 2000, seed: 5 });
    startHome(w, { seed: 5, width: 1000, night: false, roof: HOME.roof[1] });
    return w;
  };
  const low = (w: World, k: number) => Math.max(...w.creatures[k].ids.map((i) => w.P.y[i]));
  it('those on the hill, the roof and the line stay there', () => {
    const w = home();
    const put = (x: number, y: number, k: number) => w.addStrokes(dog(x, k, y), 0, 0, true)[0];
    const front = put(400, WALK.startY, 0.9),
      hill = put(640, hillY(640), 1),
      roof = put(0, WALK.startY - HOME.roof[1], 0.6);
    const lx = (w.home!.line.x0 + w.home!.line.x1) / 2;
    const dry = put(lx, hillY(lx) - 40, 0.7);
    perch(w, hill, 'hill');
    perch(w, roof, 'roof');
    perch(w, dry, 'line');
    for (let k = 0; k < 60 * 20; k++) w.step();
    const c = (q: typeof front) => w.centroid(q);
    expect(low(w, w.creatures.indexOf(front))).toBeGreaterThan(WALK.startY - 45);
    expect(Math.abs(low(w, w.creatures.indexOf(hill)) - hillY(c(hill).x))).toBeLessThan(45);
    expect(Math.abs(c(roof).x)).toBeLessThan(60);
    expect(low(w, w.creatures.indexOf(roof))).toBeLessThan(WALK.startY - HOME.roof[1] + 25);
    expect(c(dry).x).toBeGreaterThan(w.home!.line.x0);
    expect(c(dry).x).toBeLessThan(w.home!.line.x1);
    expect(c(dry).y).toBeLessThan(hillY(lx));
  });
  it('somebody let go of over the line is pegged to it; thrown, they come down in front', () => {
    const w = home();
    const lx = (w.home!.line.x0 + w.home!.line.x1) / 2;
    const cr = w.addStrokes(dog(lx, 0.7, hillY(lx) - WALK.startY + WALK.startY - 60), 0, 0, true)[0];
    expect(settle(w, cr, true)).toBe(null);
    expect(['line', 'hill']).toContain(settle(w, cr, false));
  });
});

describe('what is kept of a drawing', () => {
  it('keeps the eyes and the mouth the player drew, so the face is the same at Home', () => {
    const w = new World({ floor: false });
    const cr = w.addStrokes([ring(300, 500, 90), ring(270, 480, 9), ring(330, 480, 9), line(275, 530, 325, 530)])[0];
    expect(cr.strokes).toHaveLength(1);
    expect(cr.page).toHaveLength(4);
    const again = new World({ floor: false }).addStrokes(cr.page.map((s) => s.map((p, k) => ({ ...p, t: k * 0.01 }))), 0, 0, true)[0];
    expect(again.drawn?.eyes).toHaveLength(2);
    expect(again.drawn?.mouth).toBeTruthy();
  });
});

describe('coming off a ride', () => {
  it('never throws him back into the Eraser', () => {
    const w = new World({ floor: false, wide: 3200, seed: 4 });
    startWalk(w, { seed: 4, friends: [] });
    w.addStrokes(dog(60), 0, 2);
    for (let k = 0; k < 120 * 6 && w.guy!.ride < 0; k++) w.step();
    for (let k = 0; k < 240; k++) w.step();
    const g = w.guy!;
    expect(g.ride).toBeGreaterThanOrEqual(0);
    const x = w.P.x[g.hip];
    // his ride snaps: off he goes, backwards, at a silly speed
    g.ride = g.perch = -1;
    w.creatures.forEach((c) => (c.alive = false));
    for (const i of g.ids) w.P.px[i] = w.P.x[i] + 3000 * (WORLD.dt / WORLD.substeps);
    let back = 0;
    for (let k = 0; k < 120 && g.alive; k++) w.step(), (back = Math.max(back, x - w.P.x[g.hip]));
    expect(g.alive).toBe(true);
    expect(back).toBeLessThan(70);
  });
});
