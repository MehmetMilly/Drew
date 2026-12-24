// One frame of the walk, back to front.
import { COLORS, LOOK, PEN } from '../tuning';
import type { World } from '../sim/world';
import type { WalkRun } from '../sim/walk';
import type { Creature } from '../sim/creature';
import { CreaturePainter } from '../render/creature';
import { ribbon, widthPx } from '../render/graphite';
import { crayon, mix } from '../render/crayons';
import type { Mood } from '../render/face';
import { boilFrame } from '../render/boil';
import { strokeWidths, type WetStroke } from '../game/ink';
import { drawActors, drawBlank, drawEraser, drawNibblers, drawPlane, leanIn } from './actors';
import { drawFar, drawWeather, placeAt, type View } from './scenery';
import { drawGround, drawRoad } from './ground';
import { GuyPainter, type GuyAct } from './guy';
import { Fx } from './fx';
import { drawBigFront, drawBigRoad, drawBigSky, eraserBusy } from './big';

type Ctx = CanvasRenderingContext2D;

export interface Plate {
  cr: number;
  title: string;
  sub: string;
  t0: number;
  life: number;
  tilt: number;
}

export interface Plane {
  x: number;
  y: number;
  vx: number;
}

/** Out walking everyone is in good spirits, each in their own way. */
function strolling(cr: Creature): Mood {
  const t = cr.temper;
  return t === 'proud' ? 'proud' : t === 'sleepy' ? 'sleepy' : t === 'grumpy' ? 'determined' : 'happy';
}

export class WalkPainter {
  creatures: CreaturePainter;
  guy = new GuyPainter();
  fx = new Fx();
  plates: Plate[] = [];
  planes: Plane[] = [];
  /** where the Eraser is scrubbing, while it is on screen */
  rub: { x: number; y: number } | null = null;
  guyAct: GuyAct = 'none';
  /** when the Eraser put its face round the edge of the screen for the first time */
  peekAt = -99;

  constructor(public w: World) {
    this.creatures = new CreaturePainter(w);
  }

  reset(w: World) {
    this.w = w;
    this.creatures = new CreaturePainter(w);
    this.guy = new GuyPainter();
    this.fx.clear();
    this.plates = [];
    this.planes = [];
    this.rub = null;
    this.peekAt = -99;
  }

  /** `sky`: world px at the top that belong to the page (metres, buttons) */
  draw(g: Ctx, v: View, o: { sky?: number; far?: (g: Ctx) => void; behind?: (cr: Creature) => boolean; star?: number; road?: (g: Ctx, frame: number) => void; after?: (g: Ctx, cr: Creature) => void; alpha: number; t: number; dt: number; base: number; wet: WetStroke[]; wetDry: number; color: number; overlay?: (g: Ctx) => void; back?: (g: Ctx) => void; mood?: (cr: Creature) => Mood | null }) {
    const w = this.w,
      R = w.walk as WalkRun;
    const frame = boilFrame(o.t);
    const place = placeAt(v.x + v.w * 0.4);
    // ---- far away, in view units
    g.setTransform(v.k, 0, 0, v.k, 0, 0);
    drawFar(g, v, o.base - v.y, o.t, place);
    g.setTransform(v.k, 0, 0, v.k, -v.x * v.k, -v.y * v.k);
    this.water(g, v, o.t, false);
    g.setTransform(v.k, 0, 0, v.k, 0, 0);
    drawWeather(g, v, o.t, place);
    g.setTransform(v.k, 0, 0, v.k, -v.x * v.k, -v.y * v.k);
    drawBigSky(g, w, v, o.t, o.base);
    const seen = (cr: Creature) => {
      const i = cr.ids[0];
      return w.P.x[i] > v.x - 500 && w.P.x[i] < v.x + v.w + 500;
    };
    const live = w.creatures.filter((cr) => cr.alive && seen(cr));
    const feel = (cr: Creature) => ({ alpha: o.alpha, realT: o.t, dt: o.dt, frame, rest: o.mood?.(cr) ?? strolling(cr) });
    // the hill behind, and whoever lives on it
    if (o.far) {
      o.far(g);
      const back = live.filter((cr) => o.behind?.(cr));
      for (const cr of back) live.splice(live.indexOf(cr), 1), this.shadow(g, cr, o.alpha);
      for (const cr of back) this.creatures.draw(g, cr, feel(cr)), o.after?.(g, cr);
    }
    drawGround(g, w, v, o.t, frame);
    this.fx.drawSplats(g);
    drawRoad(g, w, R, v, o.t, frame);
    o.road?.(g, frame);
    this.wind(g, v, o.t);
    for (const p of this.planes) drawPlane(g, p.x, p.y, o.t);

    drawBigRoad(g, w, v, o.t);
    o.back?.(g);
    const guy = w.guy;
    const eye = this.guy.head.x || !guy ? this.guy.head : { x: 0, y: 0 };
    // those lying down first, the one carrying him last
    const order = (cr: Creature) => (cr.bridge ? 0 : guy && cr.id === guy.ride ? 2 : cr.id === o.star ? 1.5 : 1);
    live.sort((a, b) => order(a) - order(b) || a.id - b.id);
    this.fx.draw(g, true);
    for (const cr of live) this.shadow(g, cr, o.alpha);
    for (const cr of live) if (!cr.bridge && order(cr) < 2) this.creatures.draw(g, cr, feel(cr)), o.after?.(g, cr);
    for (const cr of live) if (cr.bridge) this.creatures.draw(g, cr, feel(cr));
    drawActors(g, w, R, v, { alpha: o.alpha, t: o.t, frame, eye });
    for (const cr of live) if (order(cr) === 2) this.creatures.draw(g, cr, feel(cr));
    if (guy) this.guy.draw(g, w, guy, { alpha: o.alpha, t: o.t, dt: o.dt, frame, act: this.guyAct, wind: this.windAt(this.guy.head.x) });
    this.water(g, v, o.t, true);
    this.fx.draw(g);

    if (!w.home && !w.duel) {
      drawBlank(g, w, R, v, o.t);
      this.rub = eraserBusy(w) ? null : (drawEraser(g, R, v, o.t, eye, o.base) ?? leanIn(g, R, v, o.t, o.t - this.peekAt, eye, o.base));
      drawBigFront(g, w, v, o.t, o.base);
    }
    if (w.duel) drawNibblers(g, w.duel, o.t, w.t, w.walk!.genY);
    o.overlay?.(g);
    this.wetInk(g, o.wet, o.wetDry, o.color, o.t);
    this.drawPlates(g, v, o.alpha, o.t);
    this.fx.drawWords(g, v.x + 8, v.x + v.w - 8, v.y + (o.sky ?? 0));
  }

