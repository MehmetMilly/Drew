// Dev only: real doodles brought to life in a grid, frozen at a chosen moment, for looking at
// how drawings are read and painted. /lab.html?cats=cat,dog&n=6&t=1.2&zoom=1&color=-1&mood=scared
import doodles from '../../tests/fixtures/doodles.json';
import { World } from '../sim/world';
import { CreaturePainter } from '../render/creature';
import { boilFrame } from '../render/boil';
import { CRAYONS } from '../render/crayons';
import type { Mood } from '../render/face';

const q = new URLSearchParams(location.search);
const cats = (q.get('cats') ?? 'cat,dog,face,house,spider,octopus').split(',');
const n = +(q.get('n') ?? 6),
  T = +(q.get('t') ?? 1.2),
  C = +(q.get('cell') ?? 260),
  from = +(q.get('from') ?? 0);
const cv = document.getElementById('c') as HTMLCanvasElement;
cv.width = n * C;
cv.height = cats.length * C;
const g = cv.getContext('2d')!;
const D = doodles as Record<string, number[][][]>;
g.fillStyle = q.get('bg') ?? '#dff0ea';
g.fillRect(0, 0, cv.width, cv.height);
cats.forEach((c, row) => {
  for (let k = 0; k < n; k++) {
    const d = D[c]?.[k + from];
    if (!d) continue;
    const w = new World({ seed: 1 });
    const strokes = d.map((s) => {
      const p = [];
      for (let i = 0; i < s.length; i += 2) p.push({ x: s[i] + 360, y: s[i + 1] + 1186, t: i * 0.02, p: 0.5 });
      return p;
    });
    w.addStrokes(strokes, 0, +(q.get('color') ?? -1) >= 0 ? +q.get('color')! : (row * 5 + k) % CRAYONS.length);
    const painter = new CreaturePainter(w);
    const off = document.createElement('canvas').getContext('2d')!;
    const mood = q.get('mood') as Mood | null;
    const moods: Mood[] = ['calm', 'happy', 'joy', 'love', 'proud', 'sleepy', 'worried', 'scared', 'determined', 'angry', 'strain', 'hurt', 'surprised', 'sad'];
    for (let t = 0; t < T; t += 1 / 60) {
      w.step();
      if (T - t < 0.8 || mood) for (const cr of w.creatures) if (cr.alive) painter.draw(off, cr, { alpha: 1, realT: t, dt: 1 / 60, frame: 0, mood: mood === ('all' as Mood) ? moods[(row * n + k) % moods.length] : mood ?? undefined });
    }
    g.save();
    g.beginPath();
    g.rect(k * C, row * C, C, C);
    g.clip();
    g.translate(k * C + C / 2, row * C + C - 18);
    const z = (C / 300) * +(q.get('zoom') ?? 1);
    g.scale(z, z);
    g.translate(-360, -1190);
    g.fillStyle = '#1B1B1F';
    g.fillRect(0, 1190, 720, 90);
    for (const cr of w.creatures) if (cr.alive) painter.draw(g, cr, { alpha: 1, realT: T, dt: 1 / 60, frame: boilFrame(T), mood: mood === ('all' as Mood) ? moods[(row * n + k) % moods.length] : mood ?? undefined });
    g.restore();
    g.fillStyle = 'rgba(0,0,0,.4)';
    g.font = '11px sans-serif';
    g.fillText(`${c} ${k}`, k * C + 4, row * C + 12);
  }
});
document.title = 'ready';
