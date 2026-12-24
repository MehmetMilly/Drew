// The app: Home and the walk on one screen, and the paper on top of them.
import { attachPen } from '../input/pen';
import { crayon, CRAYONS, crayonById } from '../render/crayons';
import { CLIP, META, WALK } from '../tuning';
import { OPENINGS, secondWind, type Friend } from '../sim/walk';
import { BIGS, type BigKind } from '../sim/big';
import { guyCentre } from '../sim/littleguy';
import { openBook } from './book';
import { openBox } from './box';
import { clipCard, dareCard, doodleCard, foughtCard, letterCard, overCard, pauseCard, settingsCard, stripCard } from './cards';
import { dareLink, dareWords, SITE, takeDare, type Dare } from './dares';
import { HOUSE_NAMES, houseLevel } from './cottage';
import { Recorder, type Segment } from './clip';
import { drawCard, type CardText } from './clipcard';
import { button, el, icon, m, Sheets, uiSound } from './dom';
import { ear, listen, type Band } from './ear';
import { WalkGame, type Companion, type Drawn, type RunEnd } from './game';
import { fit, HomePage } from './homepage';
import { letter } from './letters';
import { placeAt, PLACES, startPlace } from './scenery';
import { Screen } from './screen';
import { Album } from './album';
import { pictureAt } from './exit';
import { ending, verdict } from './says';
import { shop } from './shop';
import { addStubs, crayonBox, dayNumber, guideCrayon, inkOf, keep, newId, packInk, save, settle, today, type Doodle } from './store';
import { strangers } from './strangers';
import { aThing, inGuide, nextWish, thingOfDay } from './things';
import { guess, loadGuess } from './guessing';
import { buzz, share } from './native';

type Mode = 'home' | 'walk' | 'over' | 'band' | 'duel';

export class App {
  screen: Screen;
  game: WalkGame;
  home: HomePage;
  mode: Mode = 'walk';
  private sheets: Sheets;
  // ---- on the walk
  private hud = el('div', 'hud off');
  private metresEl = el('div', 'metres', [document.createTextNode('0'), el('small', '', ' m')]);
  private wishEl = el('div', 'under');
  private placeEl = el('div', 'place');
  private title = el('div', 'title off');
  // ---- at Home
  private dash = el('div', 'dash off');
  private bandBar = el('div', 'bandbar off');
  private toastEl = el('div', 'toast');
  private leave = button({ icon: 'close', cls: 'icon leave off', aria: 'Go home', tap: () => this.wipe(() => this.goHome()) });
  private last = 0;
  private windUsed = false;
  private counted = 0;
  /** creature id → Home id, of those who move in after this walk */
  private staying = new Map<number, string>();
  private fresh: string[] = [];
  private band: Band | null = null;
  private song = 0;
  private wiping = false;
  private rec: Recorder;
  private album: Album;
  /** how it ended, in a few words: the same ones on the card, the strip and the clip */
  private why = '';
  /** the stretches of this run worth keeping */
  private bits: Segment[] = [];
  private clipping: Promise<Blob | null> | null = null;
  /** when the first line of this run was begun, on the recorder's clock */
  private penFrom = -1;

