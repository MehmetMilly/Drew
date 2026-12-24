// Paints a creature: a paper-white edge so it pops off any page, watercolour that floods its
// closed shapes at birth, the player's own lines on top, the marks drawn inside it, tape
// where something was stuck on later, and a face that acts.
import { COLORS, FACE, LOOK, PEN } from '../tuning';
import type { World } from '../sim/world';
import type { Anchor, Creature, RoomPart } from '../sim/creature';
import { isBlinking } from '../sim/brain';
import { hashNoise } from '../sim/rng';
import { ribbon, widthPx } from './graphite';
import { boil1 } from './boil';
import { crayon, mix, washPattern, type Crayon } from './crayons';
import { drawFace, FaceRig, lidColor, moodOf, type EyeView, type FaceView, type Mood } from './face';

type Ctx = CanvasRenderingContext2D;

const MAXP = 16384;
const XS = new Float32Array(MAXP),
  YS = new Float32Array(MAXP),
  WS = new Float32Array(MAXP);

/** Affine map from where things were drawn to where they are now. */
interface Map2 {
  a: number;
  b: number;
  c: number;
  d: number;
  x: number;
  y: number;
}

export interface HeadView {
  hx: number;
  hy: number;
  angle: number;
  r: number;
  er: number;
}

interface Look {
  rig: FaceRig;
  /** colour patches it had last frame: losing one spills it */
  rooms: number;
  hv: HeadView;
  /** plasters: stuck to particle i, turned like the line from i to j */
  plasters: { i: number; j: number; turn: number }[];
  /** what the road did to its face, and when */
  marks: { kind: Mark; at: number }[];
}
/** soot from a bomb, a rejection stamped on the forehead, a bump on the head, a party hat */
export type Mark = 'soot' | 'nope' | 'bump' | 'hat' | 'shades' | 'bowl' | 'crown';

export interface Spill {
  x: number;
  y: number;
  n: number;
  color: number;
  t: number;
}

export class CreaturePainter {
  private looks = new WeakMap<Creature, Look>();
  private ink = '#222226';
  /** colour knocked out of creatures since the last call to takeSpills */
  private spills: Spill[] = [];

  constructor(public w: World) {}

  takeSpills(): Spill[] {
    const s = this.spills;
    this.spills = [];
    return s;
  }

  look(cr: Creature): Look {
    let l = this.looks.get(cr);
    if (!l) this.looks.set(cr, (l = { rig: new FaceRig(), rooms: 0, hv: { hx: 0, hy: 0, angle: 0, r: 20, er: 9 }, plasters: [], marks: [] }));
    return l;
  }

  /** Old wounds: a plaster on the nearest bit of line to each spot (world px, as it stands now). */
  patch(cr: Creature, spots: { x: number; y: number }[]) {
    const P = this.w.P;
    const L = this.look(cr);
    for (const s of spots) {
      const near = cr.ids.slice().sort((a, b) => (P.x[a] - s.x) ** 2 + (P.y[a] - s.y) ** 2 - (P.x[b] - s.x) ** 2 - (P.y[b] - s.y) ** 2);
      if (near.length < 2 || L.plasters.some((q) => q.i === near[0])) continue;
      L.plasters.push({ i: near[0], j: near[1], turn: 0.5 * hashNoise(near[0], 6) + (L.plasters.length % 2 ? 0.7 : -0.7) });
    }
  }

  /** Something happened to its face, and it shows from now on. */
  mark(cr: Creature, kind: Mark) {
    const L = this.look(cr);
    L.marks = L.marks.filter((m) => m.kind !== kind);
    L.marks.push({ kind, at: this.w.t });
  }

  px(i: number, a: number) {
    const P = this.w.P;
    return P.sx[i] + (P.x[i] - P.sx[i]) * a;
  }
  py(i: number, a: number) {
    const P = this.w.P;
    return P.sy[i] + (P.y[i] - P.sy[i]) * a;
  }

  // ------------------------------------------------------------- where things are

