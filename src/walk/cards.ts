// The cards: what is said when a walk ends, about a doodle, in the post, and while paused.
import { crayonById, CRAYONS } from '../render/crayons';
import { button, el, icon, m, type Sheets } from './dom';
import { endsRow } from './box';
import { portrait } from './portrait';
import type { Drawn, RunEnd } from './game';
import { verdict } from './says';
import { SHOTS } from '../tuning';
import { forgetAll, inkOf, keep, save, type Doodle } from './store';
import { aThing } from './things';
import type { Mood } from '../render/face';

export function countUp(e: HTMLElement, to: number, ms = 550, unit = ' m') {
  const t0 = performance.now();
  const step = (t: number) => {
    const u = Math.min(1, (t - t0) / ms);
    e.firstChild!.textContent = m(Math.round(to * (1 - Math.pow(1 - u, 3))));
    if (u < 1) requestAnimationFrame(step);
  };
  e.textContent = '';
  e.append(document.createTextNode('0'), el('small', '', unit));
  requestAnimationFrame(step);
}

export interface OverActions {
  again(): void;
  home(): void;
  /** show somebody */
  send: (() => void) | null;
  /** how it ended, and what he nearly managed */
  why: string;
  near: string;
  /** the last seconds, to look at again */
  film: HTMLCanvasElement[];
  wind: { label: string; go(): void } | null;
  /** he moves in at Home, or not */
  toggle(d: Drawn, stay: boolean): void;
  /** strangers let out of their cages: they come too */
  found: Doodle[];
}

export function overCard(S: Sheets, r: RunEnd, staying: Set<number>, won: string[], stubsWas: number, a: OverActions) {
  const big = el('div', 'far');
  const s = save();
  const said = el('div', 'said', [big, el('div', 'why', a.why)]);
  if (a.near) said.append(el('div', 'near', a.near));
  const top = el('div', 'overtop', a.film.length > 4 ? [photo(a.film), said] : [said]);
  const best = el('div', 'was', r.best ? '' : `best ${m(s.best)} m`);
  const kids: Node[] = [top, best];
  if (r.best && r.metres > 0) kids.push(el('div', 'stampbest', 'NEW BEST'));

  // ---- everyone who was drawn, standing on a line
  if (r.cast.length || a.found.length) {
    const row = el('div', 'cast');
    for (const d of a.found) {
      const c = el('div', 'who stays', [portrait(d.id, { strokes: inkOf(d), color: d.color }, 74, 'love'), el('span', 'nm', d.name), el('i', 'tag', [icon('home', 17)])]);
      row.append(c);
    }
    // those with a body first, the lines that held up a bridge after them
    const list = r.cast.slice().sort((x, y) => +y.wished - +x.wished || +y.somebody - +x.somebody);
    list.slice(0, 14).forEach((d, k) => {
      const c = el('button', 'who' + (staying.has(d.id) ? ' stays' : ''));
      c.style.setProperty('--k', String(k));
      const mood: Mood = d.wished ? 'love' : d.alive ? 'happy' : ['dizzy', 'hurt', 'sad', 'surprised'][k % 4] as Mood;
      c.append(portrait('c' + d.id + d.name, { strokes: d.strokes, color: d.color, scars: d.scars }, 74, mood), el('span', 'nm', d.name));
      const tag = el('i', 'tag', [icon('home', 17)]);
      if (!d.home) c.append(tag);
      c.setAttribute('aria-label', `${d.name} ${staying.has(d.id) ? 'comes home' : 'stays behind'}`);
      c.onclick = () => {
        if (d.home) return;
        const stay = !staying.has(d.id);
        stay ? staying.add(d.id) : staying.delete(d.id);
        c.classList.toggle('stays', stay);
        a.toggle(d, stay);
      };
      row.append(c);
    });
    kids.push(row);
    if (r.cast.some((d) => !d.home)) kids.push(el('div', 'hintline', 'tap who comes home'));
  }

  // ---- crayon ends
  if (won.length) {
    const c = CRAYONS[crayonById(won[0])];
    kids.push(el('div', 'ends won', [bigCrayon(c.fill, c.deep), el('span', '', `New crayon: ${c.name}!`)]));
  } else if (r.crayons) {
    const row = endsRow(stubsWas);
    if (row) kids.push(row);
  }

  const go = el('div', 'row');
  go.append(button({ icon: 'home', cls: 'btn round', aria: 'Home', tap: a.home }));
  go.append(button({ icon: 'again', label: 'again', cls: 'btn main', tap: a.again }));
  if (a.send) go.append(button({ icon: 'share', label: 'show', cls: 'btn plain', aria: 'Show somebody', tap: a.send }));
  kids.push(go);
  const sheet = S.show(kids, { cls: 'over', stay: true });
  if (a.wind) {
    const w = button({ icon: 'play', label: a.wind.label, cls: 'btn wind', tap: a.wind.go });
    sheet.append(w);
  }
  countUp(big, r.metres);
  return sheet;
}

