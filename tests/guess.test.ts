// The doodle guesser on real held-out doodles (Quick, Draw! simplified strokes, CC BY 4.0, Google
// Creative Lab; none of these was trained on) and on a shaky hand-made stick figure.
import { describe, it, expect } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import { createGuesser, guess } from '../src/guess/model';
import { LABELS } from '../src/guess/labels';
import { N, raster } from '../src/guess/raster';
import { mulberry32 } from '../src/sim/rng';

// Strokes split by "|", points "x,y".
const DOODLES: Record<string, string> = {
  house: '2,230 112,229 154,225 135,132 133,82 16,84 13,87 12,111 0,178 1,254|17,84 24,78 53,29 75,0 113,41 129,80|57,111 59,144 92,144',
  fish: '223,18 214,44 200,65 156,118 123,143 111,147 77,148 40,140 25,134 18,128 13,119 0,70 6,24 18,5 42,0 120,28 161,48 255,105 250,78 228,18',
  sun: '116,17 102,27 89,42 77,57 65,81 62,95 64,111 75,137 112,142 187,128 208,101 209,85 170,51 156,43 127,39 111,30|47,0 47,0|47,0 66,14|46,81 9,102 0,101|83,140 83,191|182,167 218,197|232,143 255,142',
  star: '20,167 83,67 121,22 149,0 173,102 184,133 203,168 232,205 188,172 120,132 0,72 167,52 250,51 255,54 219,66 70,129 14,159 7,165',
  envelope: '4,6 197,4 239,0 243,5 250,43 255,145 209,141 82,141 27,146 14,126 8,108 2,62 0,6|0,9 86,68 156,98 217,21 237,2',
  ladder: '79,0 73,8 58,58 0,251 4,255 10,252 26,199 50,149 80,55 91,8 76,6|143,15 137,64 110,152 103,186 84,233 84,238 88,241 100,240 101,222 118,190 134,108 156,55 156,33 152,26 142,18|83,28 149,33 154,35 140,41|78,58 103,73 136,77|34,114 48,121|59,120 65,127 103,129|31,201 129,201',
  apple: '113,73 88,54 69,54 38,70 27,80 3,123 0,149 3,161 24,200 68,235 106,247 132,244|98,63 98,18 103,13 129,0 147,1 136,17 122,68|122,68 136,61 186,61 213,83 224,116 217,149 206,175 190,203 168,223 111,255',
  cat: '73,36 78,0 104,20 139,20 155,23 187,3 188,32|72,37 70,64 76,75 96,90 132,104 173,85 181,73 187,56 187,39|91,45 92,44|170,46 166,45|126,56 135,54 127,53|131,59 130,67 122,76 112,78 109,76|133,60 138,71 152,73|159,66 179,56 255,48|178,64 230,76|77,58 27,57 0,64|85,71 85,71',
  flower: '102,255 104,104|116,32 77,37 70,41 65,55 65,77 69,86 85,95 107,96 122,86 125,68 118,46 112,35 106,33|78,93 66,100 50,100 37,95 29,87 27,76 43,76 44,82 36,86 28,85 16,77 3,59 0,44 8,34 31,36 31,18 38,10 71,7 83,0 119,0 126,3 127,12 153,14 160,29 161,36 151,59 118,79 104,93',
  bicycle: '22,69 8,76 0,94 1,114 11,130 31,141 57,142 69,139 84,125 88,107 78,88 49,68 26,65|228,74 215,69 200,71 185,83 177,99 178,120 194,137 205,141 220,141 243,125 254,102 255,91 255,83 245,75|193,105 157,97 64,101|82,100 85,93 121,42 184,100|124,35 58,42|118,37 154,41 211,37 219,0',
  eyeglasses: '55,150 12,152 3,164 1,175 7,181 50,183 65,172 65,160 57,157|113,157 109,157 105,165 102,173 104,185 125,188 151,186 157,182 155,170 114,157|100,163 63,166|0,153 5,115 28,37 34,0|155,156 155,163 184,106 255,2',
  umbrella: '96,7 66,15 45,35 10,96 0,140 8,141 124,110 222,71 215,47 207,37 153,7 137,2 93,0 76,8|117,112 127,143 181,254 205,251 225,240 238,223 236,207',
};

const parse = (s: string) =>
  s.split('|').map((stroke) =>
    stroke.split(' ').map((p) => {
      const [x, y] = p.split(',').map(Number);
      return { x, y };
    }),
  );

const WEIGHTS = new URL('../src/guess/model.bin', import.meta.url);
const bytes = readFileSync(WEIGHTS);
const model = createGuesser(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer);

/** A stick figure as a finger draws it: many points, none quite on the line. */
function stickFigure() {
  const r = mulberry32(3);
  const pen = (...corners: number[][]) =>
    corners.slice(1).flatMap(([bx, by], i) => {
      const [ax, ay] = corners[i];
      return Array.from({ length: 20 }, (_, k) => ({
        x: ax + ((bx - ax) * k) / 20 + r() * 4,
        y: ay + ((by - ay) * k) / 20 + r() * 4,
      }));
    });
  const head = Array.from({ length: 17 }, (_, i) => [200 + 40 * Math.sin((i / 16) * 6.4), 100 - 40 * Math.cos((i / 16) * 6.4)]);
  return [pen(...head), pen([200, 140], [200, 280]), pen([130, 190], [200, 170], [270, 190]), pen([150, 370], [200, 280], [250, 370])];
}

describe('guesser', () => {
  it.each(Object.entries(DOODLES))('puts %s in its top three', (name, data) => {
    expect(model(parse(data), 3).map((g) => g.label)).toContain(name);
  });

  it('knows a stick figure', () => {
    expect(model(stickFigure(), 1)[0].label).toBe('stick figure');
  });

  it('answers the same every time, wherever and however big the drawing is', () => {
    const cat = parse(DOODLES.cat);
    const first = model(cat);
    model(parse(DOODLES.house)); // shared buffers must not leak between calls
    expect(model(cat)).toEqual(first);
    const moved = cat.map((s) => s.map((p) => ({ x: p.x * 3 + 500, y: p.y * 3 - 40 })));
    expect(model(moved)[0].label).toBe(first[0].label);
    expect(model(moved)[0].p).toBeCloseTo(first[0].p, 4);
  });

  it('gives k probabilities, best first, over every class', () => {
    const all = model(stickFigure(), LABELS.length);
    expect(all).toHaveLength(LABELS.length);
    expect(all.reduce((sum, g) => sum + g.p, 0)).toBeCloseTo(1, 6);
    expect(all[0].p).toBeGreaterThanOrEqual(all[1].p);
    expect(model(stickFigure())).toHaveLength(5);
  });

  it('says nothing about no ink, or before the weights are loaded', () => {
    expect(model([])).toEqual([]);
    expect(model([[]])).toEqual([]);
    expect(guess(stickFigure())).toEqual([]);
    expect(model([[{ x: 4, y: 4 }]])).toHaveLength(5); // a dot still gets a guess
  });

  it('draws into a small image and ships small weights', () => {
    const img = raster([[{ x: 0, y: 0 }, { x: 100, y: 0 }]]);
    expect(img).toHaveLength(N * N);
    expect(Math.max(...img)).toBeGreaterThan(0.9);
    expect(statSync(WEIGHTS).size).toBeLessThanOrEqual(350 * 1024);
  });
});