  private fit(an: Anchor, a: number): Map2 {
    const n = an.ids.length || 1;
    let cx = 0,
      cy = 0,
      qx = 0,
      qy = 0;
    an.ids.forEach((i, k) => {
      cx += an.ax[k];
      cy += an.ay[k];
      qx += this.px(i, a);
      qy += this.py(i, a);
    });
    cx /= n;
    cy /= n;
    qx /= n;
    qy /= n;
    let sxx = 1e-3,
      sxy = 0,
      syy = 1e-3,
      txx = 0,
      txy = 0,
      tyx = 0,
      tyy = 0;
    an.ids.forEach((i, k) => {
      const ux = an.ax[k] - cx,
        uy = an.ay[k] - cy,
        vx = this.px(i, a) - qx,
        vy = this.py(i, a) - qy;
      sxx += ux * ux;
      sxy += ux * uy;
      syy += uy * uy;
      txx += vx * ux;
      txy += vx * uy;
      tyx += vy * ux;
      tyy += vy * uy;
    });
    const det = sxx * syy - sxy * sxy;
    if (n < 3 || det < 1e-3 * sxx * syy) return { a: 1, b: 0, c: 0, d: 1, x: qx - cx, y: qy - cy };
    const m = { a: (txx * syy - txy * sxy) / det, b: (tyx * syy - tyy * sxy) / det, c: (txy * sxx - txx * sxy) / det, d: (tyy * sxx - tyx * sxy) / det, x: 0, y: 0 };
    // a badly crushed patch would shear the face into nonsense: keep it near the size it was drawn
    for (const [p, q] of [['a', 'b'], ['c', 'd']] as const) {
      const L = Math.hypot(m[p], m[q]) || 1e-6;
      const k = Math.max(0.6, Math.min(1.35, L)) / L;
      m[p] *= k;
      m[q] *= k;
    }
    m.x = qx - m.a * cx - m.c * cy;
    m.y = qy - m.b * cx - m.d * cy;
    return m;
  }

  /** Centre, tilt and size of the head. */
  headView(cr: Creature, a: number): HeadView {
    const P = this.w.P;
    const ids = cr.head.ids;
    let hx = 0,
      hy = 0,
      angle = 0;
    const r = cr.head.r;
    if (cr.head.kind !== 'point') {
      let rcx = 0,
        rcy = 0;
      for (const i of ids) {
        hx += this.px(i, a);
        hy += this.py(i, a);
        rcx += P.rx[i];
        rcy += P.ry[i];
      }
      const n = ids.length;
      hx /= n;
      hy /= n;
      rcx /= n;
      rcy /= n;
      let sc = 0,
        ss = 0;
      for (const i of ids) {
        const rx = (P.rx[i] - rcx) * cr.flip,
          ry = P.ry[i] - rcy,
          qx = this.px(i, a) - hx,
          qy = this.py(i, a) - hy;
        sc += rx * qx + ry * qy;
        ss += rx * qy - ry * qx;
      }
      angle = Math.atan2(ss, sc);
      // the outline's average is not where a face belongs: use the roomiest spot, as read
      if (cr.head.kind === 'room') {
        const room = cr.rooms[cr.head.loop];
        const m = this.fit(room.anchor, a);
        hx = m.a * room.fx + m.c * room.fy + m.x;
        hy = m.b * room.fx + m.d * room.fy + m.y;
      }
      // a roller's eyes stay level while its body turns over, like a hamster in a ball
      if (cr.gait === 'roll' && !cr.drawn) angle = 0;
    } else {
      const i = cr.head.point;
      hx = this.px(i, a);
      hy = this.py(i, a) - r * 0.6;
      angle = ((cr as Creature & { angle?: number }).angle ?? 0) * (1 - cr.stats.balance);
    }
    const er = cr.head.kind === 'point' ? Math.max(8, Math.min(13, r * 0.55)) : Math.max(FACE.eyeMin, Math.min(FACE.eyeMax, r * FACE.eyeK));
    return { hx, hy, angle, r, er };
  }

  // ------------------------------------------------------------------- drawing

  /** Outline points of a colour patch, now. */
  /** Where corner `k` of a coloured area is now. */
  private corner(r: RoomPart, k: number, a: number): [number, number] {
    const i = r.pa[k],
      j = r.pb[k];
    const ax = this.px(i, a),
      ay = this.py(i, a);
    const dx = this.px(j, a) - ax,
      dy = this.py(j, a) - ay;
    const L = Math.hypot(dx, dy) || 1;
    return [ax + dx * r.t[k] - (dy / L) * r.off[k], ay + dy * r.t[k] + (dx / L) * r.off[k]];
  }

  /** The box around everything painted: ink, and colour that reaches past it. */
  extent(cr: Creature): { x0: number; y0: number; x1: number; y1: number } {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    const add = (x: number, y: number) => {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    };
    for (const i of cr.ids) add(this.px(i, 1), this.py(i, 1));
    for (const r of cr.rooms) for (let k = 0; k < r.n; k++) add(...this.corner(r, k, 1));
    return { x0, y0, x1, y1 };
  }

  private roomPath(g: Ctx, r: RoomPart, a: number) {
    const n = r.n;
    if (n < 3) return;
    const at = (k: number) => this.corner(r, k, a);
    let [px, py] = at(n - 1);
    let [x, y] = at(0);
    g.moveTo((px + x) / 2, (py + y) / 2);
    for (let k = 0; k < n; k++) {
      const [nx, ny] = at((k + 1) % n);
      g.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
      px = x;
      py = y;
      x = nx;
      y = ny;
    }
    g.closePath();
  }

