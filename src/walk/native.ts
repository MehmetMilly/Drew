// What only a phone can do. On the web this is vibration, where there is any.
import { save } from './store';

const PATTERNS = { tap: 8, born: [0, 14, 40, 22], knock: 24, boom: [0, 40, 30, 60], win: [0, 12, 50, 12, 50, 30] } as const;

export function buzz(k: keyof typeof PATTERNS) {
  if (!save().settings.buzz) return;
  try {
    navigator.vibrate?.(PATTERNS[k] as number | number[]);
  } catch {
    /* no motor */
  }
}

/** The phone's own share sheet, or the clipboard. Returns how it went. */
export async function share(o: { text: string; url?: string; file?: File }): Promise<'shared' | 'copied' | 'no' | 'failed'> {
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
