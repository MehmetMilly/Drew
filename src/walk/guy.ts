// Little Guy, drawn big enough to act on a phone (design.md §10): the simulation keeps his
// 40 px ragdoll; here he gets a proper head, eyes, a mouth for shouting, and a scarf that flies.
import { WORLD } from '../tuning';
import type { Guy } from '../sim/littleguy';
import type { World } from '../sim/world';
import { boil1 } from '../render/boil';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const INK = '#17171B';
const SCARF = '#F2C230';
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type GuyAct = 'none' | 'wave' | 'cheer' | 'point' | 'think' | 'sleep' | 'flail';

export class GuyPainter {
  /** the scarf's tail: points that lag behind his neck */
  private tail: { x: number; y: number }[] = [];
  private blinkAt = 2;
  private sit = 0;
  private talkT = 0;
  private lid = 0;
  /** where he was drawn last (his head), for speech and the camera */
  head = { x: 0, y: 0 };
  scale = 1.5;
  /** his own best, snatched off the road: he waves it for the rest of the walk */
  flag = false;

  say(dur = 0.6) {
    this.talkT = dur;
  }

  draw(g: Ctx, w: World, guy: Guy, o: { alpha: number; t: number; dt: number; frame: number; act?: GuyAct; night?: boolean; wind?: number }) {
    if (!guy.alive) return;
    const P = w.P,
      S = this.scale,
      a = o.alpha;
    const X = (i: number) => lerp(P.sx[i], P.x[i], a),
      Y = (i: number) => lerp(P.sy[i], P.y[i], a);
    const riding = guy.ride >= 0 && w.t - guy.rideAt > guy.climbFor;
    const fx = (X(guy.footL) + X(guy.footR)) / 2,
      fy = Math.max(Y(guy.footL), Y(guy.footR)) + 4;
    const vx = (P.x[guy.chest] - P.sx[guy.chest]) / WORLD.dt,
      vy = (P.y[guy.chest] - P.sy[guy.chest]) / WORLD.dt;
    const leaping = riding && w.creatures[guy.ride]?.leapUntil > w.t;
    const calm = guy.mood === 'idle' || guy.mood === 'happy';
    this.sit += ((riding && calm && !leaping ? 1 : 0) - this.sit) * Math.min(1, o.dt * 9);
    this.talkT = Math.max(0, this.talkT - o.dt);
    // his own joints, scaled up about his feet; sitting folds the legs and lowers the rest
    const drop = this.sit * 9;
    const at = (i: number, dy = 0): [number, number] => [fx + (X(i) - fx) * S, fy + (Y(i) - fy) * S + dy * S];
    let [hx, hy] = at(guy.head, drop);
    const [cx, cy] = at(guy.chest, drop);
    const [ix, iy] = at(guy.hip, drop);
    const walk = Math.abs(vx) > 12 && !riding && guy.heldBy < 0;
    const step = Math.sin(w.t * 13);
    if (walk) hy -= Math.abs(step) * 2;
    this.head = { x: hx, y: hy };
    const dir = guy.facing || 1;

    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // legs, arms, body: once in white (his cut-paper edge), once in ink
    const kick = guy.heldBy >= 0 || guy.mood === 'flail' ? Math.sin(guy.kick) * 6 : 0;
    const limbs = () => {
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(ix, iy);
      for (const s of [-1, 1]) {
        const foot = at(s < 0 ? guy.footL : guy.footR);
        if (this.sit > 0.5) {
          g.moveTo(ix, iy);
          g.lineTo(ix + s * 8 + dir * 3, iy + 1);
          g.lineTo(ix + s * 9 + dir * 4 + Math.sin(o.t * 3 + s) * 1.6, iy + 11);
        } else if (walk) {
          g.moveTo(ix, iy);
          g.lineTo(ix + s * step * 9, fy - Math.max(0, -s * step) * 5 - 1);
        } else {
          g.moveTo(ix, iy);
          g.lineTo(foot[0] + s * kick * 0.6 + s * 1.5, foot[1]);
        }
      }
      // arms
      const flagArm = this.flag && guy.mood !== 'cower' ? -dir : 0;
      const up = guy.mood === 'cower' ? 'head' : leaping || guy.mood === 'flail' || o.act === 'cheer' || o.act === 'flail' ? 'up' : guy.mood === 'happy' ? 'up' : o.act ?? 'none';
      for (const s of [-1, 1]) {
        g.moveTo(cx, cy + 2);
        const wob = Math.sin(o.t * 15 + s) * 4;
        if (s === flagArm) {
          g.lineTo(cx + s * 11, cy - 6);
          g.lineTo(cx + s * 15 + Math.sin(o.t * 5) * 4, cy - 17);
          continue;
        }
        if (up === 'head') g.lineTo(cx + s * 11, cy - 6), g.lineTo(hx + s * 6, hy - 11);
        else if (up === 'up') g.lineTo(cx + s * 12, cy - 9 + wob * 0.4), g.lineTo(cx + s * 16 + wob * 0.4, cy - 23 + wob);
        else if (up === 'wave' && s === dir) g.lineTo(cx + s * 12, cy - 7), g.lineTo(cx + s * 13 + Math.sin(o.t * 11) * 6, cy - 22);
        else if (up === 'point' && s === dir) g.lineTo(cx + s * 24, cy - 6);
        else g.lineTo(cx + s * 7 + (walk ? -s * step * 6 : 0), cy + 8), g.lineTo(cx + s * 8 + (walk ? -s * step * 9 : 0) + dir * 2, cy + 16);
      }
      g.stroke();
    };
    g.strokeStyle = '#FFFFFF';
    g.lineWidth = 9.5;
    limbs();
    const R = 12;
    g.fillStyle = '#FFFFFF';
    g.beginPath();
    g.arc(hx, hy, R + 3, 0, TAU);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 4.6;
    limbs();

    if (this.flag && guy.mood !== 'cower') {
      const s = -dir,
        px = cx + s * 15 + Math.sin(o.t * 5) * 4,
        py = cy - 17,
        lean = Math.sin(o.t * 5) * 0.16 + s * 0.16;
      g.save();
      g.translate(px, py);
      g.rotate(lean);
      g.strokeStyle = '#fff';
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(0, 8);
      g.lineTo(0, -52);
      g.stroke();
      g.strokeStyle = INK;
      g.lineWidth = 3.4;
      g.stroke();
      g.beginPath();
      g.moveTo(0, -52);
      for (let k = 1; k <= 6; k++) g.lineTo(s * k * 6, -52 + Math.sin(o.t * 9 - k) * 1.2 * k * 0.6);
      for (let k = 6; k >= 0; k--) g.lineTo(s * k * 6, -30 + Math.sin(o.t * 9 - k) * 1.2 * k * 0.6);
      g.closePath();
      g.fillStyle = SCARF;
      g.lineWidth = 3;
      g.fill();
      g.stroke();
      g.restore();
      g.strokeStyle = INK;
    }

    // the scarf's tail streams behind him
    const n = 6,
      L = 6.2;
    const nx = cx - dir * 2,
      ny = cy - 3;
    if (this.tail.length !== n || Math.hypot(this.tail[0].x - nx, this.tail[0].y - ny) > 140) this.tail = Array.from({ length: n }, (_, k) => ({ x: nx - dir * k * L, y: ny + k * 2 }));
    this.tail[0].x = nx;
    this.tail[0].y = ny;
    const steps = Math.max(1, Math.min(4, Math.round(o.dt / 0.016)));
    for (let q = 0; q < steps; q++)
      for (let k = 1; k < n; k++) {
        const p = this.tail[k],
          pr = this.tail[k - 1];
        p.x += (-dir * 1.4 - vx * 0.006 + (o.wind ?? 0) * 0.004) + Math.sin(o.t * 8 + k * 1.1) * 0.5;
        p.y += 0.8 + Math.sin(o.t * 6 - k) * 0.7 - vy * 0.002;
        const dx = p.x - pr.x,
          dy = p.y - pr.y,
          d = Math.hypot(dx, dy) || 1;
        p.x = pr.x + (dx / d) * L;
        p.y = pr.y + (dy / d) * L;
      }
    const ribbon = () => {
      g.beginPath();
      g.moveTo(this.tail[0].x, this.tail[0].y);
      for (let k = 1; k < n - 1; k++) g.quadraticCurveTo(this.tail[k].x, this.tail[k].y, (this.tail[k].x + this.tail[k + 1].x) / 2, (this.tail[k].y + this.tail[k + 1].y) / 2);
      g.lineTo(this.tail[n - 1].x, this.tail[n - 1].y);
      g.moveTo(cx - 6, cy - 4);
      g.quadraticCurveTo(cx, cy - 1, cx + 6, cy - 4);
      g.stroke();
    };
    g.strokeStyle = '#A97E0C';
    g.lineWidth = 9.4;
    ribbon();
    g.strokeStyle = SCARF;
    g.lineWidth = 6.8;
    ribbon();

    // head
    g.fillStyle = INK;
    g.beginPath();
    for (let k = 0; k <= 24; k++) {
      const an = (k / 24) * TAU;
      const r = R + boil1(991, (k % 24) * 4, o.frame) * 0.5;
      k ? g.lineTo(hx + Math.cos(an) * r, hy + Math.sin(an) * r) : g.moveTo(hx + Math.cos(an) * r, hy + Math.sin(an) * r);
    }
    g.fill();
    this.face(g, guy, hx, hy, o, leaping, w);
    if (o.act === 'sleep') this.nap(g, hx, hy, o.t);
    g.restore();
  }