  /** Walk every live piece of this creature's lines, calling back with ready ribbons. */
  private lines(cr: Creature, a: number, frame: number, each: (n: number, closed: boolean, color: number) => void) {
    const w = this.w,
      P = w.P,
      C = w.C;
    for (const si of cr.skins) {
      const sk = w.skins[si];
      let n = 0;
      const flush = () => {
        if (n > 0) each(n, sk.closed && n === sk.n, sk.color);
        n = 0;
      };
      let lc = 1,
        ls = 0,
        lx = 0,
        ly = 0;
      if (sk.lump) {
        const L = sk.lump;
        if (!P.isAlive(L.centre) || P.owner[L.centre] !== cr.id) continue;
        lx = this.px(L.centre, a);
        ly = this.py(L.centre, a);
        let sc = 0,
          ss = 0;
        for (const i of L.ring) {
          const rx = (P.rx[i] - P.rx[L.centre]) * cr.flip,
            ry = P.ry[i] - P.ry[L.centre],
            qx = this.px(i, a) - lx,
            qy = this.py(i, a) - ly;
          sc += rx * qx + ry * qy;
          ss += rx * qy - ry * qx;
        }
        const th = Math.atan2(ss, sc);
        lc = Math.cos(th);
        ls = Math.sin(th);
      }
      let s = 0;
      for (let k = 0; k < sk.n; k++) {
        if (k > 0) s += Math.hypot(sk.dx[k] - sk.dx[k - 1], sk.dy[k] - sk.dy[k - 1]);
        let x: number, y: number;
        if (sk.lump) {
          const dx = (sk.dx[k] - sk.lump.rcx) * cr.flip,
            dy = sk.dy[k] - sk.lump.rcy;
          x = lx + dx * lc - dy * ls;
          y = ly + dx * ls + dy * lc;
        } else {
          const pa = sk.pa[k],
            pb = sk.pb[k],
            cid = sk.cid[k];
          if (!P.isAlive(pa) || !P.isAlive(pb) || P.owner[pa] !== cr.id || (cid >= 0 && C.dead[cid])) {
            flush();
            continue;
          }
          const ax = this.px(pa, a),
            ay = this.py(pa, a),
            dx = this.px(pb, a) - ax,
            dy = this.py(pb, a) - ay;
          const L = Math.hypot(dx, dy) || 1;
          x = ax + dx * sk.t[k] - (dy / L) * sk.off[k];
          y = ay + dy * sk.t[k] + (dx / L) * sk.off[k];
        }
        XS[n] = x + boil1(sk.stroke * 2 + 1, s, frame) * LOOK.boilAmp;
        YS[n] = y + boil1(sk.stroke * 2 + 2, s, frame) * LOOK.boilAmp;
        WS[n] = widthPx(sk.width[k]);
        n++;
        if (n >= MAXP - 1) flush();
      }
      flush();
    }
  }

  /** Paint one creature completely. `dt` is real seconds since the last frame (faces ease in it). */
  draw(g: Ctx, cr: Creature, o: { alpha: number; realT: number; dt: number; frame: number; foe?: boolean; rest?: Mood; mood?: Mood }) {
    const w = this.w,
      a = o.alpha;
    const L = this.look(cr);
    const c = crayon(cr.color);
    const age = w.t - cr.bornAt;
    // drawn facing the other way: it wakes as drawn, then swings round like a page turning
    const turn = cr.turned ? Math.max(0, Math.min(1, (age - LOOK.turnAt) / LOOK.turnT)) : 1;
    if (turn < 1) {
      let x0 = Infinity,
        x1 = -Infinity;
      for (const i of cr.ids) (x0 = Math.min(x0, this.px(i, a))), (x1 = Math.max(x1, this.px(i, a)));
      const cx = (x0 + x1) / 2;
      const k = -Math.cos(Math.PI * turn * turn * (3 - 2 * turn));
      g.save();
      g.translate(cx, 0);
      g.scale(Math.abs(k) < 0.08 ? 0.08 * (k < 0 ? -1 : 1) : k, 1);
      g.translate(-cx, 0);
    }
    this.paint(g, cr, o, L, c, age);
    if (turn < 1) g.restore();
  }

