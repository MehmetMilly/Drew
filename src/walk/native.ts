// What only a phone can do. On the web this is vibration, where there is any, and the browser's
// own share sheet; inside the Android app src/walk/phone.ts takes both over.
import { save } from './store';

const PATTERNS = { tap: 8, born: [0, 14, 40, 22], knock: 24, boom: [0, 40, 30, 60], win: [0, 12, 50, 12, 50, 30] } as const;

export type Buzz = keyof typeof PATTERNS;
export type Shared = 'shared' | 'copied' | 'no' | 'failed';

export const phone: { buzz: ((k: Buzz) => void) | null; share: ((o: { text: string; url?: string; file?: File }) => Promise<Shared>) | null } = { buzz: null, share: null };

/** Running inside the Android app? */
export const inApp = () => !!(globalThis as { Capacitor?: { isNativePlatform?(): boolean } }).Capacitor?.isNativePlatform?.();

export function buzz(k: Buzz) {
  if (!save().settings.buzz) return;
  if (phone.buzz) return phone.buzz(k);
  try {
    navigator.vibrate?.(PATTERNS[k] as number | number[]);
  } catch {
    /* no motor */
  }
}

/** The phone's own share sheet, or the clipboard. Returns how it went. */
export async function share(o: { text: string; url?: string; file?: File }): Promise<Shared> {
  if (phone.share) return phone.share(o);
  const data: ShareData = o.file ? { files: [o.file], text: o.text } : { text: o.text, url: o.url };
  try {
    if (navigator.share && (!o.file || navigator.canShare?.(data))) {
      await navigator.share(data);
      return 'shared';
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'no';
  }
  if (o.file) return 'failed';
  try {
    await navigator.clipboard.writeText(`${o.text} ${o.url ?? ''}`.trim());
    return 'copied';
  } catch {
    return 'failed';
  }
}
