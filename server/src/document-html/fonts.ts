/**
 * Noto Sans for the document (plan 19a, 5.4), read once from
 * `server/assets/fonts` and handed out as data URIs. The stored HTML names the
 * fonts by token, never by bytes. A missing file leaves the fallback stack in
 * charge; it never fails a render.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const FONT_NAMES = ['noto-sans-regular', 'noto-sans-bold'] as const;
export type FontName = (typeof FONT_NAMES)[number];

const FONT_DIR = resolve(__dirname, '../../assets/fonts');
const FILES: Record<FontName, string> = {
  'noto-sans-regular': 'NotoSans-Regular.ttf',
  'noto-sans-bold': 'NotoSans-Bold.ttf',
};

const cache = new Map<FontName, string | null>();

/** `data:font/ttf;base64,...`, or null when the file is not there. */
export function fontDataUri(name: FontName): string | null {
  if (cache.has(name)) return cache.get(name) ?? null;
  const path = resolve(FONT_DIR, FILES[name]);
  let uri: string | null = null;
  if (existsSync(path)) {
    try {
      uri = `data:font/ttf;base64,${readFileSync(path).toString('base64')}`;
    } catch {
      uri = null;
    }
  }
  cache.set(name, uri);
  return uri;
}