  private paint(g: Ctx, cr: Creature, o: { alpha: number; realT: number; dt: number; frame: number; foe?: boolean; rest?: Mood; mood?: Mood }, L: Look, c: Crayon, age: number) {
    const w = this.w,
      a = o.alpha;
    const line = o.foe ? COLORS.felt : mix('#1E1E22', c.deep, 0.12);
    this.ink = line;

    // ---- gather the lines once: a path for the edge, ribbons for the ink
    const edge = new Path2D();
    const wax = new Map<number, Path2D>();
    let any = false;
    const ribbons: { n: number; closed: boolean; color: number; xs: Float32Array; ys: Float32Array; ws: Float32Array }[] = [];
    this.lines(cr, a, o.frame, (n, closed, color) => {
      any = true;
      edge.moveTo(XS[0], YS[0]);
      for (let k = 1; k < n; k += k + 2 < n ? 2 : 1) edge.lineTo(XS[k], YS[k]);
      if (closed) edge.closePath();
      ribbons.push({ n, closed, color, xs: XS.slice(0, n), ys: YS.slice(0, n), ws: WS.slice(0, n) });
      void wax;
    });
    if (!any) return;
    const rooms = cr.rooms.filter((r) => r.n >= 4);
    const fills = new Path2D() as unknown as Ctx & Path2D;
    for (const r of rooms) this.roomPath(fills, r, a);

    // colour lost since last frame spills out where it was
    if (rooms.length < L.rooms && age > 0.5) this.spills.push({ x: L.hv.hx, y: L.hv.hy, n: L.rooms - rooms.length, color: cr.color, t: w.t });
    L.rooms = rooms.length;

    g.lineCap = 'round';
    g.lineJoin = 'round';
    // ---- a bleed of its colour, then a cut-paper edge
    if (!o.foe) {
      const grow = Math.min(1, Math.max(0, age / 0.5));
      g.globalAlpha = 0.34 * grow;
      g.strokeStyle = c.deep;
      g.lineWidth = PEN.maxWidth + LOOK.edge * 2 + 7;
      g.stroke(edge);
      g.globalAlpha = 1;
      g.strokeStyle = LOOK.edgeColor;
      g.fillStyle = LOOK.edgeColor;
      g.lineWidth = PEN.maxWidth + LOOK.edge * 2;
      g.stroke(edge);
      if (rooms.length) g.fill(fills, 'nonzero');
    }

    // ---- watercolour
    if (rooms.length && !o.foe) this.wash(g, cr, rooms, fills, c, age, a);
    else if (rooms.length) {
      g.fillStyle = '#3A3036';
      g.fill(fills, 'nonzero');
    }

    // ---- ink
    for (const r of ribbons) {
      g.fillStyle = o.foe || r.color === cr.color ? line : crayon(r.color).wax;
      ribbon(g, r.xs, r.ys, r.ws, 0, r.n, 7, 8, r.closed);
    }
    this.drawMarks(g, cr, a, o.frame, L.rig, age);
    this.drawTapes(g, cr, a);
    for (const q of L.plasters) {
      if (w.P.owner[q.i] !== cr.id || w.P.owner[q.j] !== cr.id) continue;
      const x = this.px(q.i, a),
        y = this.py(q.i, a);
      g.save();
      g.translate(x, y);
      g.rotate(Math.atan2(this.py(q.j, a) - y, this.px(q.j, a) - x) + q.turn);
      plaster(g);
      g.restore();
    }

    // ---- face
    const hv = this.headView(cr, a);
    L.hv = hv;
    L.rig.step(o.dt, o.mood ?? moodOf(cr, o.rest ?? restMood(cr)));
    const v = this.faceView(cr, hv, a);
    drawFace(g, cr, L.rig, { ...v, blinking: isBlinking(w, cr), frame: o.frame, t: o.realT, age: age - LOOK.eyesAfter, lid: o.foe ? '#3A3036' : lidColor(c, cr.head.kind === 'room' && rooms.length > 0), ink: line });
    if (L.marks.length) {
      const R = Math.max(18, Math.min(60, hv.r));
      for (const m of L.marks) {
        g.save();
        g.translate(v.x, v.y);
        g.rotate(v.angle);
        roadMark(g, m.kind, R, v.er, w.t - m.at, o.realT);
        g.restore();
      }
    }
  }

