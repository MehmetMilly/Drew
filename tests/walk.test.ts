import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { BEATS, lay, metres, OPENINGS, reachOver, startWalk } from '../src/sim/walk';
import { WALK } from '../src/tuning';

const friend = { name: 'a', strokes: [[{ x: 0, y: 0 }, { x: 40, y: -40 }]], color: 1 };

describe('the walk', () => {
  // a walk that can't be laid out never starts: the player is left looking at a scribble
  it('can be laid from every opening, with and without friends to find', () => {
    for (const opening of [undefined, ...OPENINGS])
      for (const friends of [[], [friend]])
        for (let seed = 1; seed <= 120; seed++) {
          const w = new World({ floor: false, wide: 3200, seed });
          startWalk(w, { seed: seed * 7919, friends, opening: opening?.slice() });
          lay(w, 9000);
          expect(w.walk!.genX).toBeGreaterThanOrEqual(9000);
          expect(w.walk!.hurdles.length).toBeGreaterThan(5);
        }
  });

  it('meets every kind of trouble sooner or later', () => {
    const met = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const w = new World({ floor: false, wide: 3200, seed });
      startWalk(w, { seed, friends: [friend] });
      lay(w, 30000);
      for (const h of w.walk!.hurdles) met.add(h.kind);
    }
    expect([...met].sort()).toEqual(BEATS.map((b) => b.kind).sort());
  });

  type Pt = { x: number; y: number; t?: number };
  const ring = (x: number, y: number, r: number): Pt[] => Array.from({ length: 33 }, (_, k) => ({ x: x + r * Math.cos((k / 32) * Math.PI * 2), y: y + r * Math.sin((k / 32) * Math.PI * 2), t: k * 0.02 }));
  const line = (x0: number, y0: number, x1: number, y1: number, n = 16): Pt[] => Array.from({ length: n + 1 }, (_, k) => ({ x: x0 + ((x1 - x0) * k) / n, y: y0 + ((y1 - y0) * k) / n, t: k * 0.02 }));
  const dog = (x: number, k = 1): Pt[][] => [ring(x, WALK.startY - 95 * k, 45 * k), line(x - 25 * k, WALK.startY - 55 * k, x - 32 * k, WALK.startY - 8), line(x + 25 * k, WALK.startY - 55 * k, x + 32 * k, WALK.startY - 8)];
  const go = (opening?: Parameters<typeof startWalk>[1]['opening'], seed = 3) => {
    const w = new World({ floor: false, wide: 3200, seed });
    startWalk(w, { seed, opening });
    return w;
  };

  it('a whole somebody drawn on top of somebody is born as itself; a leg is a leg', () => {
    const w = go();
    expect(w.addStrokes(dog(60)).length).toBe(1);
    for (let k = 0; k < 90; k++) w.step();
    const x = w.centroid(w.creatures[0]).x;
    expect(w.addStrokes(dog(x + 70, 0.8)).length).toBe(1); // touches, but is its own dog
    const n = w.creatures.filter((c) => c.alive).length;
    const c = w.centroid(w.creatures[0]);
    w.addStrokes([line(c.x - 20, c.y, c.x - 120, c.y - 60)]);
    expect(w.creatures.filter((q) => q.alive).length).toBe(n); // an arm for somebody
  });

  it('small friends ride along', () => {
    const w = go();
    w.addStrokes(dog(60, 1.5));
    for (let k = 0; k < 60; k++) w.step();
    w.addStrokes(dog(w.centroid(w.creatures[0]).x - 60, 0.6));
    for (let k = 0; k < 260; k++) w.step();
    expect(w.creatures[1].aboard?.on).toBe(0);
  });

  it('nobody standing where a bridge lands is thrown into the sky, whatever they are stuck at', () => {
    for (const kind of ['hole', 'cliff'] as const)
      for (let seed = 1; seed <= 6; seed++) {
        const w = go([kind === 'hole' ? 'pond' : 'cliff'], seed);
        w.addStrokes(dog(60));
        for (let k = 0; k < 1500 && !w.walk!.stuck; k++) w.step();
        const h = w.walk!.stuck!;
        expect(h).toBeTruthy();
        const y0 = w.centroid(w.creatures[0]).y;
        // right over their heads, as people do when they are already at the wall
        w.addStrokes([line(h.x0 - 130, h.y0 - 10, h.x1 + 50, h.y1 - 10)]);
        const m = metres(w);
        let top = 0;
        for (let k = 0; k < 420; k++) {
          w.step();
          if (w.creatures[0].alive) top = Math.max(top, y0 - w.centroid(w.creatures[0]).y);
        }
        expect(top).toBeLessThan(h.y0 - h.y1 + 260);
        expect(metres(w)).toBeGreaterThan(m + 5);
      }
  });

  it('a line that is nearly long enough reaches', () => {
    const w = go(['pond']);
    w.addStrokes(dog(60));
    for (let k = 0; k < 1500 && !w.walk!.stuck; k++) w.step();
    const h = w.walk!.stuck!;
    const s = reachOver(w, line(h.x0 + 40, h.y0 - 30, h.x1 - 30, h.y0 - 40));
    expect(s[0].x).toBeLessThan(h.x0);
    expect(s[s.length - 1].x).toBeGreaterThan(h.x1);
    const short = line(h.x0 + 40, h.y0 - 30, h.x0 + 90, h.y0 - 30);
    expect(reachOver(w, short)).toBe(short);
  });

  it('the crayon always grows back to one line while they are stuck', () => {
    const w = go(['pond']);
    w.addStrokes(dog(60));
    for (let k = 0; k < 1500 && !w.walk!.stuck; k++) w.step();
    w.walk!.ink = 0;
    const h = w.walk!.stuck!;
    for (let k = 0; k < 180; k++) w.step();
    expect(w.walk!.ink).toBeGreaterThan(h.x1 - h.x0 + 60);
  });
});
