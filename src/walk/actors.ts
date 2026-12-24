// What comes at the party on the walk: bombs from a paper plane, crumpled paper balls, scissors,
// rubber stamps, smudgers, caged doodles, and behind everyone, the Eraser.
import { DUEL, HAZ, WALK } from '../tuning';
import type { DuelRun } from '../sim/duel';
import type { Body, World } from '../sim/world';
import type { WalkRun } from '../sim/walk';
import { hashNoise } from '../sim/rng';
import { crayon } from '../render/crayons';
import type { View } from './scenery';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const INK = '#1B1B1F';
const RED = '#E23B2E';
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function eyes(g: Ctx, x: number, y: number, r: number, gap: number, look: [number, number], angry: number, lid = 0) {
  for (const s of [-1, 1]) {
    g.fillStyle = '#fff';
    g.strokeStyle = INK;
    g.lineWidth = Math.max(1.6, r * 0.24);
    g.beginPath();
    g.ellipse(x + s * gap, y, r * 0.95, r * 1.1, 0, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(x + s * gap + look[0] * r * 0.4, y + look[1] * r * 0.4, r * 0.45, 0, TAU);
    g.fill();
    if (lid > 0) {
      g.save();
      g.beginPath();
      g.ellipse(x + s * gap, y, r * 0.95, r * 1.1, 0, 0, TAU);
      g.clip();
      g.fillStyle = INK;
      g.fillRect(x + s * gap - r * 1.2, y - r * 1.3, r * 2.4, r * 2.4 * lid);
      g.restore();
    }
    if (angry) {
      g.lineWidth = Math.max(2.4, r * 0.42);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x + s * gap - s * r * 0.9, y - r * (1.05 - 0.35 * angry));
      g.lineTo(x + s * gap + s * r * 1.1, y - r * (1.35 + 0.3 * angry));
      g.stroke();
    }
  }
}

export function drawActors(g: Ctx, w: World, R: WalkRun, v: View, o: { alpha: number; t: number; frame: number; eye: { x: number; y: number } }) {
  for (const b of w.bodies) {
    if (!b.alive) continue;
    const x = lerp(b.sx, b.x, o.alpha),
      y = lerp(b.sy, b.y, o.alpha);
    if (x < v.x - 300 || x > v.x + v.w + 300) {
      if (b.kind === 'snips' || b.kind === 'bomb') edgeWarning(g, w, b, v, o.t);
      continue;
    }
    g.save();
    if (b.kind === 'bomb') bomb(g, w, b, x, y, o.t);
    else if (b.kind === 'boulder') paperBall(g, w, b, x, y, o.eye);
    else if (b.kind === 'snips') scissors(g, w, b, x, y, v, o.t);
    else if (b.kind === 'stamp') stamp(g, w, b, x, y);
    else if (b.kind === 'smudger') smudger(g, w, b, x, y, o.eye);
    else if (b.kind === 'cage') cage(g, R, b, x, y, o.t);
    else if (b.kind === 'chunk') chunk(g, b, x, y);
    g.restore();
  }
}

/** A red chevron at the screen's edge for something about to arrive. */
function edgeWarning(g: Ctx, w: World, b: Body, v: View, t: number) {
  if ((b.data.sleep ?? 0) > w.t + 0.4) return;
  const y = clamp(b.y, v.y + 60, v.y + v.h - 200);
  const k = 0.5 + 0.5 * Math.sin(t * 14);
  g.save();
  g.translate(v.x + v.w - 24 - 5 * k, y);
  g.fillStyle = RED;
  g.beginPath();
  g.moveTo(12, 0);
  g.lineTo(-8, -13);
  g.lineTo(-3, 0);
  g.lineTo(-8, 13);
  g.fill();
  g.restore();
}

