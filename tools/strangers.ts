// Writes src/walk/strangers.ts: the doodles found in cages on the walk, picked by eye from
// tests/fixtures/doodles.json (Quick, Draw!, CC BY 4.0). `npx tsx tools/strangers.ts`
import { writeFileSync } from 'node:fs';
import { doodle } from './walkbot';
import { strokesText } from '../src/walk/codec';

const PICKS: [string, number, string, number, number?][] = [
  // thing, which one, name, crayon, scale
  ['elephant', 3, 'Big Susan', 3], ['fish', 4, 'Tony', 4], ['flower', 1, 'Petra', 1], ['frog', 6, 'Mr. Legs', 6], ['giraffe', 1, 'Up There', 0],
  ['hedgehog', 4, 'Pins', 9], ['horse', 0, 'Sandra', 0], ['horse', 3, 'Mrs. Pike', 3], ['house', 10, 'Number 9', 10], ['ice cream', 8, 'Drip', 8],
  ['lion', 0, 'Roy', 0], ['lion', 2, 'Hairy Ian', 2], ['lion', 3, 'Oneye', 3], ['mushroom', 0, 'Lampy', 5], ['octopus', 1, 'Eightfold', 1],
  ['octopus', 9, 'Dangles', 9], ['owl', 5, 'Hoo', 5], ['owl', 10, 'Professor', 10], ['penguin', 1, 'Gravy', 7], ['penguin', 8, 'Waddles', 8],
  ['pig', 3, 'Truffle', 3], ['pig', 10, 'Sir Ham', 10], ['rabbit', 5, 'Bun', 5], ['rabbit', 9, 'Ears', 9], ['sailboat', 6, 'The Admiral', 6],
  ['snake', 8, 'Ess', 8], ['snowman', 1, 'Stack', 11], ['spider', 3, 'Tickles', 3], ['sun', 9, 'Sunny Jim', 0], ['teddy-bear', 9, 'Teddy Maybe', 9],
  ['teddy-bear', 1, 'Hugs', 1], ['tree', 7, 'Woody Legs', 10], ['umbrella', 8, 'Brolly', 8], ['whale', 8, 'Long Dave', 8],
];

const rows = PICKS.map(([thing, k, name, color]) => {
  const d = doodle(thing, k, 1);
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const s of d) for (const p of s) (x0 = Math.min(x0, p.x)), (x1 = Math.max(x1, p.x)), (y0 = Math.min(y0, p.y)), (y1 = Math.max(y1, p.y));
  const z = 165 / Math.max(x1 - x0, y1 - y0);
  const home = d.map((s) => s.map((p) => ({ x: (p.x - (x0 + x1) / 2) * z, y: (p.y - y1) * z })));
  return `  ['${thing}', '${name}', ${color}, '${strokesText(home, 2, 1.2)}'],`;
});
writeFileSync(
  new URL('../src/walk/strangers.ts', import.meta.url),
  `// Made by tools/strangers.ts: do not edit. Drawings from Google's Quick, Draw! dataset (CC BY 4.0).
import type { Doodle } from './store';

const LIST: [string, string, number, string][] = [
${rows.join('\n')}
];

let made: Doodle[] | null = null;
/** People found in cages along the way; once freed they live at Home. */
export function strangers(): Doodle[] {
  return (made ??= LIST.map(([label, name, color, ink], k) => ({ id: 'stranger' + k, name, ink, color, label, p: 0.9, born: '', walks: 0, metres: 0, scars: [], from: 'a cage' })));
}
`,
);
console.log(rows.length, 'strangers');
