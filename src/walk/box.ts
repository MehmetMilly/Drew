// The crayon box: which colours newborns come in, where the rest are found, and the Art Box.
import { CRAYONS, crayonById, type Crayon } from '../render/crayons';
import { META } from '../tuning';
import { button, el, type Sheets } from './dom';
import { shop, type Product } from './shop';
import { keep, nextCrayon, save } from './store';

export const waxCrayon = (c: Crayon, h = 74): SVGSVGElement => {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 30 90');
  s.style.height = h + 'px';
  s.style.width = (h * 30) / 90 + 'px';
  const id = 'p' + c.id;
  const pat: Record<string, string> = {
    rainbow: `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF9AA2"/><stop offset=".25" stop-color="#FFD59A"/><stop offset=".5" stop-color="#BDEBA7"/><stop offset=".75" stop-color="#9CD0F7"/><stop offset="1" stop-color="#C5A5F2"/></linearGradient>`,
    galaxy: `<radialGradient id="${id}" cx=".4" cy=".6"><stop offset="0" stop-color="#8F6BD8"/><stop offset="1" stop-color="#2F2A6E"/></radialGradient>`,
    foil: `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F6F9FC"/><stop offset=".45" stop-color="#AEBBCB"/><stop offset=".55" stop-color="#FFFFFF"/><stop offset="1" stop-color="#9AA8BA"/></linearGradient>`,
  };
  const fill = c.pattern && pat[c.pattern] ? `url(#${id})` : c.fill;
  const extra =
    c.pattern === 'dots' ? [[9, 44], [20, 52], [11, 62], [21, 70], [9, 78]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="#fff"/>`).join('')
    : c.pattern === 'tiger' ? [42, 52, 62, 72].map((y) => `<path d="M5 ${y}l12 3-12 3z" fill="#4A2A18"/>`).join('')
    : c.pattern === 'plaid' ? '<path d="M5 48h20M5 62h20M5 76h20M12 36v50M19 36v50" stroke="#fff" stroke-width="2.6" opacity=".8"/>'
    : c.pattern === 'melon' ? [[10, 46], [19, 54], [10, 64], [20, 74]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1.6" ry="2.8" fill="#33261E"/>`).join('')
    : c.pattern === 'glow' ? '<path d="M15 44v32M8 60h14" stroke="#fff" stroke-width="3" opacity=".85"/>'
    : '';
  s.innerHTML = `<defs>${pat[c.pattern ?? ''] ?? ''}</defs><path d="M9 30L13 8q2-4 4 0l4 22z" fill="${c.deep}" stroke="#1B1B1F" stroke-width="2.6" stroke-linejoin="round"/><path d="M4 32q11-4 22 0v54q-11 4-22 0z" fill="${fill}" stroke="#1B1B1F" stroke-width="2.8" stroke-linejoin="round"/>${extra}<path d="M4 39h22M4 80h22" stroke="#1B1B1F" stroke-width="2"/>`;
  return s;
};

/** How many crayon ends are in the pocket, and which crayon they are becoming. */
export function endsRow(was = Infinity): HTMLElement | null {
  const next = nextCrayon();
  if (!next) return null;
  const c = CRAYONS[crayonById(next.id)];
  const row = el('div', 'ends');
  for (let k = 0; k < next.need; k++) {
    const dot = el('i', k < save().stubs ? (k >= was ? 'on new' : 'on') : '');
    dot.style.setProperty('--c', c.fill);
    row.append(dot);
  }
  row.append(el('span', '', c.name));
  return row;
}

/** Where a crayon comes from, when the player does not have it. */
function where(c: Crayon): string {
  const g = META.guideCrayons.find(([, id]) => id === c.id);
  if (g) return `${g[0]} things in the Field Guide`;
  if (c.pack === 'walk') {
    const n = nextCrayon();
    return n?.id === c.id ? `crayon ends: ${save().stubs} of ${n.need}` : 'crayon ends, found on walks';
  }
  return c.pack === 'sweets' ? 'in the Sweet Shop pack' : c.pack === 'wild' ? 'in the Wild pack' : 'in the Art Box';
}

export function openBox(S: Sheets, o: { changed(): void }) {
  const s = save();
  const note = el('div', 'foot', 'tap a crayon to put it away or take it out');
  const grid = el('div', 'crayons');
  const draw = () => {
    grid.textContent = '';
    for (const c of CRAYONS) {
      const lent = s.lent && s.lent.id === c.id && s.lent.until > Date.now();
      const mine = s.box.includes(c.id) || lent;
      const away = s.away.includes(c.id);
      const b = el('button', 'cr' + (mine ? (away ? ' away' : ' mine') : ' none'));
      b.append(waxCrayon(c), el('span', '', c.name));
      b.setAttribute('aria-label', c.name);
      b.onclick = () => {
        if (!mine) return void (note.textContent = `${c.name}: ${where(c)}`);
        const out = CRAYONS.filter((q) => s.box.includes(q.id) && !s.away.includes(q.id)).length;
        if (!away && out <= 1) return void (note.textContent = 'you need at least one crayon');
        s.away = away ? s.away.filter((q) => q !== c.id) : [...s.away, c.id];
        note.textContent = away ? `${c.name} is out` : `${c.name} is put away`;
        keep();
        o.changed();
        draw();
      };
      grid.append(b);
    }
  };
  draw();
  const deals = el('div', 'deals');
  const sell = () => {
    deals.textContent = '';
    for (const p of shop.offers()) deals.append(offer(p));
    if (shop.canBorrow()) {
      const id = shop.borrowable();
      const c = CRAYONS[crayonById(id)];
      deals.append(el('div', 'deal lend', [waxCrayon(c, 58), el('div', 'dt', [el('b', '', `Borrow ${c.name}`), el('span', '', 'for a day, for one advert')]), button({ icon: 'play', label: 'borrow', cls: 'btn', tap: async () => (await shop.borrow(id)) && (draw(), sell(), o.changed()) })]));
    }
  };
  const offer = (p: Product) =>
    el('div', 'deal ' + p.id, [
      el('div', 'mini', p.crayons.slice(0, 4).map((id) => waxCrayon(CRAYONS[crayonById(id)], 58))),
      el('div', 'dt', [el('b', '', p.title), el('span', '', p.text)]),
      button({ label: p.price, cls: 'btn buy', tap: async () => (await shop.buy(p.id)) && (draw(), sell(), o.changed()) }),
    ]);
  sell();
  return S.show([el('div', 'bookhead', [el('h2', '', 'Crayons'), button({ icon: 'close', cls: 'btn round small', aria: 'Close', tap: () => S.close() })]), endsRow() ?? '', grid, note, deals], { cls: 'book boxy', shade: true });
}