function bomb(g: Ctx, w: World, b: Body, x: number, y: number, t: number) {
  if ((b.data.sleep ?? 0) > w.t) return;
  const r = b.r * 1.15;
  const left = b.data.fuse;
  // how far the blast will reach, once it has landed
  if (b.held < 0 && left < 1.7) {
    g.strokeStyle = RED;
    g.lineWidth = 2.5;
    g.globalAlpha = 0.35 + 0.35 * Math.sin(w.t * (left < 0.8 ? 40 : 16));
    g.setLineDash([9, 9]);
    g.lineDashOffset = -w.t * 40;
    g.beginPath();
    g.arc(x, y, HAZ.blastRadius, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;
  }
  const swell = left < 0.7 ? 1 + 0.16 * Math.abs(Math.sin(w.t * 26)) : 1;
  g.translate(x, y);
  g.scale(swell, swell);
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(0, 0, r + 3, 0, TAU);
  g.fill();
  g.fillStyle = left < 0.7 && Math.sin(w.t * 26) > 0 ? RED : INK;
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.32)';
  g.beginPath();
  g.ellipse(-r * 0.38, -r * 0.42, r * 0.26, r * 0.15, -0.7, 0, TAU);
  g.fill();
  g.rotate(b.angle * 0.4);
  g.fillStyle = INK;
  g.fillRect(-5, -r - 6, 10, 8);
  g.strokeStyle = '#8B6A48';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, -r - 5);
  g.quadraticCurveTo(3, -r - 14, 10, -r - 15);
  g.stroke();
  spark(g, 11, -r - 16, 8, t);
}

export function spark(g: Ctx, x: number, y: number, r: number, t: number) {
  g.save();
  g.translate(x, y);
  g.rotate(t * 7);
  for (const [c, k] of [['#E23B2E', 1], ['#FFB02E', 0.68], ['#FFF6D0', 0.36]] as const) {
    g.fillStyle = c;
    g.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU,
        rr = r * k * (i % 2 ? 0.45 : 1 + 0.3 * Math.sin(t * 40 + i * 2));
      i ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : g.moveTo(rr, 0);
    }
    g.fill();
  }
  g.restore();
}

/** The boulder: somebody's rejected drawing, scrunched up and furious about it. */
function paperBall(g: Ctx, w: World, b: Body, x: number, y: number, eye: { x: number; y: number }) {
  const r = b.r;
  const rolling = (b.data.sleep ?? 0) <= w.t;
  const shake = !rolling && b.data.sleep - w.t < 1 ? Math.sin(w.t * 60) * 2 : 0;
  g.translate(x + shake, y);
  g.save();
  g.rotate(b.angle);
  const N = 15;
  const pt = (k: number, q = 1): [number, number] => {
    const a = (k / N) * TAU;
    const rr = r * q * (1 + 0.075 * hashNoise(k % N, b.id, 7));
    return [Math.cos(a) * rr, Math.sin(a) * rr];
  };
  g.beginPath();
  for (let k = 0; k <= N; k++) g.lineTo(...pt(k));
  g.closePath();
  g.lineJoin = 'round';
  g.strokeStyle = '#fff';
  g.lineWidth = 10;
  g.stroke();
  g.fillStyle = '#ECE6D8';
  g.fill();
  // creases: facets in light and shade
  for (let k = 0; k < N; k += 1) {
    const [ax, ay] = pt(k),
      [bx, by] = pt(k + 1);
    const cx = r * 0.36 * hashNoise(k, b.id, 8),
      cy = r * 0.36 * hashNoise(k, b.id, 9);
    g.fillStyle = k % 3 === 0 ? 'rgba(90,80,110,.2)' : k % 3 === 1 ? 'rgba(255,255,255,.5)' : 'rgba(120,105,120,.08)';
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.lineTo(cx, cy);
    g.fill();
  }
  g.strokeStyle = 'rgba(60,54,70,.5)';
  g.lineWidth = 1.6;
  g.beginPath();
  for (let k = 0; k < N; k += 2) {
    const [ax, ay] = pt(k);
    g.moveTo(ax, ay);
    g.lineTo(r * 0.36 * hashNoise(k, b.id, 8), r * 0.36 * hashNoise(k, b.id, 9));
  }
  g.stroke();
  // what was drawn on it, in red pencil
  g.strokeStyle = RED;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(-r * 0.62, r * 0.2);
  g.lineTo(-r * 0.3, r * 0.52);
  g.moveTo(-r * 0.3, r * 0.2);
  g.lineTo(-r * 0.62, r * 0.52);
  g.stroke();
  g.strokeStyle = INK;
  g.lineWidth = 4;
  g.beginPath();
  for (let k = 0; k <= N; k++) g.lineTo(...pt(k));
  g.closePath();
  g.stroke();
  g.restore();
  const dx = eye.x - x,
    dy = eye.y - y,
    d = Math.hypot(dx, dy) || 1;
  if (rolling || shake) eyes(g, -r * 0.18, -r * 0.16, r * 0.22, r * 0.3, [dx / d, dy / d], 1);
  if (rolling || shake) {
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-r * 0.45, r * 0.34);
    g.lineTo(-r * 0.24, r * 0.26);
    g.lineTo(-r * 0.06, r * 0.36);
    g.lineTo(r * 0.12, r * 0.26);
    g.stroke();
  }
}