  private wash(g: Ctx, cr: Creature, rooms: RoomPart[], path: Path2D, c: Crayon, age: number, a: number) {
    // (the wash runs a little under the line, so no paper shows between them)
    const under = Math.min(1, Math.max(0, (age - LOOK.bloom * 0.5) / 0.25));
    if (under > 0) {
      g.globalAlpha = under;
      g.strokeStyle = c.fill;
      g.lineWidth = LOOK.washUnder;
      g.stroke(path);
      g.globalAlpha = 1;
    }
    g.save();
    if (age < LOOK.bloom + 0.3) {
      // colour bursts from the middle of each shape and floods to its edges
      const blob = new Path2D();
      rooms.forEach((r, k) => {
        const u = Math.max(0, Math.min(1, (age - k * 0.05) / LOOK.bloom));
        if (u <= 0) return;
        const e = 1 - Math.pow(1 - u, 2.6);
        let mx = 0,
          my = 0,
          R = 0;
        for (let q = 0; q < r.n; q += 2) (mx += this.px(r.pa[q], a)), (my += this.py(r.pa[q], a));
        mx /= Math.ceil(r.n / 2);
        my /= Math.ceil(r.n / 2);
        for (let q = 0; q < r.n; q += 2) R = Math.max(R, Math.hypot(this.px(r.pa[q], a) - mx, this.py(r.pa[q], a) - my));
        R = R * 1.35 * e + 2;
        for (let q = 0; q <= 26; q++) {
          const an = (q / 26) * Math.PI * 2;
          const rr = R * (1 + 0.24 * (1 - u) * hashNoise(k + 5, q % 26) + 0.1 * (1 - u) * Math.sin(an * 3 + k));
          const x = mx + Math.cos(an) * rr,
            y = my + Math.sin(an) * rr;
          if (q) blob.lineTo(x, y);
          else blob.moveTo(x, y);
        }
        blob.closePath();
      });
      g.clip(blob);
    }
    g.clip(path, 'nonzero');
    // the wash is fixed to the body, so it turns with it
    const hv = this.look(cr).hv;
    const pat = washPattern(g, c);
    const i0 = rooms[0].pa[0];
    const ang = ((cr as Creature & { angle?: number }).angle ?? 0) * (cr.rolling ? 1 : 1 - cr.stats.balance);
    pat.setTransform(new DOMMatrix().translateSelf(this.px(i0, a), this.py(i0, a)).rotateSelf((ang * 180) / Math.PI).translateSelf((cr.seed % 211) + 0, cr.seed % 173));
    void hv;
    g.fillStyle = pat;
    g.fill(path, 'nonzero');
    // pigment pools along the line, and a wet shine sits away from it
    g.strokeStyle = c.deep;
    g.globalAlpha = 0.3;
    g.lineWidth = 26;
    g.stroke(path);
    g.globalAlpha = 0.32;
    g.lineWidth = 13;
    g.stroke(path);
    g.restore();
    g.globalAlpha = 1;
  }

  private drawMarks(g: Ctx, cr: Creature, a: number, frame: number, rig: FaceRig, age: number) {
    if (!cr.marks.length) return;
    const maps = new Map<Anchor, Map2>();
    const eyesOpen = age > LOOK.eyesAfter;
    const rest = Math.abs(rig.now.curve - 0.45) < 0.2 && rig.now.open < 0.1 && rig.talk < 0.05;
    for (const m of cr.marks) {
      // the drawn face is played by the rig once it wakes up
      if (cr.drawn && m.role === 'eye' && eyesOpen) continue;
      if (cr.drawn && m.role === 'mouth' && eyesOpen && !rest) continue;
      let t = maps.get(m.anchor);
      if (!t) maps.set(m.anchor, (t = this.fit(m.anchor, a)));
      const n = Math.min(m.x.length, MAXP - 1);
      let s = 0;
      for (let k = 0; k < n; k++) {
        if (k) s += Math.hypot(m.x[k] - m.x[k - 1], m.y[k] - m.y[k - 1]);
        XS[k] = t.a * m.x[k] + t.c * m.y[k] + t.x + boil1(m.serial * 2 + 1, s, frame) * LOOK.boilAmp;
        YS[k] = t.b * m.x[k] + t.d * m.y[k] + t.y + boil1(m.serial * 2 + 2, s, frame) * LOOK.boilAmp;
        WS[k] = widthPx(m.width[k]) * 0.72;
      }
      g.fillStyle = m.color === cr.color ? this.ink : crayon(m.color).wax;
      ribbon(g, XS, YS, WS, 0, n, 5, 6);
    }
  }

  /** Strips of masking tape over the joins of parts stuck on later. */
  private drawTapes(g: Ctx, cr: Creature, a: number) {
    const C = this.w.C;
    for (const t of cr.tapes) {
      if (C.dead[t.c]) continue;
      const i = C.a[t.c],
        j = C.b[t.c];
      const x = (this.px(i, a) + this.px(j, a)) / 2,
        y = (this.py(i, a) + this.py(j, a)) / 2;
      const ang = Math.atan2(this.py(j, a) - this.py(i, a), this.px(j, a) - this.px(i, a)) + Math.PI / 2 + hashNoise(t.c, 4) * 0.35;
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      tape(g, LOOK.tapeW, LOOK.tapeH, t.c);
      g.restore();
    }
  }

