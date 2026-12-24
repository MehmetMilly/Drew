// Paper on top of the page: buttons, sheets, icons. Everything is DOM so text stays sharp and
// taps stay native; the look is in walk.css.
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', kids: (Node | string)[] | string = []): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of typeof kids === 'string' ? [kids] : kids) e.append(k);
  return e;
}

const PATHS = {
  pause: 'M14 9v22M27 9v22',
  play: 'M13 8l18 12-18 12z',
  gear: 'M20 13.5a6.5 6.5 0 1 0 .01 0M20 4v5M20 31v5M4 20h5M31 20h5M8.7 8.7l3.6 3.6M27.7 27.7l3.6 3.6M8.7 31.3l3.6-3.6M27.7 12.3l3.6-3.6',
  home: 'M5 20L20 6l15 14M10 17v17h20V17M17 34v-9h6v9',
  again: 'M31.5 14A13 13 0 1 0 33 23M33 6v9h-9',
  share: 'M20 25V6M12 13l8-8 8 8M9 21v13h22V21',
  book: 'M20 11C15 7 9 6 5 8v23c4-2 10-1 15 3 5-4 11-5 15-3V8c-4-2-10-1-15 3zM20 11v22',
  band: 'M14 30V9l18-4v21M14 30a4.5 4 0 1 1-9 0 4.5 4 0 0 1 9 0M32 26a4.5 4 0 1 1-9 0 4.5 4 0 0 1 9 0',
  crayons: 'M7 35V17l4-9 4 9v18M16 35V14l4-10 4 10v21M25 35V17l4-9 4 9v18M5 25h30v10H5z',
  heart: 'M20 34C5 24 4 15 9 10s9-1 11 4c2-5 7-9 11-4s4 14-11 24z',
  close: 'M10 10l20 20M30 10L10 30',
  sound: 'M6 16v8h6l8 7V9l-8 7zM26 15c3 3 3 7 0 10M30 10c6 6 6 14 0 20',
  mute: 'M6 16v8h6l8 7V9l-8 7zM26 16l9 9M35 16l-9 9',
  mail: 'M5 10h30v21H5zM5 11l15 12L35 11',
  walk: 'M8 20h22M22 11l9 9-9 9',
  bye: 'M6 14h28v19H6zM15 14V9h10v5M6 22h28M20 20v5',
  back: 'M31 20H9M17 11l-9 9 9 9',
  sword: 'M7 33l5-5M9 25l6 6M13 27L31 9l2-4-4 2-18 18',
  star: 'M20 5l4.6 9.8 10.4 1.4-7.6 7.4 1.9 10.6L20 29l-9.3 5.2 1.9-10.6L5 16.2l10.4-1.4z',
  clip: 'M5 11h20v18H5zM25 17l10-6v18l-10-6',
} as const;
export type Icon = keyof typeof PATHS;

export function icon(name: Icon, size = 34): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 40 40');
  s.setAttribute('class', 'ico i-' + name);
  s.style.width = s.style.height = size + 'px';
  for (const cls of ['o', 'i']) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', PATHS[name]);
    p.setAttribute('class', cls);
    s.append(p);
  }
  return s;
}

export interface ButtonOpts {
  icon?: Icon;
  label?: string;
  cls?: string;
  aria?: string;
  size?: number;
  tap: (e: HTMLButtonElement) => void;
}

let onTap: (kind: 'tap' | 'back') => void = () => {};
export function uiSound(f: typeof onTap) {
  onTap = f;
}

export function button(o: ButtonOpts): HTMLButtonElement {
  const b = el('button', o.cls ?? 'btn');
  b.type = 'button';
  if (o.icon) b.append(icon(o.icon, o.size));
  if (o.label) b.append(el('span', '', o.label));
  b.setAttribute('aria-label', o.aria ?? o.label ?? o.icon ?? '');
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onTap(o.icon === 'close' || o.icon === 'back' ? 'back' : 'tap');
    o.tap(b);
  });
  return b;
}

/** A sheet of paper that slides up from the bottom. One at a time. */
export class Sheets {
  private now: HTMLElement | null = null;
  private bye: (() => void) | null = null;
  constructor(private root: HTMLElement) {}

  get open() {
    return !!this.now;
  }

  show(body: (Node | string)[], o: { cls?: string; onClose?: () => void; shade?: boolean; stay?: boolean } = {}): HTMLElement {
    this.close(true);
    const wrap = el('div', 'wrap' + (o.shade ? ' shade' : ''));
    const sheet = el('div', 'sheet ' + (o.cls ?? ''), body);
    sheet.setAttribute('role', 'dialog');
    wrap.append(sheet);
    if (!o.stay) wrap.addEventListener('pointerdown', (e) => e.target === wrap && this.close());
    if (!o.stay && !o.shade) wrap.classList.add('through');
    this.root.append(wrap);
    this.now = wrap;
    this.bye = o.onClose ?? null;
    void sheet.offsetWidth;
    wrap.classList.add('in');
    return sheet;
  }

  close(quiet = false) {
    const w = this.now;
    if (!w) return;
    this.now = null;
    const f = this.bye;
    this.bye = null;
    w.classList.remove('in');
    w.classList.add('out');
    setTimeout(() => w.remove(), 240);
    if (!quiet || f) f?.();
  }
}

/** Text the way the game writes numbers. */
export const m = (n: number) => `${n.toLocaleString('en')}`;