function chunk(g: Ctx, b: Body, x: number, y: number) {
  g.translate(x, y);
  g.rotate(b.angle + x * 0.02);
  if (b.data.bar) {
    g.fillStyle = INK;
    g.fillRect(-3, -26, 6, 52);
    return;
  }
  const r = b.r;
  g.beginPath();
  for (let k = 0; k <= 7; k++) {
    const a = (k / 7) * TAU,
      rr = r * (1 + 0.25 * hashNoise(k % 7, b.id, 3));
    g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
  g.fillStyle = '#ECE6D8';
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke();
}

/** Scissors with a dashed line to say exactly where they mean to go. */
function scissors(g: Ctx, w: World, b: Body, x: number, y: number, v: View, t: number) {
  const age = w.t - b.data.at;
  const flying = age > WALK.snipTell && b.data.kin;
  if (b.data.kin && !flying) {
    const lock = clamp((age - WALK.snipTell * 0.5) / (WALK.snipTell * 0.3), 0, 1);
    g.strokeStyle = RED;
    g.lineWidth = 3;
    g.globalAlpha = 0.35 + 0.55 * lock;
    g.setLineDash([12, 10]);
    g.lineDashOffset = t * 90;
    g.beginPath();
    g.moveTo(x - 40, y);
    g.lineTo(v.x - 20, y);
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;
  }
  const snap = flying ? 0.34 * Math.abs(Math.sin(w.t * 19)) + 0.04 : 0.16 + 0.12 * Math.sin(t * 9);
  g.translate(x, y + (flying ? 0 : Math.sin(t * 6) * 4));
  g.scale(-1.5, 1.5); // blades point left, at them
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const pass of [0, 1])
    for (const s of [-1, 1]) {
      g.save();
      g.rotate(s * snap);
      // blade
      g.beginPath();
      g.moveTo(-3, -s * 1);
      g.lineTo(36, s * 0.5);
      g.quadraticCurveTo(20, s * 8, -2, s * 7);
      g.closePath();
      if (!pass) (g.strokeStyle = '#fff'), (g.lineWidth = 8), g.stroke();
      else {
        g.fillStyle = s > 0 ? '#D9DEE6' : '#BFC7D3';
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 2.2;
        g.stroke();
      }
      // handle
      g.beginPath();
      g.moveTo(-2, s * 3);
      g.lineTo(-14, s * 8);
      g.moveTo(-14, s * 14);
      g.ellipse(-24, s * 13, 11, 8, s * 0.25, 0, TAU);
      if (!pass) (g.strokeStyle = '#fff'), (g.lineWidth = 12), g.stroke();
      else {
        g.strokeStyle = INK;
        g.lineWidth = 8.4;
        g.stroke();
        g.strokeStyle = RED;
        g.lineWidth = 5;
        g.stroke();
      }
      g.restore();
    }
  g.fillStyle = INK;
  g.beginPath();
  g.arc(0, 0, 3.2, 0, TAU);
  g.fill();
  if (flying) {
    // speed lines
    g.strokeStyle = 'rgba(27,27,31,.5)';
    g.lineWidth = 2;
    g.beginPath();
    for (const s of [-1, 0, 1]) g.moveTo(-46 - 6 * Math.abs(s), s * 13), g.lineTo(-74 - 12 * Math.abs(Math.sin(t * 30 + s)), s * 13);
    g.stroke();
  }
}

