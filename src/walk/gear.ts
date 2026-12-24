// The quick scribble in the middle of a dare: the moment to draw it, and the sword, hat or rock it
// turns into. It is the player's own line, so it is alive too: it has eyes, and an opinion.
import type { Gear } from '../sim/duel';
import type { World } from '../sim/world';
import { crayon } from '../render/crayons';
import { LOOK, PEN } from '../tuning';

type Ctx = CanvasRenderingContext2D;
type Pt = { x: number; y: number };
const INK = '#1B1B1F';
const TAU = Math.PI * 2;

export interface Head {
  x: number;
  y: number;
  r: number;
  /** the top of whoever it is, above the head */
  top: number;
}

export function drawGear(g: Ctx, w: World, G: Gear, color: number, h: Head, t: number) {
  const c = crayon(color);
  const age = w.t - G.at;
  const pop = age < 0.22 ? 0.4 + 0.75 * Math.sin((age / 0.22) * Math.PI * 0.6) : 1;
  const foe = w.creatures[w.duel!.foe];
  const me = w.creatures[G.owner];
  if (!me) return;
  const dir = foe && w.centroid(foe).x < w.centroid(me).x ? -1 : 1;
  g.save();
  let eyes: Pt = { x: 0, y: 0 },
    er = 7,
    thin = 1;
  if (G.kind === 'rock') {
    g.translate(G.x, G.y);
    g.rotate(G.spin);
    er = G.size * 0.24;
  } else if (!me.alive || me.isPiece) return g.restore();
  else if (G.kind === 'hat') {
    if (!G.uses) return g.restore();
    const k = Math.max(0.35, Math.min(1.6, (h.r * 2.1) / Math.max(20, G.size)));
    thin = 0.85 / k;
    const bounce = Math.abs(Math.sin(t * 5)) * 3;
    g.translate(h.x, h.top + 13 - bounce);
    g.rotate(Math.sin(t * 5) * 0.06);
    g.scale(k, k);
    er = 7 / k;
    let top = 0;
    for (const s of G.strokes) for (const p of s) top = Math.min(top, p.y);
    eyes = { x: 0, y: top * 0.5 };
  } else {
    if (!G.uses) return g.restore();
    // held out in front; it swings when its owner runs in
    const f = w.duel!.fighters.get(me.id);
    const wave = f?.move === 'windup' ? -1.5 : f?.move === 'charge' ? 0.12 : -0.7 + Math.sin(t * 7) * 0.12;
    const s = me.stats;
    const P = w.centroid(me);
    g.translate(P.x + dir * s.w * 0.36, P.y - 4);
    g.scale(dir, 1);
    g.rotate(wave);
    const mid = G.strokes[0][Math.floor(G.strokes[0].length * 0.78)] ?? { x: G.size * 0.8, y: 0 };
    eyes = { x: mid.x, y: mid.y - 3 };
    er = 6;
  }
  g.scale(pop, pop);
  g.lineCap = g.lineJoin = 'round';
  const path = new Path2D();
  for (const s of G.strokes) s.forEach((p, k) => (k ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
  const fat = PEN.maxWidth * (G.kind === 'sword' ? 1.7 : G.kind === 'rock' ? 0.9 : 0.75) * thin;
  g.strokeStyle = LOOK.edgeColor;
  g.lineWidth = fat + 13 * thin;
  g.stroke(path);
  if (G.kind !== 'sword') {
    g.fillStyle = c.fill;
    g.fill(path);
  }
  g.strokeStyle = INK;
  g.lineWidth = fat + 4 * thin;
  g.stroke(path);
  if (G.kind !== 'hat') {
    g.strokeStyle = G.kind === 'rock' ? c.deep : c.fill;
    g.lineWidth = fat - (G.kind === 'rock' ? 2 : 3);
    g.stroke(path);
  }
  for (const s of [-1, 1]) {
    g.fillStyle = '#fff';
    g.strokeStyle = INK;
    g.lineWidth = Math.max(1.4, er * 0.3);
    g.beginPath();
    g.arc(eyes.x + s * er * 1.05, eyes.y, er, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(eyes.x + s * er * 1.05 + er * 0.3, eyes.y + er * 0.1, er * 0.48, 0, TAU);
    g.fill();
  }
  g.restore();
}

/** QUICK! and three small ideas, while the clock runs out round the edge. */
export function drawQuick(g: Ctx, x: number, y: number, k: number, u: number, left: number, drawing: boolean) {
  const inn = Math.min(1, u / 0.18);
  const s = k * (inn < 1 ? 1.7 - 0.7 * inn : 1);
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.globalAlpha = inn * Math.min(1, left * 5);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = g.lineCap = 'round';
  g.rotate(-0.04 + Math.sin(u * 9) * 0.012);
  g.font = '92px "Gochi Hand", cursive';
  g.strokeStyle = '#fff';
  g.lineWidth = 24;
  g.strokeText('QUICK!', 0, 0);
  g.fillStyle = INK;
  g.fillText('QUICK!', 0, 0);
  // the time that is left, as a line that burns down
  g.strokeStyle = '#fff';
  g.lineWidth = 17;
  g.beginPath();
  g.moveTo(-150, 62);
  g.lineTo(150, 62);
  g.stroke();
  g.strokeStyle = INK;
  g.lineWidth = 8;
  g.beginPath();
  g.moveTo(-150, 62);
  g.lineTo(-150 + 300 * Math.max(0, left), 62);
  g.stroke();
  if (!drawing) {
    g.font = '30px "Gochi Hand", cursive';
    const ideas: [string, (g: Ctx) => void][] = [
      ['sword', (q) => (q.moveTo(-26, 20), q.lineTo(26, -20))],
      ['hat', (q) => (q.moveTo(-26, 16), q.quadraticCurveTo(-20, -24, 2, -22), q.quadraticCurveTo(26, -20, 26, 16), q.lineTo(-26, 16))],
      ['rock', (q) => { for (let i = 0; i <= 60; i++) q.lineTo(Math.cos(i * 0.36) * (3 + i * 0.42), Math.sin(i * 0.36) * (3 + i * 0.38)); }],
    ];
    ideas.forEach(([name, f], i) => {
      g.save();
      g.translate((i - 1) * 152, 134 + Math.sin(u * 6 + i) * 3);
      g.scale(1.35, 1.35);
      for (const [col, lw] of [['#fff', 14], ['#5E9FDC', 6]] as const) {
        g.strokeStyle = col;
        g.lineWidth = lw;
        g.lineWidth = name === 'rock' ? lw * 0.62 : lw;
        g.setLineDash(name === 'rock' ? [] : [1, 11]);
        g.beginPath();
        f(g);
        g.stroke();
      }
      g.setLineDash([]);
      g.strokeStyle = '#fff';
      g.lineWidth = 9;
      g.strokeText(name, 0, 46);
      g.fillStyle = INK;
      g.fillText(name, 0, 46);
      g.restore();
    });
  }
  g.restore();
}