  private faceView(cr: Creature, hv: HeadView, a: number): Omit<FaceView, 'blinking' | 'frame' | 't' | 'age' | 'lid' | 'ink'> {
    const d = cr.drawn;
    if (d && d.anchor.ids.length >= 3) {
      const m = this.fit(d.anchor, a);
      const at = (x: number, y: number): [number, number] => [m.a * x + m.c * y + m.x, m.b * x + m.d * y + m.y];
      const kx = Math.hypot(m.a, m.b),
        ky = Math.hypot(m.c, m.d);
      const angle = Math.atan2(-m.c, m.d); // where "up" went
      const pts = d.eyes.length ? d.eyes : [];
      let ox = 0,
        oy = 0;
      for (const e of pts) {
        const [x, y] = at(e.x, e.y);
        ox += x;
        oy += y;
      }
      if (pts.length) (ox /= pts.length), (oy /= pts.length);
      else (ox = hv.hx), (oy = hv.hy);
      const co = Math.cos(-angle),
        si = Math.sin(-angle);
      const local = (x: number, y: number): [number, number] => [(x - ox) * co - (y - oy) * si, (x - ox) * si + (y - oy) * co];
      let eyes: EyeView[] = pts.map((e) => {
        const [x, y] = local(...at(e.x, e.y));
        const open = e.kind === 'dot' ? FACE.dotOpen : 1;
        // dabs and dashes open into round eyes; a drawn ring keeps its own proportions
        const s = e.kind === 'dot' ? Math.max(e.rx, e.ry) * 0.6 + Math.min(e.rx, e.ry) * 0.4 : 0;
        const rx = e.kind === 'dot' ? s : e.rx,
          ry = e.kind === 'dot' ? s * 1.08 : e.ry;
        const cap = hv.r * 0.4;
        return { x, y, rx: Math.max(FACE.drawnMin, Math.min(cap, rx * open)) * kx, ry: Math.max(FACE.drawnMin * 1.05, Math.min(cap, ry * open)) * ky, side: x < -0.5 ? -1 : x > 0.5 ? 1 : 0 };
      });
      // eyes that opened up must not swallow each other
      for (let q = 1; q < eyes.length; q++) {
        const g0 = Math.abs(eyes[q].x - eyes[q - 1].x);
        const s = eyes[q].rx + eyes[q - 1].rx;
        if (s > g0 * 1.06 && g0 > 4) {
          const k = (g0 * 1.06) / s;
          for (const e of [eyes[q], eyes[q - 1]]) (e.rx = Math.max(5, e.rx * k)), (e.ry = Math.max(5.5, e.ry * Math.max(k, 0.8)));
        }
      }
      let er = eyes.length ? eyes.reduce((s, e) => s + Math.min(e.rx, e.ry), 0) / eyes.length : hv.er;
      let mouth: FaceView['mouth'] = null;
      if (d.mouth) {
        const [x, y] = local(...at(d.mouth.x, d.mouth.y));
        mouth = { x, y, w: Math.max(9, d.mouth.w * kx), restCurve: d.mouth.curve, open: d.mouth.open };
      }
      if (!eyes.length) {
        // only a mouth was drawn: the game's eyes go above it
        eyes = pair(hv.er);
        const my = mouth ? mouth.y : 0;
        for (const e of eyes) (e.x += mouth ? mouth.x : 0), (e.y = Math.min(-hv.er * 0.4, my - hv.er * 2));
        er = hv.er;
      }
      if (!mouth) {
        const span = eyes.length > 1 ? Math.abs(eyes[eyes.length - 1].x - eyes[0].x) : er * 2;
        mouth = { x: eyes.length > 1 ? (eyes[0].x + eyes[eyes.length - 1].x) / 2 : 0, y: Math.max(...eyes.map((e) => e.y + e.ry)) + Math.max(er * 0.75, span * 0.22), w: Math.max(er * 1.5, Math.min(hv.r * 0.8, span * 0.7)), restCurve: 0.45, open: false };
        const [, bottom] = local(hv.hx, hv.hy + hv.r * 0.75);
        mouth.y = Math.min(mouth.y, Math.max(bottom, eyes[0].y + er * 1.1));
      }
      return { x: ox, y: oy, angle, er, eyes, mouth, drawnMouth: !!d.mouth };
    }
    const er = hv.er;
    const side = cr.face.side * hv.r * LOOK.faceTurn;
    const point = cr.head.kind === 'point';
    const eyes = pair(er);
    const up = point ? 0 : -Math.min(hv.r * 0.14, er * 0.5);
    for (const e of eyes) (e.y += up), (e.x += point ? 0 : side * 0.6);
    return { x: hv.hx + (point ? 0 : side * 0.4), y: hv.hy, angle: hv.angle, er, eyes, mouth: { x: point ? 0 : side * 0.7, y: up + er * (point ? 1.7 : 1.75), w: er * (point ? 1.3 : 1.9), restCurve: 0.45, open: false }, drawnMouth: false };
  }
}