function stamp(g: Ctx, w: World, b: Body, x: number, y: number) {
  const hw = b.hw!,
    hh = b.hh!;
  const u = (w.t + b.data.at) % WALK.stampEvery;
  const base = b.data.base + hh;
  // where it lands: a red print on the ground, darkening as the beat comes round
  const soon = clamp((u - (WALK.stampEvery - 0.7)) / 0.7, 0, 1);
  g.fillStyle = RED;
  g.globalAlpha = 0.18 + 0.5 * soon;
  g.beginPath();
  g.ellipse(x, base + 2, hw * (0.75 + 0.25 * soon), 7, 0, 0, TAU);
  g.fill();
  g.globalAlpha = 1;
  if (u > WALK.stampFall && u < WALK.stampEvery - 0.4) {
    g.save();
    g.globalAlpha = 1 - (u - WALK.stampFall) / WALK.stampEvery;
    g.translate(x, base + 26);
    g.rotate(-0.06);
    g.strokeStyle = g.fillStyle = RED;
    g.lineWidth = 3;
    g.strokeRect(-44, -15, 88, 30);
    g.font = '25px "Gochi Hand", cursive';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('NOPE', 0, 1);
    g.restore();
  }
  const shiver = soon > 0 ? Math.sin(w.t * 70) * 2 * soon : 0;
  g.translate(x + shiver, y - soon * 14);
  const squash = u < WALK.stampFall + 0.1 && u > WALK.stampFall * 0.8 ? 1.12 : 1;
  g.translate(0, hh);
  g.scale(squash, 2 - squash);
  g.translate(0, -hh);
  g.lineJoin = 'round';
  const body = () => {
    g.beginPath();
    g.moveTo(-hw, hh);
    g.lineTo(-hw, hh - 18);
    g.quadraticCurveTo(-hw, hh - 34, -24, hh - 40);
    g.quadraticCurveTo(-12, hh - 56, -15, hh - 78);
    g.arc(0, hh - 96, 24, Math.PI * 0.8, Math.PI * 0.2);
    g.quadraticCurveTo(12, hh - 56, 24, hh - 40);
    g.quadraticCurveTo(hw, hh - 34, hw, hh - 18);
    g.lineTo(hw, hh);
    g.closePath();
  };
  body();
  g.strokeStyle = '#fff';
  g.lineWidth = 11;
  g.stroke();
  g.fillStyle = '#C98B58';
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = 'rgba(255,255,255,.22)';
  g.fillRect(-hw * 0.7, hh - 130, 13, 130);
  g.fillStyle = 'rgba(80,40,20,.22)';
  g.fillRect(14, hh - 130, hw, 130);
  g.fillStyle = RED;
  g.fillRect(-hw, hh - 11, hw * 2, 11);
  g.restore();
  body();
  g.strokeStyle = INK;
  g.lineWidth = 4;
  g.stroke();
  eyes(g, 0, hh - 98, 7, 9, [0, 0.8], 0.7);
}