  /** Fast asleep, on whatever this is. */
  private nap(g: Ctx, hx: number, hy: number, t: number) {
    g.font = '24px "Gochi Hand", cursive';
    g.textAlign = 'center';
    g.lineJoin = 'round';
    for (let k = 0; k < 3; k++) {
      const u = (t * 0.45 + k / 3) % 1;
      g.globalAlpha = Math.sin(u * Math.PI);
      g.strokeStyle = '#fff';
      g.lineWidth = 6;
      const x = hx + 14 + u * 26 + Math.sin(u * 7) * 5,
        y = hy - 10 - u * 46;
      g.strokeText('z', x, y);
      g.fillStyle = INK;
      g.fillText('z', x, y);
    }
    g.globalAlpha = 1;
  }

  private face(g: Ctx, guy: Guy, hx: number, hy: number, o: { t: number; dt: number; act?: GuyAct }, leaping: boolean, w: World) {
    const lx = Math.max(-1, Math.min(1, (guy.lookX - hx) / 90)),
      ly = Math.max(-1, Math.min(1, (guy.lookY - hy) / 90));
    const scared = guy.mood === 'cower' || guy.mood === 'flail' || guy.mood === 'startle' || o.act === 'flail';
    if (o.act === 'sleep' && !scared) this.lid = 1, (this.blinkAt = 0.05);
    this.blinkAt -= o.dt;
    if (this.blinkAt < 0) this.blinkAt = 1.6 + ((Math.sin(o.t * 77.7) + 1) / 2) * 2.8;
    this.lid += ((this.blinkAt < 0.11 && !scared ? 1 : 0) - this.lid) * 0.6;
    g.fillStyle = '#FFFFFF';
    const glad = guy.mood === 'happy' || (leaping && !scared);
    for (const s of [-1, 1]) {
      const x = hx + s * 4.6 + lx * 2.6,
        y = hy - 1.2 + ly * 1.6;
      if (glad) {
        g.strokeStyle = '#FFFFFF';
        g.lineWidth = 2.2;
        g.beginPath();
        g.arc(x, y + 1.4, 2.9, Math.PI * 1.08, -0.08 * Math.PI);
        g.stroke();
        continue;
      }
      g.beginPath();
      g.ellipse(x, y, scared ? 4 : 3.3, Math.max(0.5, (scared ? 4.7 : 3.9) * (1 - this.lid)), 0, 0, TAU);
      g.fill();
      if (scared || this.lid < 0.4) {
        g.fillStyle = INK;
        g.beginPath();
        g.arc(x + lx * 1.3, y + ly * 1.5 + 0.3, scared ? 1.2 : 1.6, 0, TAU);
        g.fill();
        g.fillStyle = '#FFFFFF';
      }
    }
    const talk = this.talkT > 0 ? 0.35 + 0.65 * Math.abs(Math.sin(o.t * 21)) : 0;
    const my = hy + 6.2 + ly;
    if (talk || glad || guy.mood === 'flail') {
      g.fillStyle = '#FFFFFF';
      g.beginPath();
      const open = guy.mood === 'flail' ? 1 : glad ? 0.8 : talk;
      g.ellipse(hx + lx * 2.8, my, 3, 0.8 + 2.2 * open, 0, 0, TAU);
      g.fill();
    }
    void w;
  }
}