function pair(er: number): EyeView[] {
  return [-1, 1].map((side) => ({ x: side * er * 1.08, y: 0, rx: er * 0.94, ry: er * 1.08, side }));
}

/** How a creature feels when nothing is happening: from the way it was drawn. */
export function restMood(cr: Creature): Mood {
  const t = cr.temper;
  return t === 'proud' ? 'proud' : t === 'sleepy' ? 'sleepy' : t === 'jumpy' ? 'worried' : t === 'grumpy' ? 'determined' : 'calm';
}

/** `R` the head's radius, `er` an eye's, at the middle between the eyes. */
function roadMark(g: Ctx, kind: Mark, R: number, er: number, age: number, t: number) {
  if (kind === 'soot') {
    // a black face that wears off to a few smudges
    const k = 0.3 + 0.5 * Math.max(0, 1 - age / 5);
    g.fillStyle = `rgba(38,32,44,${k})`;
    for (const [x, y, r, q] of [[-0.62, 0.2, 0.34, 1], [0.58, -0.22, 0.4, 2], [0.1, 0.62, 0.3, 3], [-0.2, -0.6, 0.3, 4]]) {
      g.beginPath();
      for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * Math.PI * 2,
          rr = R * r * (1 + 0.3 * hashNoise(i % 10, q, 12));
        i ? g.lineTo(x * R + Math.cos(a) * rr, y * R + Math.sin(a) * rr * 0.8) : g.moveTo(x * R + Math.cos(a) * rr, y * R + Math.sin(a) * rr * 0.8);
      }
      g.fill();
    }
    if (age < 4)
      for (let k = 0; k < 3; k++) {
        const u = (t * 0.6 + k / 3) % 1;
        g.fillStyle = `rgba(110,102,118,${0.55 * (1 - u) * (1 - age / 4)})`;
        g.beginPath();
        g.arc(Math.sin(u * 7 + k * 2) * 10, -R * 0.9 - u * 70, 5 + 9 * u, 0, 7);
        g.fill();
      }
  } else if (kind === 'nope') {
    const s = age < 0.12 ? 1.8 - 6.6 * age : 1;
    g.translate(R * 0.1, -er * 1.1 - R * 0.36);
    g.rotate(-0.16);
    g.scale(s, s);
    const f = Math.max(17, R * 0.62);
    g.font = `${f}px "Gochi Hand", cursive`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const W = g.measureText('NOPE').width / 2 + f * 0.22;
    g.fillStyle = 'rgba(255,255,255,.8)';
    g.strokeStyle = '#E23B2E';
    g.lineWidth = Math.max(2.4, f * 0.11);
    g.beginPath();
    g.roundRect(-W, -f * 0.55, W * 2, f * 1.1, 4);
    g.fill();
    g.stroke();
    g.fillStyle = '#E23B2E';
    g.fillText('NOPE', 0, f * 0.05);
  } else if (kind === 'bump') {
    const up = Math.min(1, age / 0.35),
      h = R * 0.62 * (1 - Math.pow(1 - up, 3)) * (1 + 0.06 * Math.sin(t * 5));
    g.translate(R * 0.22, -R * 0.82);
    g.fillStyle = '#F28C8C';
    g.strokeStyle = '#1E1E22';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-R * 0.3, 0);
    g.bezierCurveTo(-R * 0.34, -h * 1.25, R * 0.34, -h * 1.25, R * 0.3, 0);
    g.fill();
    g.stroke();
    if (age < 5)
      for (let k = 0; k < 3; k++) {
        const a = t * 4 + (k * Math.PI * 2) / 3;
        star(g, Math.cos(a) * R * 0.7, -h - 8 + Math.sin(a) * 6, 6);
      }
  } else if (kind === 'shades') {
    const s = age < 0.18 ? -40 * (1 - age / 0.18) : 0;
    const e = Math.max(9, er * 1.25);
    g.translate(0, s);
    g.strokeStyle = '#1E1E22';
    g.lineWidth = Math.max(3, e * 0.28);
    g.beginPath();
    g.moveTo(-e * 2.3, -e * 0.5);
    g.lineTo(e * 2.3, -e * 0.5);
    g.stroke();
    for (const q of [-1, 1]) {
      g.fillStyle = '#1E1E22';
      g.beginPath();
      g.roundRect(q * e * 1.12 - e, -e * 0.7, e * 2, e * 1.5, [e * 0.2, e * 0.2, e * 0.75, e * 0.75]);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,.75)';
      g.lineWidth = e * 0.18;
      g.beginPath();
      g.moveTo(q * e * 1.12 - e * 0.45, e * 0.2);
      g.lineTo(q * e * 1.12 + e * 0.05, -e * 0.4);
      g.stroke();
    }
  } else if (kind === 'bowl') {
    const r = R * 1.28 * Math.min(1, 0.6 + age * 3);
    g.fillStyle = 'rgba(140,205,245,.34)';
    g.beginPath();
    g.arc(0, 0, r, Math.PI * 0.02, Math.PI * 0.98);
    g.fill();
    g.beginPath();
    for (let k = 0; k <= 16; k++) g.lineTo(-r + (k / 16) * r * 2, -r * 0.3 + Math.sin(k * 0.9 + t * 3) * 2);
    g.arc(0, 0, r, 0, Math.PI);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.95)';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(0, 0, r, -Math.PI * 0.36, Math.PI * 1.36);
    g.stroke();
    g.strokeStyle = '#1E1E22';
    g.lineWidth = 2;
    g.stroke();
    g.strokeStyle = '#fff';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, r * 0.84, Math.PI * 1.02, Math.PI * 1.25);
    g.stroke();
  } else if (kind === 'crown') {
    const w = R * 0.62,
      h = R * 0.6;
    g.translate(R * 0.04, -R * 0.84 - (age < 0.2 ? 50 * (1 - age / 0.2) : 0));
    g.rotate(0.08);
    g.fillStyle = '#F2C230';
    g.strokeStyle = '#1E1E22';
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(-w, 0);
    g.lineTo(-w * 1.1, -h);
    g.lineTo(-w * 0.45, -h * 0.5);
    g.lineTo(0, -h * 1.25);
    g.lineTo(w * 0.45, -h * 0.5);
    g.lineTo(w * 1.1, -h);
    g.lineTo(w, 0);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#E8508A';
    for (const x of [-0.5, 0, 0.5]) g.beginPath(), g.arc(x * w, -h * 0.2, R * 0.07, 0, 7), g.fill();
  } else {
    g.translate(R * 0.05, -R * 0.86);
    g.rotate(0.14);
    g.fillStyle = '#F2C230';
    g.strokeStyle = '#1E1E22';
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(-R * 0.36, 2);
    g.lineTo(0, -R * 0.95);
    g.lineTo(R * 0.36, 2);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#E8508A';
    for (const [x, y] of [[-0.1, 0.2], [0.1, 0.42], [-0.02, 0.62]]) g.beginPath(), g.arc(x * R, -R * y, R * 0.075, 0, 7), g.fill();
    star(g, 0, -R * 0.98, R * 0.2);
  }
}
function star(g: Ctx, x: number, y: number, r: number) {
  g.fillStyle = '#F2C230';
  g.strokeStyle = '#1E1E22';
  g.lineWidth = 1.6;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2,
      q = i % 2 ? r * 0.45 : r;
    i ? g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q) : g.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.closePath();
  g.fill();
  g.stroke();
}