/** A crumb of eraser with stubby legs and an appetite. */
function smudger(g: Ctx, w: World, b: Body, x: number, y: number, eye: { x: number; y: number }) {
  if (w.t < (b.data.sleep ?? 0) - 0.3) return;
  const r = b.r * 1.5;
  const step = Math.sin(w.t * 18 + b.id);
  g.translate(x, y - 3 - Math.abs(step) * 3);
  g.strokeStyle = INK;
  g.lineWidth = 3.4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-r * 0.4, r * 0.6);
  g.lineTo(-r * 0.5 - step * 4, r + 1);
  g.moveTo(r * 0.4, r * 0.6);
  g.lineTo(r * 0.5 + step * 4, r + 1);
  g.stroke();
  g.beginPath();
  g.roundRect(-r, -r * 0.85, r * 2, r * 1.6, r * 0.55);
  g.strokeStyle = '#fff';
  g.lineWidth = 8;
  g.stroke();
  g.fillStyle = '#FF9BB0';
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.stroke();
  const chew = 2 + Math.abs(Math.sin(w.t * 13 + b.id)) * 6;
  g.fillStyle = INK;
  g.beginPath();
  g.roundRect(-r * 0.5, r * 0.12, r, chew, 2);
  g.fill();
  g.fillStyle = '#fff';
  for (const s of [-0.25, 0.1]) g.fillRect(s * r, r * 0.12, r * 0.2, 2.6);
  const dx = eye.x - x,
    dy = eye.y - y,
    d = Math.hypot(dx, dy) || 1;
  eyes(g, 0, -r * 0.3, r * 0.25, r * 0.38, [dx / d, dy / d], 0.8);
}

function cage(g: Ctx, R: WalkRun, b: Body, x: number, y: number, t: number) {
  const hw = b.hw!,
    hh = b.hh!;
  const f = R.def.friends?.[b.data.friend];
  const shake = Math.sin(t * 24) * Math.max(0, Math.sin(t * 2.3)) * 2.4;
  g.translate(x + shake, y);
  // who is in there: a small doodle, squashed to fit, rattling the bars
  if (f) {
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const s of f.strokes) for (const p of s) (x0 = Math.min(x0, p.x)), (x1 = Math.max(x1, p.x)), (y0 = Math.min(y0, p.y)), (y1 = Math.max(y1, p.y));
    const k = Math.min((hw * 2 - 16) / Math.max(1, x1 - x0), (hh * 2 - 18) / Math.max(1, y1 - y0));
    const c = crayon(f.color);
    g.save();
    g.translate(0, hh - 6);
    g.scale(k, k);
    g.translate(-(x0 + x1) / 2, -y1);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const path = new Path2D();
    for (const s of f.strokes) s.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
    g.fillStyle = c.fill;
    g.globalAlpha = 0.85;
    const big = new Path2D();
    let best = f.strokes[0];
    for (const s of f.strokes) if (s.length > best.length) best = s;
    best.forEach((p, i) => (i ? big.lineTo(p.x, p.y) : big.moveTo(p.x, p.y)));
    g.fill(big);
    g.globalAlpha = 1;
    g.strokeStyle = '#1E1E22';
    g.lineWidth = 6.5 / k;
    g.stroke(path);
    g.restore();
  }
  g.strokeStyle = '#fff';
  g.lineJoin = 'round';
  const bars = () => {
    g.beginPath();
    for (let k = 0; k <= 5; k++) g.moveTo(-hw + (k / 5) * hw * 2, -hh), g.lineTo(-hw + (k / 5) * hw * 2, hh);
    g.moveTo(-hw - 5, -hh);
    g.lineTo(hw + 5, -hh);
    g.moveTo(-hw - 5, hh);
    g.lineTo(hw + 5, hh);
    g.moveTo(-10, -hh);
    g.arc(0, -hh, 10, Math.PI, 0);
    g.stroke();
  };
  g.lineWidth = 9;
  bars();
  g.strokeStyle = INK;
  g.lineWidth = 4.6;
  bars();
}

/** The paper plane that brings the bombs. */
export function drawPlane(g: Ctx, x: number, y: number, t: number) {
  g.save();
  g.translate(x, y + Math.sin(t * 3) * 8);
  g.rotate(-0.12 + Math.sin(t * 2.2) * 0.05);
  g.scale(-1.5, 1.5);
  g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 2.6;
  const tri = (c: string, ...p: number[]) => {
    g.fillStyle = c;
    g.beginPath();
    for (let k = 0; k < p.length; k += 2) g.lineTo(p[k], p[k + 1]);
    g.closePath();
    g.fill();
    g.stroke();
  };
  tri('#D8D3C6', 44, 0, -30, 12, -14, 2);
  tri('#FFFDF6', 44, 0, -36, -18, -14, 2);
  tri('#EDE8DA', 44, 0, -14, 2, -20, 18);
  g.fillStyle = RED;
  g.beginPath();
  g.arc(-12, -6, 4, 0, TAU);
  g.fill();
  g.restore();
}

