// Money (design.md §17): three things to buy once, and adverts only the player asks for.
// Prices come from the shop itself on the phone. On the web there is nothing to sell, so the
// whole counter is hidden there. The native side is wired in src/walk/phone.ts.
import { CRAYONS } from '../render/crayons';
import { crayonBox, keep, save } from './store';

export interface Product {
  id: 'artbox' | 'sweets' | 'wild';
  title: string;
  text: string;
  price: string;
  crayons: string[];
}

/** What the phone can do for us. The web has none of it. */
export interface Till {
  prices(): Promise<Record<string, string>>;
  buy(id: string): Promise<boolean>;
  /** what this account has paid for, on any phone */
  owned(): Promise<string[]>;
  /** show an advert the player asked for; true when they earned the reward */
  advert(): Promise<boolean>;
  advertReady(): boolean;
}

const ids = (pack: string) => CRAYONS.filter((c) => c.pack === pack).map((c) => c.id);
const GOODS: Omit<Product, 'price'>[] = [
  { id: 'artbox', title: 'The Art Box', text: 'every crayon there is, and second winds without adverts', crayons: ['rainbow', 'galaxy', 'foil', 'glow'] },
  { id: 'sweets', title: 'Sweet Shop', text: 'Watermelon, Sprinkles and Picnic', crayons: ids('sweets') },
  { id: 'wild', title: 'Wild', text: 'Tiger, Firefly and Foil', crayons: ids('wild') },
];

class Shop {
  till: Till | null = null;
  private price: Record<string, string> = {};

  async open(t: Till) {
    this.till = t;
    await Promise.all([this.recheck(), t.prices().then((p) => (this.price = p)).catch(() => {})]);
  }

  /** Whatever was paid for, here or on another phone, or with cash that took a while. */
  async recheck() {
    for (const id of (await this.till?.owned().catch(() => [])) ?? []) if (GOODS.some((g) => g.id === id) && !save().owned.includes(id)) this.give(id);
  }

  owns(id: string) {
    return save().owned.includes(id) || save().owned.includes('artbox');
  }

  offers(): Product[] {
    if (!this.till) return [];
    return GOODS.filter((g) => this.price[g.id] && !this.owns(g.id)).map((g) => ({ ...g, price: this.price[g.id] }));
  }

  give(id: string) {
    const s = save();
    if (!s.owned.includes(id)) s.owned.push(id);
    const pack = GOODS.find((g) => g.id === id);
    const get = id === 'artbox' ? CRAYONS.map((c) => c.id) : (pack?.crayons ?? []);
    for (const c of get) if (!s.box.includes(c)) s.box.push(c);
    keep();
  }

  async buy(id: string): Promise<boolean> {
    if (!this.till || !(await this.till.buy(id).catch(() => false))) return false;
    this.give(id);
    return true;
  }

  /** Adverts never show up in anyone's first few walks. */
  get adverts() {
    return !!this.till && this.till.advertReady() && save().walks >= 4;
  }

  /** Second wind: free with the Art Box, otherwise for an advert. */
  windLabel(): string | null {
    if (this.owns('artbox')) return 'second wind';
    return this.adverts ? 'second wind' : null;
  }
  async wind(): Promise<boolean> {
    return this.owns('artbox') || (!!this.till && (await this.till.advert().catch(() => false)));
  }

  borrowable(): string {
    const have = crayonBox();
    const list = CRAYONS.map((c, i) => ({ c, i })).filter(({ c, i }) => c.pattern && !have.includes(i));
    return list[Math.floor(Date.now() / 864e5) % Math.max(1, list.length)]?.c.id ?? 'galaxy';
  }
  canBorrow() {
    const l = save().lent;
    return this.adverts && !this.owns('artbox') && !(l && l.until > Date.now());
  }
  async borrow(id: string): Promise<boolean> {
    if (!(await this.till?.advert().catch(() => false))) return false;
    save().lent = { id, until: Date.now() + 864e5 };
    keep();
    return true;
  }
}
export const shop = new Shop();