/** A sticking plaster. */
export function plaster(g: Ctx) {
  g.fillStyle = 'rgba(60,45,30,.2)';
  g.beginPath();
  g.roundRect(-13, -4, 28, 12, 6);
  g.fill();
  g.fillStyle = '#F6CFA6';
  g.strokeStyle = '#B98A5E';
  g.lineWidth = 1.4;
  g.beginPath();
  g.roundRect(-14, -6, 28, 12, 6);
  g.fill();
  g.stroke();
  g.fillStyle = '#FBE6CF';
  g.fillRect(-5, -5.2, 10, 10.4);
  g.fillStyle = '#B98A5E';
  for (const [x, y] of [[-2, -2], [2, -2], [-2, 2], [2, 2], [-10, 0], [10, 0]]) g.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
}

export function tape(g: Ctx, w: number, h: number, key: number) {
  g.beginPath();
  // torn ends
  g.moveTo(-w / 2, -h / 2);
  g.lineTo(w / 2, -h / 2);
  for (let k = 0; k <= 4; k++) g.lineTo(w / 2 + (k % 2 ? 1.6 : -1.2) + hashNoise(key, k) * 0.8, -h / 2 + (h * k) / 4);
  for (let k = 0; k <= 4; k++) g.lineTo(-w / 2 + (k % 2 ? 1.6 : -1.2) + hashNoise(key, k + 9) * 0.8, h / 2 - (h * k) / 4);
  g.closePath();
  g.fillStyle = 'rgba(60,45,30,.18)';
  g.save();
  g.translate(1.2, 2);
  g.fill();
  g.restore();
  g.fillStyle = 'rgba(240,222,170,.93)';
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.35)';
  for (let k = 0; k < 3; k++) g.fillRect(-w / 2 + (w * (k + 0.5)) / 3, -h / 2, w / 10, h);
}