  private windAt(x: number): number {
    for (const d of this.w.props?.defs ?? []) if (d.type === 'wind' && x > d.x0 && x < d.x1) return d.force;
    return 0;
  }

  /** Wind is drawn as long curls blowing across its stretch. */
  private wind(g: Ctx, v: View, t: number) {
    for (const d of this.w.props?.defs ?? []) {
      if (d.type !== 'wind' || d.x1 < v.x || d.x0 > v.x + v.w) continue;
      const dir = Math.sign(d.force) || -1;
      g.strokeStyle = '#FFFFFF';
      g.lineCap = 'round';
      for (let k = 0; k < 9; k++) {
        const span = d.x1 - d.x0 + 200;
        const u = (((k * 0.37 + t * (0.55 + 0.1 * (k % 3))) % 1) + 1) % 1;
        const x = dir < 0 ? d.x1 + 100 - u * span : d.x0 - 100 + u * span;
        const y = d.y1 - 240 - ((k * 97) % 330);
        g.globalAlpha = 0.75 * Math.sin(u * Math.PI);
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x - dir * 110, y + Math.sin(t * 2 + k) * 6);
        g.bezierCurveTo(x - dir * 60, y - 12, x - dir * 20, y + 10, x, y);
        if (k % 2) g.arc(x, y - 11, 11, Math.PI / 2, dir < 0 ? Math.PI * 1.9 : -Math.PI * 0.9, dir > 0);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
  }

  private water(g: Ctx, v: View, t: number, front: boolean) {
    const S = this.w.props;
    if (!S) return;
    for (const q of S.pools) {
      const p = q.prop;
      if (p.x1 < v.x || p.x0 > v.x + v.w) continue;
      const wave = (x: number) => q.y + Math.sin(x * 0.045 + t * 2.4) * 3 + Math.sin(x * 0.11 - t * 1.7) * 1.6;
      g.beginPath();
      for (let x = p.x0 - 6; x <= p.x1 + 6; x += 10) g.lineTo(x, wave(x));
      if (front) for (let x = p.x1; x >= p.x0; x -= 10) g.lineTo(x, Math.min(this.w.land!.y(x), q.y + 400));
      else g.lineTo(p.x1 + 6, q.y + 260), g.lineTo(p.x0 - 6, q.y + 260);
      g.closePath();
      g.fillStyle = front ? 'rgba(70,150,214,.36)' : '#7CC0EA';
      g.fill();
      if (front) {
        g.strokeStyle = '#fff';
        g.lineWidth = 3;
        g.lineCap = 'round';
        g.beginPath();
        for (let x = p.x0; x <= p.x1; x += 8) x === p.x0 ? g.moveTo(x, wave(x)) : g.lineTo(x, wave(x));
        g.stroke();
      }
    }
  }

  private shadow(g: Ctx, cr: Creature, a: number) {
    const w = this.w;
    let x0 = Infinity,
      x1 = -Infinity,
      low = -Infinity;
    for (const i of cr.ids) {
      const x = this.creatures.px(i, a),
        y = this.creatures.py(i, a);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      low = Math.max(low, y);
    }
    if (cr.bridge) return;
    const x = (x0 + x1) / 2;
    const y = w.land!.floor(x, cr.id);
    if (!isFinite(y)) return;
    const up = Math.max(0, y - low - 5);
    g.fillStyle = `rgba(30,24,50,${0.2 / (1 + up / 60)})`;
    g.beginPath();
    g.ellipse(x, y - 1, ((x1 - x0) * 0.42) / (1 + up / 300) + 6, 5, 0, 0, Math.PI * 2);
    g.fill();
  }

  /** The line being drawn, and lines still drying: already in the colours it will be born with. */
  private wetInk(g: Ctx, wet: WetStroke[], dry: number, color: number, t: number) {
    if (!wet.length) return;
    const c = crayon(color);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const paths = wet.map((s) => {
      const p = new Path2D();
      const n = s.pts.length;
      p.moveTo(s.pts[0].x, s.pts[0].y);
      if (n === 1) p.lineTo(s.pts[0].x + 0.1, s.pts[0].y);
      for (let k = 1; k < n - 1; k++) p.quadraticCurveTo(s.pts[k].x, s.pts[k].y, (s.pts[k].x + s.pts[k + 1].x) / 2, (s.pts[k].y + s.pts[k + 1].y) / 2);
      if (n > 1) p.lineTo(s.pts[n - 1].x, s.pts[n - 1].y);
      return p;
    });
    const glow = 0.28 + 0.14 * Math.sin(t * 9) * dry;
    for (const p of paths) {
      g.globalAlpha = glow + 0.3 * dry;
      g.strokeStyle = c.deep;
      g.lineWidth = PEN.maxWidth + LOOK.edge * 2 + 9 + 5 * dry;
      g.stroke(p);
    }
    g.globalAlpha = 1;
    g.strokeStyle = LOOK.edgeColor;
    g.lineWidth = PEN.maxWidth + LOOK.edge * 2;
    for (const p of paths) g.stroke(p);
    g.fillStyle = mix('#1E1E22', c.deep, 0.12);
    for (const s of wet) {
      const n = s.pts.length;
      const ws = s.width && s.width.length === n ? s.width : strokeWidths(s.pts);
      const xs = new Float32Array(n),
        ys = new Float32Array(n),
        q = new Float32Array(n);
      for (let k = 0; k < n; k++) (xs[k] = s.pts[k].x), (ys[k] = s.pts[k].y), (q[k] = widthPx(ws[k]));
      ribbon(g, xs, ys, q, 0, n, 6, 6);
    }
  }

  /** The name, slapped over a newborn like a label. */
  private drawPlates(g: Ctx, v: View, a: number, t: number) {
    this.plates = this.plates.filter((p) => t - p.t0 < p.life && this.w.creatures[p.cr]?.alive);
    for (const p of this.plates) {
      const age = t - p.t0;
      if (age < 0) continue;
      const cr = this.w.creatures[p.cr];
      const hv = this.creatures.headView(cr, a);
      let top = Infinity;
      for (const i of cr.ids) top = Math.min(top, this.creatures.py(i, a));
      // never over his head: he has something to say about it
      const gh = this.guy.head;
      if (this.w.guy?.alive && Math.abs(gh.x - hv.hx) < 170 && gh.y < top + 60) top = Math.min(top, gh.y - 46);
      const c = crayon(cr.color);
      const slap = Math.min(1, age / 0.15);
      const s = slap < 1 ? 1.6 - 0.72 * slap : age < 0.24 ? 0.88 + 0.12 * ((age - 0.15) / 0.09) : 1;
      const out = Math.max(0, (age - p.life + 0.25) / 0.25);
      g.save();
      g.font = '36px "Gochi Hand", cursive';
      const w1 = g.measureText(p.title).width;
      g.font = '21px "Patrick Hand", cursive';
      const w2 = p.sub ? g.measureText(p.sub).width : 0;
      const W = Math.max(w1, w2) + 40,
        H = p.sub ? 76 : 52;
      const x = Math.max(v.x + W / 2 + 12, Math.min(v.x + v.w - W / 2 - 12, hv.hx));
      const y = Math.max(v.y + H / 2 + 100, Math.min(top - 14, hv.hy - hv.r - 20) - H / 2 - 30);
      g.translate(x, y - out * 26);
      g.rotate(p.tilt + out * 0.3);
      g.scale(s, s);
      g.globalAlpha = Math.min(1, slap * 2) * (1 - out);
      g.fillStyle = 'rgba(40,30,50,.2)';
      g.beginPath();
      g.roundRect(-W / 2 + 3, -H / 2 + 5, W, H, 12);
      g.fill();
      g.fillStyle = '#FFFFFF';
      g.strokeStyle = c.deep;
      g.lineWidth = 5;
      g.beginPath();
      g.roundRect(-W / 2, -H / 2, W, H, 12);
      g.fill();
      g.stroke();
      g.fillStyle = COLORS.felt;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '36px "Gochi Hand", cursive';
      g.fillText(p.title, 0, p.sub ? -13 : 2);
      if (p.sub) {
        g.fillStyle = '#6B6672';
        g.font = '21px "Patrick Hand", cursive';
        g.fillText(p.sub, 0, 19);
      }
      g.restore();
    }
  }
}
