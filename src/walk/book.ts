// The Field Guide (design.md §15): a page for each thing there is to draw, filled in with the
// player's own drawing of it.
import { CRAYONS, crayonById } from '../render/crayons';
import { META } from '../tuning';
import { button, el, icon, type Sheets } from './dom';
import { bigCrayon } from './cards';
import { portrait } from './portrait';
import { inkOf, save } from './store';
import { aThing, CHAPTERS, THINGS } from './things';
import { gagFor, GAGS } from './knows';

export function openBook(S: Sheets, o: { wish: string | null; ask(thing: string): void }) {
  const guide = save().guide;
  const n = Object.keys(guide).length;
  const body = el('div', 'pages');
  const next = META.guideCrayons.find(([need]) => n < need);
  const head = el('div', 'bookhead', [el('h2', '', 'Field Guide'), button({ icon: 'close', cls: 'btn round small', aria: 'Close', tap: () => S.close() })]);
  const count = el('div', 'count', [el('b', '', String(n)), ` of ${THINGS.length} things`]);
  if (next) {
    const c = CRAYONS[crayonById(next[1])];
    const bar = el('div', 'bar', [el('i')]);
    bar.style.setProperty('--u', String(Math.min(1, n / next[0])));
    bar.style.setProperty('--c', c.fill);
    count.append(bar, bigCrayon(c.fill, c.deep), el('small', '', `at ${next[0]}`));
  }
  const tricks = save().tricks.filter((t) => GAGS.includes(t)).length;
  if (n) count.append(el('div', 'tricks', [icon('star', 20), tricks ? ` ${tricks} of ${GAGS.length} tricks seen` : ' draw one on a walk and see what it does']));
  // pictures are painted as they come into view
  const seen = new IntersectionObserver((es) => {
    for (const e of es)
      if (e.isIntersecting) {
        seen.unobserve(e.target);
        const t = (e.target as HTMLElement).dataset.t!;
        const g = guide[t];
        e.target.prepend(portrait('g' + t + g.day + g.name, { strokes: inkOf(g), color: g.color }, 82, 'happy'));
        e.target.classList.add('in');
      }
  }, { root: null, rootMargin: '120px' });
  const chosen = { el: null as HTMLElement | null };
  for (const ch of CHAPTERS) {
    const got = ch.things.filter((t) => guide[t]).length;
    body.append(el('h3', '', [ch.title, el('small', '', ` ${got}/${ch.things.length}`)]));
    const grid = el('div', 'grid');
    for (const t of ch.things) {
      const g = guide[t];
      const cell = el('button', 'cell' + (g ? ' got' : '') + (o.wish === t ? ' wish' : ''));
      cell.dataset.t = t;
      if (!g) cell.append(el('i', 'blank', ['?']));
      if (gagFor(t) && save().tricks.includes(t)) cell.append(el('i', 'trick', [icon('star', 22)]));
      cell.append(el('span', '', t));
      if (g) {
        cell.setAttribute('aria-label', `${t}: ${g.name}`);
        cell.onclick = () => (cell.classList.toggle('flip'), (cell.querySelector('span')!.textContent = cell.classList.contains('flip') ? g.name : t));
        seen.observe(cell);
      } else {
        if (o.wish === t) chosen.el = cell;
        cell.onclick = () => {
          chosen.el?.classList.remove('wish');
          cell.classList.add('wish');
          chosen.el = cell;
          foot.textContent = '';
          foot.append(icon('star', 24), ` he wants ${aThing(t)} next`);
          o.ask(t);
        };
      }
      grid.append(cell);
    }
    body.append(grid);
  }
  const foot = el('div', 'foot', o.wish ? [icon('star', 24), ` he wants ${aThing(o.wish)} next`] : ['tap a thing to go looking for it']);
  return S.show([head, count, body, foot], { cls: 'book', shade: true, onClose: () => seen.disconnect() });
}