// ---------------------------------------------------------------------- the Eraser

/** Everything left of the Eraser is blank paper again. Drawn over the world. */
export function drawBlank(g: Ctx, w: World, R: WalkRun, v: View, t: number) {
  const E = R.eraser;
  if (E.x < v.x - 40) return;
  const edge = (y: number) => E.x - 4 + 13 * Math.sin(y * 0.021 + 1) + 8 * Math.sin(y * 0.057) + 5 * hashNoise(Math.round(y / 12), 5, 5);
  g.save();
  g.beginPath();
  g.moveTo(v.x - 10, v.y - 10);
  for (let y = v.y - 10; y <= v.y + v.h + 10; y += 9) g.lineTo(edge(y), y);
  g.lineTo(v.x - 10, v.y + v.h + 10);
  g.closePath();
  g.fillStyle = '#F6F1E4';
  g.fill();
  g.clip();
  // the ghost of what was there
  g.strokeStyle = 'rgba(80,76,90,.16)';
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  for (const s of w.land!.spans) {
    if (s.x0 > E.x || s.x1 < v.x) continue;
    for (let k = 0; k < s.ys.length; k++) {
      const x = s.x0 + k * 20;
      k ? g.lineTo(x, s.ys[k]) : g.moveTo(x, s.ys[k]);
    }
  }
  g.stroke();
  // rubbing marks
  g.strokeStyle = 'rgba(255,150,176,.2)';
  g.lineWidth = 26;
  g.beginPath();
  for (let k = 0; k < 9; k++) {
    const x = E.x - 40 - k * 46,
      y = v.y + ((k * 137) % (v.h - 60)) + 60;
    g.moveTo(x, y);
    g.lineTo(x - 60, y + 90);
  }
  g.stroke();
  g.restore();
  void t;
}

/** The Eraser itself: a tired office eraser the size of a house, scrubbing its way after them. */
export function drawEraser(g: Ctx, R: WalkRun, v: View, t: number, eye: { x: number; y: number }, ground: number) {
  const E = R.eraser;
  if (E.x < v.x - 260) return null;
  const slow = R.overAt >= 0 ? 0.4 : 1;
  const u = Math.sin(t * 2.6 * slow);
  const mid = lerp(v.y + 210, ground - 40, 0.62);
  const y = mid + u * Math.min(230, v.h * 0.22);
  eraserAt(g, E.x - 158 * 0.36 + Math.sin(t * 13) * 5, y, 0.13 - Math.cos(t * 2.6 * slow) * 0.1, 1, 1, eye);
  return { x: E.x, y: y + (u > 0 ? 150 : -150) * 0.6 };
}

/** Off the screen but not gone: it looks round the edge, further the nearer it is. The first time
 *  it only says hello: a face, a rubbed-out flower, and away again. */
export function leanIn(g: Ctx, R: WalkRun, v: View, t: number, hello: number, eye: { x: number; y: number }, ground: number) {
  if (R.overAt >= 0) return null;
  const off = v.x - 260 - R.eraser.x;
  const near = R.eraser.awakeAt < 0 ? 0 : clamp(1 - off / 190, 0, 1);
  const hi = hello >= 0 && hello < 2.7 ? Math.min(1, hello * 2.6, (2.7 - hello) * 3) : 0;
  const show = Math.max(near * 0.62, hi * (0.92 + 0.04 * Math.sin(t * 9)));
  if (show < 0.02) return null;
  const y = ground - 190 + Math.sin(t * (hi ? 3 : 2.6)) * 26;
  eraserAt(g, v.x - 112 + show * 118, y, 0.12 + 0.05 * Math.sin(t * 5), 0.94, 1, eye);
  return show > 0.4 ? { x: v.x + 26, y: ground - 20 } : null;
}

