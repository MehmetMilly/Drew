import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { BEATS, lay, OPENINGS, startWalk } from '../src/sim/walk';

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
});