/** The last seconds again and again, taped to the card like a photograph. */
function photo(film: HTMLCanvasElement[]): HTMLElement {
  const c = el('canvas', '');
  c.width = film[0].width;
  c.height = film[0].height;
  const g = c.getContext('2d')!;
  const box = el('div', 'photo', [c]);
  const hold = 9; // frames it rests on the last picture
  const t0 = performance.now();
  let shown = -1;
  const step = (t: number) => {
    if (shown >= 0 && !box.isConnected) return;
    const k = Math.min(film.length - 1, Math.floor(((t - t0) / 1000) * SHOTS.fps) % (film.length + hold));
    if (k !== shown) g.drawImage(film[(shown = Math.max(0, k))], 0, 0);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return box;
}

/** The comic strip of the walk, over everything. */
export function stripCard(root: HTMLElement, pic: HTMLCanvasElement, a: { share(): void; film: (() => void) | null }) {
  const box = el('div', 'cinema strip');
  const close = () => {
    box.classList.remove('in');
    setTimeout(() => box.remove(), 220);
  };
  const row = el('div', 'row', [button({ icon: 'close', cls: 'btn round', aria: 'Close', tap: close }), button({ icon: 'share', label: 'send', cls: 'btn main', tap: a.share })]);
  if (a.film) row.append(button({ icon: 'clip', label: 'film', cls: 'btn plain', aria: 'See the film', tap: () => (close(), a.film!()) }));
  box.append(el('div', 'screen', [pic]), row);
  (root.querySelector('#ui') ?? root).append(box);
  void box.offsetWidth;
  box.classList.add('in');
}

export const bigCrayon = (fill: string, deep: string) => {
  const c = el('i', 'crayon');
  c.style.setProperty('--c', fill);
  c.style.setProperty('--d', deep);
  return c;
};

export interface DoodleActions {
  walk(): void;
  dare(): void;
  bye(): void;
  renamed(name: string): void;
  close(): void;
}

export function doodleCard(S: Sheets, d: Doodle, a: DoodleActions) {
  const name = el('input', 'name');
  name.value = d.name;
  name.maxLength = 14;
  name.spellcheck = false;
  name.setAttribute('aria-label', 'Name');
  const size = () => (name.style.width = Math.max(3, name.value.length + 0.6) + 'ch');
  size();
  name.oninput = size;
  name.onkeydown = (e) => e.key === 'Enter' && name.blur();
  name.onchange = () => {
    const v = name.value.trim();
    if (!v) return void ((name.value = d.name), size());
    d.name = v;
    keep();
    a.renamed(v);
  };
  const facts = [d.from === 'a cage' ? `${d.label ? aThing(d.label) : 'somebody'}, found in a cage` : d.from ? `sent by ${d.from}` : verdict(d.label, d.p, 0)];
  if (d.metres) facts.push(`${m(d.metres)} m in ${d.walks === 1 ? 'one walk' : d.walks + ' walks'}`);
  if (d.scars.length) facts.push(d.scars.length === 1 ? 'one plaster' : `${d.scars.length} plasters`);
  const love = button({
    icon: 'heart',
    cls: 'btn round love' + (d.loved ? ' on' : ''),
    aria: 'Favourite',
    tap: (b) => {
      d.loved = !d.loved;
      b.classList.toggle('on', d.loved);
      keep();
    },
  });
  let sure = false;
  const bye = button({
    icon: 'bye',
    cls: 'btn round small bye',
    aria: 'Say goodbye',
    tap: (b) => {
      if (sure) return a.bye();
      sure = true;
      b.classList.add('ask');
      b.append(el('span', '', 'say goodbye?'));
      setTimeout(() => {
        sure = false;
        b.classList.remove('ask');
        b.querySelector('span')?.remove();
      }, 2600);
    },
  });
  return S.show(
    [
      el('div', 'dhead', [name, bye]),
      el('div', 'facts', facts.map((f) => el('span', '', f))),
      el('div', 'row', [love, button({ icon: 'walk', label: 'walk', cls: 'btn main', tap: a.walk }), button({ icon: 'sword', cls: 'btn round', aria: 'Dare a friend', tap: a.dare })]),
    ],
    { cls: 'doodle', onClose: a.close },
  );
}

/** Send this one to somebody, or have a go yourself. */
export function dareCard(S: Sheets, d: Doodle, a: { send(): void; tryIt(): void; close(): void }) {
  const him = portrait(d.id, { strokes: inkOf(d), color: d.color, scars: d.scars }, 128, 'angry');
  return S.show(
    [
      el('div', 'daretop', [him, el('div', '', [el('h2', '', 'Dare'), el('p', '', `${d.name} waits inside a link. Whoever opens it draws somebody to push ${d.name} off the page.`)])]),
      ...(d.wins ? [el('div', 'facts', [el('span', '', d.wins === 1 ? 'one win so far' : `${d.wins} wins so far`)])] : []),
      el('div', 'row', [button({ icon: 'sword', cls: 'btn round', aria: 'Fight it yourself', tap: a.tryIt }), button({ icon: 'share', label: 'send', cls: 'btn main', tap: a.send })]),
    ],
    { cls: 'doodle darecard', onClose: a.close },
  );
}

/** The clip, playing, over everything. */
export function clipCard(root: HTMLElement, file: File, a: { share(): void }) {
  const v = el('video', '');
  v.src = URL.createObjectURL(file);
  v.loop = v.autoplay = v.playsInline = true;
  const box = el('div', 'cinema');
  const close = () => {
    v.pause();
    URL.revokeObjectURL(v.src);
    box.classList.remove('in');
    setTimeout(() => box.remove(), 220);
  };
  box.append(el('div', 'screen', [v]), el('div', 'row', [button({ icon: 'close', cls: 'btn round', aria: 'Close', tap: close }), button({ icon: 'share', label: 'send', cls: 'btn main', tap: a.share })]));
  v.onclick = () => (v.muted = !v.muted);
  (root.querySelector('#ui') ?? root).append(box);
  void box.offsetWidth;
  box.classList.add('in');
  void v.play().catch(() => ((v.muted = true), v.play().catch(() => {})));
}

/** How a dare went. */
export function foughtCard(S: Sheets, o: { won: boolean; mine: Drawn; foe: { name: string; strokes: { x: number; y: number }[][]; color: number }; bonks: number; movesIn: boolean }, a: { again(): void; home(): void; send(): void; revenge: boolean; clip: (() => void) | null }) {
  const { won, mine, foe } = o;
  const w = won ? mine : foe,
    l = won ? foe : mine;
  const kids: Node[] = [
    el('h2', 'fought', `${w.name} wins`),
    el('div', 'floored', [el('div', 'last', [portrait('f' + l.name + l.strokes.length, l, 92, 'dizzy')]), el('div', 'why', `${l.name} fell off the page after ${o.bonks === 1 ? 'one bonk' : o.bonks + ' bonks'}`)]),
  ];
  if (won) kids.push(el('div', 'stampbest', 'WON'));
  if (o.movesIn) kids.push(el('div', 'hintline', `${foe.name} is moving in with you`));
  // the answer goes back either way: a win to show off, or the loser asking for another go
  const back = won || a.revenge;
  if (back) kids.push(el('div', 'row', [button({ icon: 'share', label: won ? 'dare them back' : 'send revenge', cls: 'btn main', tap: a.send })]));
  const home = button({ icon: 'home', cls: 'btn round', aria: 'Home', tap: a.home });
  kids.push(el('div', 'row', [home, button({ icon: 'again', label: 'again', cls: back ? 'btn plain' : 'btn main', tap: a.again }), ...(a.clip ? [button({ icon: 'clip', cls: 'btn round', aria: 'See the clip', tap: a.clip })] : [])]));
  return S.show(kids, { cls: 'over fight', stay: true });
}

export function letterCard(S: Sheets, o: { text: string[]; from: Doodle | null; wish: string; ends: number; day: number }, take: () => void) {
  const c = CRAYONS[(o.day * 5) % CRAYONS.length];
  const kids: Node[] = [];
  if (o.from) kids.push(el('div', 'stampy', [portrait('l' + o.from.id, { strokes: inkOf(o.from), color: o.from.color, scars: o.from.scars }, 76, 'happy')]));
  for (const t of o.text) kids.push(el('p', '', t));
  kids.push(el('p', 'today', [`Today he would love `, el('b', '', aThing(o.wish)), '.']));
  if (o.from) kids.push(el('p', 'sig', o.from.name));
  const gift = el('div', 'gift', [...Array.from({ length: o.ends }, () => bigCrayon(c.fill, c.deep)), el('span', '', o.ends === 1 ? 'a crayon end' : `${o.ends} crayon ends`)]);
  kids.push(gift, el('div', 'row', [button({ label: 'thank you', cls: 'btn main', tap: () => (S.close(), take()) })]));
  return S.show(kids, { cls: 'letter', shade: true, onClose: () => {} });
}

export interface PauseActions {
  resume(): void;
  home(): void;
  changed(): void;
}

function toggles(changed: () => void): HTMLElement {
  const s = save().settings;
  const t = (name: string, on: () => boolean, flip: () => void) => {
    const b = button({
      label: name,
      cls: 'btn tog' + (on() ? ' on' : ''),
      tap: () => {
        flip();
        b.classList.toggle('on', on());
        b.setAttribute('aria-pressed', String(on()));
        keep();
        changed();
      },
    });
    b.setAttribute('aria-pressed', String(on()));
    return b;
  };
  return el('div', 'togs', [
    t('sound', () => s.sound > 0, () => (s.sound = s.sound ? 0 : 1)),
    t('music', () => s.music > 0, () => (s.music = s.music ? 0 : 0.8)),
    t('buzz', () => s.buzz, () => (s.buzz = !s.buzz)),
    t('calm', () => s.calm, () => (s.calm = !s.calm)),
  ]);
}

export function pauseCard(S: Sheets, a: PauseActions) {
  return S.show([el('h2', '', 'Paused'), toggles(a.changed), el('div', 'row', [button({ icon: 'home', cls: 'btn round', aria: 'Home', tap: a.home }), button({ icon: 'play', label: 'carry on', cls: 'btn main', tap: a.resume })])], { cls: 'pausecard', shade: true, onClose: a.resume });
}

export function settingsCard(S: Sheets, changed: () => void, extra: Node[]) {
  let sure = false;
  const wipe = button({
    label: 'start all over',
    cls: 'link',
    tap: (b) => {
      if (!sure) return (sure = true), void (b.querySelector('span')!.textContent = 'erase everyone? tap again');
      forgetAll();
      location.reload();
    },
  });
  const credits = button({ label: 'credits', cls: 'link', tap: () => creditsCard(S, () => settingsCard(S, changed, extra)) });
  return S.show([el('h2', '', 'Settings'), toggles(changed), ...extra, el('div', 'links', [credits, wipe])], { cls: 'pausecard', shade: true });
}

function creditsCard(S: Sheets, back: () => void) {
  const p = (t: string) => el('p', '', t);
  return S.show(
    [
      el('h2', '', 'Drew'),
      p('Everyone in it was drawn by you.'),
      p('It learned what things look like from the Quick, Draw! dataset, made by Google with drawings from 15 million people, shared under CC BY 4.0.'),
      p('Lettering: Gochi Hand and Patrick Hand (SIL Open Font License).'),
      p('Some knocks and thuds: Kenney (CC0). Some noises and music made with ElevenLabs.'),
      p('Your drawings stay on this phone unless you send one to somebody.'),
      el('div', 'row', [button({ icon: 'back', label: 'back', cls: 'btn', tap: back })]),
    ],
    { cls: 'credits', shade: true },
  );
}