/** Two small ones nibble at the ends of the scrap in a dare. */
export function drawNibblers(g: Ctx, D: DuelRun, t: number, now: number, base: number) {
  const since = now - D.at - DUEL.crumbAfter + 1.1;
  if (D.phase === 'wait' || D.phase === 'ready' || (D.phase === 'fight' && since < 0)) return;
  if (D.phase === 'over' && D.x0 === -DUEL.half) return; // it was over before they came
  const inn = D.phase === 'over' ? 1 : Math.min(1, since / 0.8);
  const rest = D.phase === 'over' || D.x1 - D.x0 <= DUEL.minWidth;
  for (const s of [-1, 1]) {
    const edge = s < 0 ? D.x0 : D.x1;
    const rub = rest ? 0 : Math.sin(t * 21 + s) * 16;
    const x = edge + s * (30 + (1 - inn) * (1 - inn) * 420),
      y = base + 6 + rub;
    eraserAt(g, x, y, s * (0.3 + (rest ? 0.1 * Math.sin(t * 2) : 0)), 0.4, -s, { x: 0, y: base - 90 });
  }
}

export function eraserAt(g: Ctx, x: number, y: number, rot: number, k: number, flip: number, eye: { x: number; y: number }, scared = false) {
  const H = 300,
    W = 158;
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(k * flip, k);
  g.lineJoin = 'round';
  const slab = () => {
    g.beginPath();
    g.roundRect(-W / 2, -H / 2, W, H, 30);
  };
  slab();
  g.strokeStyle = '#fff';
  g.lineWidth = 17;
  g.stroke();
  g.fillStyle = '#FF9BB0';
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = 'rgba(255,255,255,.35)';
  g.fillRect(-W / 2 + 13, -H / 2, 17, H);
  g.fillStyle = 'rgba(170,50,90,.22)';
  g.fillRect(W / 2 - 34, -H / 2, 34, H);
  // worn, smudged working edge
  g.fillStyle = 'rgba(60,50,64,.3)';
  for (let k = 0; k < 9; k++) {
    g.beginPath();
    g.ellipse(W / 2 - 8 + 5 * hashNoise(k, 1, 4), -H / 2 + 20 + k * 33, 16, 12 + 7 * hashNoise(k, 2, 4), 0, 0, TAU);
    g.fill();
  }
  // its paper sleeve
  g.fillStyle = '#3E6FB8';
  g.fillRect(-W / 2, H * 0.12, W, H);
  g.fillStyle = '#FFFDF6';
  g.fillRect(-W / 2, H * 0.12, W, 9);
  g.font = '40px "Gochi Hand", cursive';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (flip > 0) g.fillText('oops', 0, H * 0.3);
  g.restore();
  slab();
  g.strokeStyle = INK;
  g.lineWidth = 6;
  g.stroke();
  const dx = (eye.x - x) * flip,
    dy = eye.y - (y - 70 * k),
    d = Math.hypot(dx, dy) || 1;
  if (scared) {
    // it has seen the cat
    eyes(g, 8, -78, 27, 33, [(dx / d) * 0.9, (dy / d) * 0.9], 0);
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(10, -14, 17, 21, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#E5647E';
    g.beginPath();
    g.ellipse(10, -3, 10, 8, 0, 0, TAU);
    g.fill();
    return g.restore();
  }
  const near = clamp(1 - dx / 420, 0, 1);
  eyes(g, 8, -74, 24, 31, [dx / d, dy / d], 0.35 + near * 0.6, 0.34 - near * 0.3);
  // mouth: a flat line that becomes a grin as it closes in
  g.strokeStyle = INK;
  g.lineWidth = 6;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-18, -18);
  g.quadraticCurveTo(10, -18 + near * 30, 40, -22);
  g.stroke();
  if (near > 0.45) {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(-12, -16);
    g.quadraticCurveTo(10, -16 + near * 26, 34, -19);
    g.closePath();
    g.fill();
    g.lineWidth = 3;
    g.stroke();
  }
  g.restore();
}