  constructor(sky: HTMLCanvasElement, page: HTMLCanvasElement, private ui: HTMLElement) {
    this.screen = new Screen(sky, page);
    const S = save();
    this.rec = new Recorder(this.screen);
    this.sheets = new Sheets(ui);
    this.game = new WalkGame(this.screen, {
      metres: (v) => this.metres(v),
      place: (n) => this.place(n),
      born: (first) => {
        buzz(first ? 'born' : 'tap');
        if (first) this.underWay();
        const d = this.game.cast[this.game.cast.length - 1];
        if (first && d) this.album.born(`This is ${d.name}. ${d.label ? cap(verdict(d.label, d.p, 0)) : 'Nobody knows what it is.'}`, this.last);
        if (first && this.rec.running) {
          const now = this.rec.now;
          if (this.penFrom >= 0) this.bit(Math.max(this.penFrom - 0.15, now - CLIP.penMost), now - 0.05, CLIP.penSpeed);
          this.bit(now - (this.penFrom >= 0 ? 0.05 : CLIP.birthBefore), now + CLIP.birthAfter);
        }
      },
      gone: (cause, leaves) => {
        this.why = ending(cause, Math.random());
        this.album.over(`${cap(this.why)}.`, this.last, leaves, pictureAt(cause));
      },
      over: (r) => this.over(r),
      sound: (e, w) => {
        ear.on.event(e, w);
        if (this.mode === 'walk') this.album.event(e, this.last);
        if (e.type === 'guyDied' || e.type === 'out') this.bit(this.rec.now - CLIP.endBefore, this.rec.now + CLIP.endAfter);
        if (e.type === 'big') {
          S.bigs++, keep();
          this.bit(this.rec.now + CLIP.bigFrom[e.text as BigKind], this.rec.now + CLIP.bigTo[e.text as BigKind]);
        }
        if (e.type === 'boom' || e.type === 'guyDied' || e.type === 'swat' || e.type === 'choo') buzz('boom');
        else if (e.type === 'shatter' || e.type === 'stamp') buzz('knock');
      },
      pen: (v) => {
        if (this.penFrom < 0) this.penFrom = this.rec.now;
        ear.on.pen(v);
      },
      dry: () => ear.on.dry(),
      frame: (w, scale) => {
        const g = w.guy;
        const gx = g?.alive ? guyCentre(w, g).x : (w.walk?.far ?? 0);
        const E = w.walk!.eraser;
        ear.on.frame(w, scale, { scene: this.mode === 'over' ? 'over' : this.mode === 'duel' ? 'duel' : 'walk', place: PLACES.indexOf(placeAt(gx).a), drawing: this.game.drawing, paused: this.game.paused, danger: E.awakeAt < 0 ? 0 : Math.max(0, Math.min(1, 1 - (gx - E.x) / 620)), riding: !!g && g.ride >= 0 });
      },
      guess: (s) => guess(s),
      granted: (t) => this.granted(t),
      gag: (label, g) => {
        if (g.ring) ear.on.ui(g.ring);
        buzz('tap');
        const S = save();
        if (!S.tricks.includes(label)) S.tricks.push(label), keep();
      },
      fought: (won, mine, bonks) => this.fought(won, mine, bonks),
    });
    this.album = new Album(this.screen, this.game);
    this.game.taught = new Set(S.taught);
    this.game.onTaught = (k) => (S.taught.push(k), keep());
    this.home = new HomePage(this.screen, {
      tapped: (d) => (d ? this.meet(d) : this.sheets.close()),
      letter: () => this.readPost(),
      house: () => this.toast(this.houseLine()),
      sound: (e, w) => ear.on.event(e, w),
      voice: (cr, mood) => ear.on.voice(cr, mood),
      frame: (w) => ear.on.frame(w, 1, { scene: this.mode === 'band' ? 'band' : 'home', place: 0, drawing: false, paused: false, danger: 0, riding: false }),
    });
    this.home.onBandTap = (id) => {
      if (id === null || !this.band || !this.home.band?.players.some((p) => p.id === id)) return;
      if (this.band.solo(id)) ear.on.ui('pluck'), buzz('tap');
    };

    this.hud.append(this.metresEl, this.wishEl, button({ icon: 'pause', cls: 'icon pause', aria: 'Pause', tap: () => this.pause() }), this.placeEl);
    this.buildDash();
    ui.append(this.hud, this.title, this.dash, this.bandBar, this.leave, this.toastEl);
    uiSound((k) => ear.on.ui(k));

    attachPen(page, {
      toPage: (x, y) => (this.atHome ? this.home.toWorld(x, y) : this.game.toWorld(x, y)),
      down: (p, e) => {
        ear.on.unlock();
        if (this.atHome) this.home.down(p, e?.clientX ?? 0);
        else this.game.down(p);
      },
      move: (pts, _soon, e) => {
        if (this.atHome) this.home.move(pts[pts.length - 1], e?.clientX ?? 0);
        else this.game.move(pts);
      },
      up: (p, _e, cancelled) => (this.atHome ? this.home.up(p) : this.game.up(p, cancelled)),
      multiTap: (n) => n === 2 && !this.atHome && this.game.undo(),
    });
    addEventListener('pointerdown', () => ear.on.unlock(), { capture: true });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      ear.on.hush();
      if (this.mode === 'walk' && !this.game.idle) this.pause();
      if (this.mode === 'band') this.endBand();
    });
    void listen().then(() => this.volumes());
    void loadGuess();
    this.volumes();

    const link = takeDare();
    addEventListener('hashchange', () => {
      const d = takeDare();
      if (d) this.wipe(() => this.ring({ ...d, id: newId() }));
    });
    const q = import.meta.env.DEV ? new URLSearchParams(location.search) : new URLSearchParams();
    if (link) this.ring({ ...link, id: newId() });
    else if (!S.walks && !S.friends.length && !q.has('home')) this.setOff(null, +(q.get('place') ?? 0));
    else if (q.has('place')) this.setOff(null, +q.get('place')!);
    else this.goHome();
    requestAnimationFrame((t) => this.frame(t));
  }

  /** The phone's back button. False when there is nowhere further back to go. */
  goBack(): boolean {
    if (this.wiping) return true;
    const film = this.ui.querySelector<HTMLElement>('.cinema.in button');
    if (film) film.click();
    else if (this.mode === 'walk') {
      if (this.game.paused) this.sheets.close();
      else if (this.game.idle) this.wipe(() => this.goHome());
      else this.pause();
    } else if (this.mode === 'over' || this.mode === 'duel') this.wipe(() => this.goHome());
    else if (this.mode === 'band') this.endBand();
    else if (this.sheets.open) this.sheets.close();
    else return false;
    return true;
  }

  /** A dare that was tapped in a chat and opened the app. */
  openLink(url: string) {
    const i = url.indexOf('#d=');
    if (i >= 0) location.hash = url.slice(i);
  }

  private get atHome() {
    return this.mode === 'home' || this.mode === 'band';
  }

  private volumes() {
    const s = save().settings;
    ear.on.volumes(s.sound, s.music);
    document.documentElement.classList.toggle('calm', s.calm);
  }

  private frame(ms: number) {
    requestAnimationFrame((t) => this.frame(t));
    const now = ms / 1000;
    const dt = Math.min(0.1, Math.max(0, now - this.last));
    this.last = now;
    const t0 = performance.now();
    this.screen.begin();
    if (this.atHome) {
      this.band?.frame();
      if (this.home.band && this.band) this.home.band.beat = this.band.beat;
      this.home.frame(now, dt);
      if (this.mode === 'band' && this.screen.easy) this.rec.frame();
    } else {
      this.game.frame(now, dt);
      if (this.screen.easy || this.game.drawing) this.rec.frame(this.game.drawing);
      this.album.frame(now);
    }
    this.screen.adapt(performance.now() - t0);
    this.ui.classList.toggle('night', placeAt(this.atHome ? 0 : this.game.view.x + 200).a.night);
  }

  /** A crayon scribbles over the screen, and rubs away on the other side. */
  private wipe(then: () => void) {
    if (this.wiping) return;
    this.wiping = true;
    const calm = save().settings.calm;
    const W = innerWidth,
      H = innerHeight;
    const rows = Math.ceil(H / 105) + 1;
    let d = `M-80 -30`;
    for (let k = 0; k < rows; k++) d += ` L${k % 2 ? -70 : W + 70} ${k * 105 + 20} `;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'wipe');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('pathLength', '1');
    p.style.stroke = crayon(this.game.color).fill;
    svg.append(p);
    this.ui.append(svg);
    const T = calm ? 90 : 300;
    const a = p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: T, easing: 'cubic-bezier(.5,.1,.6,1)', fill: 'forwards' });
    ear.on.ui('page');
    a.onfinish = () => {
      // whatever happens on the other side, the crayon always comes off the screen
      try {
        then();
      } catch (e) {
        console.error(e);
      }
      this.wiping = false;
      const b = p.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: -1 }], { duration: T * 1.1, delay: 40, easing: 'cubic-bezier(.4,0,.5,1)', fill: 'forwards' });
      b.onfinish = () => svg.remove();
    };
  }

  // ---------------------------------------------------------------------- clips

  private bit(from: number, to: number, speed = 1) {
    if (!this.rec.running) return;
    this.bits.push([from, to, speed]);
    this.rec.hold(from, to);
  }

  private roll() {
    this.bits = [];
    this.penFrom = -1;
    this.clipping = null;
    this.rec.over = (g) => {
      if (this.mode !== 'walk' || this.game.idle) return;
      g.font = '92px "Gochi Hand", cursive';
      g.textAlign = 'left';
      g.lineJoin = 'round';
      const t = `${this.game.metresNow} m`;
      g.strokeStyle = '#fff';
      g.lineWidth = 14;
      g.strokeText(t, 40, 118);
      g.fillStyle = '#1B1B1F';
      g.fillText(t, 40, 118);
    };
    this.rec.start();
  }

  /** Put the best bits together while the card is being read. */
  private cutClip(t: CardText): (() => void) | null {
    if (!this.rec.running || !this.bits.length) return null;
    const bits = this.bits;
    const last = Math.max(...bits.map((b) => b[1]));
    // let the last bit finish first
    this.clipping = new Promise<void>((r) => setTimeout(r, Math.max(0, (last - this.rec.now) * 1000))).then(() => this.rec.cut(bits, drawCard(t)));
    return () => {
      const wait = setTimeout(() => this.toast('cutting...'), 250);
      void this.clipping!.then((b) => {
        clearTimeout(wait);
        if (!b) return this.toast('no clip this time');
        const file = new File([b], 'drew.mp4', { type: 'video/mp4' });
        clipCard(document.body, file, {
          share: async () => {
            const r = await share({ text: t.share, file });
            if (r === 'failed') this.download(file);
          },
        });
      });
    };
  }

  // ------------------------------------------------------------------- the walk

  private setOff(with_: Doodle | null, place?: number) {
    const S = save();
    this.sheets.close(true);
    this.mode = 'walk';
    this.dash.classList.add('off');
    this.windUsed = false;
    this.counted = 0;
    this.staying.clear();
    const n = S.walks;
    startPlace(place ?? (n ? dayNumber() + n : 0));
    this.game.box = crayonBox();
    this.game.taken = new Set(S.friends.map((f) => f.name));
    if (n > 1) {
      const day = today();
      if (!S.wish || S.guide[S.wish]) S.wish = S.day.last !== day ? thingOfDay(dayNumber()) : nextWish(S.guide, n, null);
    }
    this.game.novice = !n;
    this.game.wish = n > 0 ? (S.wish ??= nextWish(S.guide, n, null)) : null;
    keep();
    this.game.start(
      {
        seed: Math.floor(Math.random() * 1e9),
        friends: this.lost(),
        best: S.best,
        graves: S.graves,
        bigs: BIGS.map((_, k) => BIGS[(k + S.bigs) % BIGS.length]),
        opening: n > 1 ? OPENINGS[Math.floor(Math.random() * OPENINGS.length)].slice() : undefined,
      },
      with_ && this.companion(with_),
    );
    this.roll();
    this.album.start();
    ear.on.scene(this.game.world, 'walk');
    this.hud.classList.add('off');
    this.metresEl.firstChild!.textContent = '0';
    this.sayWish();
    this.title.textContent = '';
    if (with_) {
      this.title.classList.add('off');
      setTimeout(() => {
        if (this.mode !== 'walk') return;
        this.game.release();
        this.underWay();
      }, 500);
    } else {
      this.title.append(n ? el('p', 'ask', this.game.wish ? ['draw someone to carry him', el('b', '', `he would love ${aThing(this.game.wish)}`)] : ['draw someone to carry him']) : el('h1', '', 'Drew'));
      if (!n) this.title.append(el('p', '', 'draw someone to carry him home'));
      this.title.classList.remove('off');
    }
  }

  private underWay() {
    this.title.classList.add('off');
    if (this.mode === 'duel') return;
    this.hud.classList.remove('off');
  }

  private companion(d: Doodle): Companion {
    return { id: d.id, name: d.name, strokes: inkOf(d), color: d.color, label: d.label, p: d.p, temper: d.temper, scars: d.scars };
  }

  /** Who might be waiting in a cage: strangers first, then people from Home who wandered off. */
  private lost(): Friend[] {
    const S = save();
    const list: (Friend & { key?: string })[] = strangers()
      .filter((q) => !S.friends.some((f) => f.id === q.id))
      .map((q) => ({ name: q.name, strokes: inkOf(q), color: q.color, key: q.id }));
    const own = S.friends.filter((f) => !f.loved).map((f) => ({ name: f.name, strokes: inkOf(f), color: f.color, key: f.id }));
    const pool = list.length ? list : own;
    for (let k = pool.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [pool[k], pool[j]] = [pool[j], pool[k]];
    }
    return pool.slice(0, 5);
  }

  private sayWish() {
    this.wishEl.textContent = '';
  }

  private granted(thing: string) {
    const S = save();
    S.wishes++;
    S.wish = null;
    this.game.wish = null;
    keep();
    ear.on.ui('unlock');
    buzz('win');
    this.wishEl.classList.add('done');
    this.wishEl.textContent = '';
    this.wishEl.append(icon('star', 21), ` ${aThing(thing)}!`);
    setTimeout(() => (this.wishEl.classList.remove('done'), (this.wishEl.textContent = '')), 4500);
    const at = this.game.metresNow;
    this.nextWishAt = at + META.wishGap;
  }
  private nextWishAt = Infinity;

  private metres(v: number) {
    this.metresEl.firstChild!.textContent = String(v);
    if (v && v % 50 === 0) {
      this.metresEl.classList.remove('bump');
      void this.metresEl.offsetWidth;
      this.metresEl.classList.add('bump');
      ear.on.ui('metres');
    }
    if (v >= this.nextWishAt) {
      const S = save();
      this.nextWishAt = Infinity;
      this.game.wish = S.wish = nextWish(S.guide, S.walks, null);
      this.wishEl.classList.remove('done');
      this.sayWish();
      this.game.wishNow();
      keep();
    }
  }

  private place(name: string) {
    this.placeEl.textContent = name;
    this.placeEl.classList.remove('show');
    void this.placeEl.offsetWidth;
    this.placeEl.classList.add('show');
  }

  private pause() {
    if (this.mode !== 'walk' || this.game.paused) return;
    this.game.paused = true;
    pauseCard(this.sheets, {
      resume: () => {
        this.game.paused = false;
        this.sheets.close(true);
      },
      home: () => this.wipe(() => ((this.game.paused = false), this.goHome())),
      changed: () => this.volumes(),
    });
  }

  private over(r: RunEnd) {
    const S = save();
    this.mode = 'over';
    this.hud.classList.add('off');
    this.nextWishAt = Infinity;
    const gained = r.metres - this.counted;
    const firstTime = !this.counted;
    this.counted = Math.max(1, r.metres);
    if (firstTime) S.walks++;
    S.metres += gained;
    const best = r.metres > S.best;
    const near = best ? '' : this.nearly(r, S.best);
    if (best) S.best = r.metres;
    const day = today();
    if (S.day.last !== day) S.day = { last: day, streak: S.day.streak + 1, walked: true, best: r.metres };
    else S.day.best = Math.max(S.day.best, r.metres);
    if (r.metres > 20) S.graves = [...S.graves, { metres: r.metres, text: `${r.metres} m` }].slice(-5);
    const stubsWas = S.stubs;
    const won = firstTime ? addStubs(r.crayons) : [];
    // the Field Guide
    for (const d of r.cast) if (d.label && !d.home && inGuide(d.label) && (d.wished || d.p >= META.guideP) && !S.guide[d.label]) S.guide[d.label] = { ink: packInk(d.strokes), color: d.color, name: d.name, day };
    const prize = guideCrayon();
    if (prize) won.push(prize);
    // who comes home: whoever has a body, the wished-for first
    const list = r.cast.filter((d) => !d.home && d.somebody).sort((a, b) => +b.wished - +a.wished || +!b.at - +!a.at || b.went - a.went);
    for (const d of list) if (this.staying.has(d.id) || this.staying.size < META.keepPerWalk) this.moveIn(d);
    for (const d of r.cast) if (d.home) this.back(d, firstTime);
    const found = r.rescued.map((i) => this.adopt(i)).filter((d) => d !== null);
    keep();
    const label = this.windUsed || r.metres < 15 ? null : shop.windLabel();
    const sheet = overCard(this.sheets, { ...r, best }, new Set(this.staying.keys()), won, stubsWas, {
      again: () => this.wipe(() => this.setOff(null)),
      home: () => this.wipe(() => this.goHome([...this.staying.values()])),
      send: this.sender(r),
      why: this.why || r.cause,
      near,
      film: this.album.film(),
      wind: label ? { label, go: () => void this.wind() } : null,
      toggle: (d, stay) => (stay ? this.moveIn(d) : this.moveOut(d)),
      found,
    });
    if (best) sheet.classList.add('isbest');
    ear.on.over(best);
    if (best) setTimeout(() => (ear.on.ui('best'), buzz('knock')), 420);
    if (won.length) setTimeout(() => ear.on.ui('unlock'), 800);
  }

  /** What he nearly managed. */
  private nearly(r: RunEnd, bestWas: number): string {
    const to = 100 - (r.metres % 100);
    if (r.metres > 60 && r.metres % 1000 > 930) return `${1000 - (r.metres % 1000)} m from a house`;
    if (bestWas > 30 && r.metres <= bestWas && bestWas - r.metres <= Math.max(6, bestWas * 0.12)) return bestWas === r.metres ? 'exactly your best. exactly.' : `${bestWas - r.metres} m short of your best`;
    if (r.metres > 20 && to <= 18) return `${to} m from ${placeAt((Math.floor(r.metres / 100) + 1) * 100 * WALK.metre + 50).a.name}`;
    const wish = this.game.wish;
    if (wish && r.cast.length > 1) return `nobody drew ${aThing(wish)}`;
    if (r.rescued.length) return r.rescued.length === 1 ? 'one new friend' : `${r.rescued.length} new friends`;
    const many = r.cast.filter((d) => !d.home).length;
    return many > 2 ? `${many} drawings later` : '';
  }

  private walkCard(r: RunEnd): CardText {
    const star = r.cast.find((d) => d.wished) ?? r.cast.find((d) => d.somebody) ?? r.cast[0];
    const what = star?.label && star.p > META.sure ? aThing(star.label) : 'whatever this is';
    return { star: star ?? null, title: star?.name ?? 'Nobody', sub: what, big: `${r.metres} m`, share: `${star?.name ?? 'It'}, ${what}, made it ${r.metres} m. Drawn in Drew: ${SITE}` };
  }

  /** The way to show somebody: the strip at once, the film if there is one. */
  private sender(r: RunEnd): (() => void) | null {
    const card = this.walkCard(r);
    const film = r.metres < 5 ? null : this.cutClip(card);
    return () => {
      const pic = this.album.strip({ title: 'Drew', big: card.big, sub: `${card.title}, ${card.sub}`, site: SITE.replace(/^https:\/\/|\/$/g, '') });
      if (!pic) return film?.();
      stripCard(document.body, pic, {
        film,
        share: () =>
          pic.toBlob(async (b) => {
            if (!b) return;
            const file = new File([b], 'drew.png', { type: 'image/png' });
            if ((await share({ text: card.share, file })) === 'failed') this.download(file);
          }, 'image/png'),
      });
    };
  }

  private download(file: File) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    this.toast('saved to your downloads');
  }

  private async wind() {
    if (!(await shop.wind())) return;
    this.windUsed = true;
    this.sheets.close(true);
    secondWind(this.game.world);
    this.game.revive();
    this.mode = 'walk';
    this.hud.classList.remove('off');
  }

  private moveIn(d: Drawn) {
    const id = this.staying.get(d.id) ?? newId();
    this.staying.set(d.id, id);
    settle({ id, name: d.name, ink: packInk(d.strokes), color: d.color, label: d.label, p: d.p, born: today(), walks: 1, metres: d.went, scars: d.scars, temper: d.temper });
  }
  private moveOut(d: Drawn) {
    const id = this.staying.get(d.id);
    this.staying.delete(d.id);
    const S = save();
    S.friends = S.friends.filter((f) => f.id !== id);
    keep();
  }
  private back(d: Drawn, firstTime: boolean) {
    const f = save().friends.find((q) => q.id === d.home);
    if (!f) return;
    if (firstTime) f.walks++;
    f.metres += d.went;
    f.scars = d.scars;
  }
  private adopt(i: number): Doodle | null {
    const q = this.game.world.walk!.def.friends?.[i] as (Friend & { key?: string }) | undefined;
    const S = save();
    const g = strangers().find((s) => s.id === q?.key);
    if (!g) return S.friends.find((f) => f.id === q?.key) ?? null;
    if (!S.friends.some((f) => f.id === g.id)) {
      settle({ ...g, born: today() });
      this.fresh.push(g.id);
    }
    return g;
  }

  // ----------------------------------------------------------------------- Home

  private goHome(fresh: string[] = []) {
    this.mode = 'home';
    this.sheets.close(true);
    this.hud.classList.add('off');
    this.title.classList.add('off');
    this.leave.classList.add('off');
    this.dash.classList.remove('off', 'low');
    this.home.post = save().walks > 0 && save().letter !== today();
    const was = this.home.world ? this.houseWas : houseLevel(save().metres);
    this.home.start([...fresh, ...this.fresh]);
    this.houseWas = houseLevel(save().metres);
    this.fresh = [];
    this.dash.classList.toggle('new', !save().walks);
    ear.on.scene(this.home.world, 'home');
    if (this.houseWas > was) setTimeout(() => (this.toast(`Home is now ${HOUSE_NAMES[this.houseWas]}`), ear.on.ui('unlock')), 900);
    this.statEl.textContent = '';
    if (save().best) this.statEl.append('best ', el('b', '', `${m(save().best)} m`));
  }
  private houseWas = 0;
  private statEl = el('div', 'stat');

  private houseLine() {
    const S = save();
    const next = META.house.find((q) => S.metres < q);
    return next ? `${m(S.metres)} m walked. ${m(next - S.metres)} m to ${HOUSE_NAMES[houseLevel(S.metres) + 1]}` : `${m(S.metres)} m walked. A palace, sort of`;
  }

  private buildDash() {
    const S = this.sheets;
    const top = el('div', 'dtop', [
      button({ icon: 'gear', cls: 'icon', aria: 'Settings', tap: () => settingsCard(S, () => this.volumes(), []) }),
      el('h1', 'logo', 'Drew'),
      button({ icon: 'crayons', cls: 'icon', aria: 'Crayons', tap: () => openBox(S, { changed: () => (this.game.box = crayonBox()) }) }),
    ]);
    const low = el('div', 'dlow', [
      button({ icon: 'book', label: 'guide', cls: 'side', aria: 'Field Guide', size: 42, tap: () => (ear.on.ui('page'), openBook(S, { wish: save().wish, ask: (t) => ((save().wish = t), keep(), ear.on.ui('stick')) })) }),
      button({ label: 'walk', cls: 'btn main go', aria: 'Go for a walk', tap: () => this.wipe(() => this.setOff(null)) }),
      button({ icon: 'band', label: 'band', cls: 'side', aria: 'Play as a band', size: 42, tap: () => this.startBand() }),
    ]);
    this.dash.append(top, this.statEl, low);
    this.bandBar.append(button({ icon: 'close', cls: 'btn round', aria: 'Stop the band', tap: () => this.endBand() }), button({ icon: 'again', label: 'next song', cls: 'btn main', tap: () => this.nextSong() }), button({ icon: 'clip', cls: 'btn round', aria: 'Film the band', tap: () => this.filmBand() }), this.songEl);
  }

  private meet(d: Doodle) {
    this.dash.classList.add('low');
    doodleCard(this.sheets, d, {
      walk: () => this.wipe(() => this.setOff(d)),
      dare: () => this.dare(d),
      bye: () => {
        const S = save();
        this.home.remove(d.id);
        S.friends = S.friends.filter((f) => f.id !== d.id);
        keep();
        this.sheets.close();
      },
      renamed: (n) => {
        const cr = this.home.creatureOf(d.id);
        if (cr) cr.name = cr.firstName = n;
      },
      close: () => {
        this.home.focus = null;
        this.dash.classList.remove('low');
      },
    });
  }

  // ---------------------------------------------------------------------- dares

  /** Whoever is waiting on the scrap: from a link, or somebody from Home. */
  private foe: (Dare & { id: string }) | null = null;

  private dare(d: Doodle) {
    this.dash.classList.add('low');
    dareCard(this.sheets, d, {
      send: () => void this.send(d),
      tryIt: () => this.wipe(() => this.ring({ id: d.id, name: d.name, strokes: inkOf(d), color: d.color, label: d.label, p: d.p, temper: d.temper ?? 'sweet', wins: d.wins ?? 0, beat: '' })),
      close: () => this.dash.classList.remove('low'),
    });
  }

  private async send(d: Doodle, beat = '', lostTo = '') {
    const r = await share({ text: dareWords(d, beat, lostTo), url: dareLink(d, beat) });
    if (r === 'copied') this.toast('link copied. now paste it to a friend');
    else if (r === 'failed') return this.toast('this browser cannot share');
    else if (r === 'no') return;
    ear.on.ui('stick');
  }

  /** Two doodles, one scrap of paper. */
  private ring(foe: Dare & { id: string }) {
    this.sheets.close(true);
    this.foe = foe;
    this.mode = 'duel';
    this.dash.classList.add('off');
    this.hud.classList.add('off');
    startPlace([...foe.name].reduce((a, c) => a + c.codePointAt(0)!, 0) % 5);
    this.game.box = crayonBox();
    this.game.wish = null;
    this.game.taken = new Set([...save().friends.map((f) => f.name), foe.name]);
    this.game.startDare({ id: foe.id, name: foe.name, strokes: fit(foe.strokes, 240), color: foe.color, label: foe.label, p: foe.p, temper: foe.temper, scars: [] }, Math.floor(Math.random() * 1e9));
    this.roll();
    ear.on.scene(this.game.world, 'duel');
    this.title.textContent = '';
    this.title.append(
      el('div', 'vs', foe.beat ? `${foe.name} beat ${foe.beat}` : `${foe.name} wants a fight`),
      el('p', '', foe.beat ? 'draw somebody to get even' : `draw somebody to push ${foe.name} off`),
    );
    this.title.classList.remove('off');
    this.leave.classList.remove('off');
  }

  private fought(won: boolean, mine: Drawn, bonks: number) {
    const S = save(),
      foe = this.foe!;
    this.mode = 'over';
    this.leave.classList.add('off');
    const id = newId();
    const own: Doodle = { id, name: mine.name, ink: packInk(mine.strokes), color: mine.color, label: mine.label, p: mine.p, born: today(), walks: 0, metres: 0, scars: mine.scars, temper: mine.temper, wins: won ? 1 : 0 };
    if (won) {
      S.duels.won++;
      settle(own);
      this.fresh.push(id);
    } else S.duels.lost++;
    // somebody else's doodle, beaten: it lives here now
    const stranger = !S.friends.some((f) => f.id === foe.id);
    const movesIn = won && stranger;
    if (movesIn) {
      settle({ id: foe.id, name: foe.name, ink: packInk(foe.strokes), color: foe.color, label: foe.label, p: foe.p, born: today(), walks: 0, metres: 0, scars: [], temper: foe.temper, from: 'a dare', wins: foe.wins });
      this.fresh.push(foe.id);
    }
    const f = S.friends.find((q) => q.id === foe.id);
    if (f && !won) f.wins = (f.wins ?? 0) + 1;
    keep();
    buzz(won ? 'win' : 'knock');
    if (won) ear.on.ui('best');
    else ear.on.over(false);
    foughtCard(this.sheets, { won, mine, foe, bonks, movesIn }, {
      again: () => this.wipe(() => this.ring(foe)),
      home: () => this.wipe(() => this.goHome()),
      send: () => void (won ? this.send(own, foe.name) : this.send(own, '', foe.name)),
      revenge: stranger,
      clip: this.cutClip({ star: won ? mine : foe, title: won ? mine.name : foe.name, sub: `pushed ${won ? foe.name : mine.name} off the page`, big: bonks === 1 ? '1 bonk' : `${bonks} bonks`, ask: `can yours beat ${won ? mine.name : foe.name}?`, share: `${won ? mine.name : foe.name} pushed ${won ? foe.name : mine.name} off the page. Drawn in Drew: ${SITE}` }),
    });
  }

  private readPost() {
    const S = save();
    if (!this.home.post) return this.toast(S.walks ? 'no post until tomorrow' : 'no post yet');
    const n = dayNumber();
    const L = letter(n, S.friends);
    const wish = thingOfDay(n);
    ear.on.ui('page');
    letterCard(this.sheets, { ...L, wish, ends: 1 + (n % 2), day: n }, () => {
      S.letter = today();
      if (!S.guide[wish]) S.wish = wish;
      const won = addStubs(1 + (n % 2));
      this.home.post = false;
      ear.on.ui(won.length ? 'unlock' : 'coin');
      if (won.length) this.toast(`New crayon: ${CRAYONS[crayonById(won[0])].name}!`);
      keep();
    });
  }

  private toast(t: string) {
    this.toastEl.textContent = t;
    this.toastEl.classList.remove('show');
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('show');
  }

  // ------------------------------------------------------------------- the band

  private startBand() {
    if (!save().friends.length) return this.toast('draw someone first');
    this.sheets.close(true);
    this.mode = 'band';
    this.dash.classList.add('off');
    this.bandBar.classList.remove('off');
    ear.on.scene(this.home.world, 'band');
    this.bits = [];
    this.rec.start();
    this.home.gather();
    setTimeout(() => this.mode === 'band' && this.play(), 900);
  }
  private play() {
    if (!this.home.band) return;
    this.band?.stop();
    clearTimeout(this.encore);
    this.home.spotlight(null);
    this.band =
      ear.band?.(this.home.band.players, (id, s, midi) => this.home.note(id, s, midi), this.song, (what, id) => {
        if (this.mode !== 'band') return;
        if (what === 'solo') this.home.spotlight(id);
        else if (what === 'over') this.encore = window.setTimeout(() => this.mode === 'band' && this.nextSong(), 600);
        else {
          if (what === 'bow') ear.on.ui('best');
          this.home.finale(what, id ?? -1);
        }
      }) ?? null;
    this.band?.start();
    this.songEl.textContent = this.band?.name ?? '';
    this.songEl.classList.remove('in');
    void this.songEl.offsetWidth;
    this.songEl.classList.add('in');
  }
  private encore = 0;
  private songEl = el('div', 'song');

  /** The last few seconds of the band, or the next few if it has only just begun. */
  private filmBand() {
    const B = this.home.band;
    if (!B || !this.rec.running) return this.toast('no camera on this phone');
    if (this.filming) return;
    this.filming = true;
    const now = this.rec.now;
    const from = Math.max(0.1, now - 9),
      to = Math.max(now, from + 8);
    this.bits = [];
    this.bit(from, to);
    const solo = this.home.solo?.id;
    const who = B.players.map((p) => this.home.who.get(p.id)).filter((d) => !!d);
    const star = (solo !== undefined && this.home.who.get(solo)) || who[0]!;
    const n = who.length;
    if (to > now + 0.5) this.toast('filming...');
    const name = n > 2 ? `${star.name} and the other ${n - 1}` : n > 1 ? `${star.name} and friend` : star.name;
    const play = this.cutClip({ star: { ...star, strokes: inkOf(star) }, title: name, sub: 'live from the hill behind the house', big: this.band?.name ?? 'the band', ask: 'what would yours play?', share: `I drew them. Now they are in a band: ${SITE}` });
    play?.();
    void this.clipping?.finally(() => {
      this.filming = false;
      if (this.mode === 'band') (this.bits = []), this.rec.start();
    });
  }
  private filming = false;
  private nextSong() {
    this.song = (this.song + 1) % Math.max(1, this.band?.songs ?? 1);
    this.play();
  }
  private endBand() {
    this.band?.stop();
    this.band = null;
    clearTimeout(this.encore);
    if (!this.filming) this.rec.stop();
    this.home.endBand();
    this.mode = 'home';
    this.bandBar.classList.add('off');
    this.dash.classList.remove('off');
    ear.on.scene(this.home.world, 'home');
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
