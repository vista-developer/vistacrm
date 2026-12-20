/**
 * Asset tokens of the stored HTML (plan 19a, 5.13). The renderer writes
 * `asset:brand-image/<uuid>` and `asset:font/<name>`; `inlineAssets` turns
 * them into data URIs for printing, and 19b can do the same with its own URLs.
 * `fillSlots` fills the two empty extension slots.
 */
import { FONT_NAMES, type FontName } from './fonts';
import { isSafeHtml, type SafeHtml } from './safe-html';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

export function brandImageToken(id: string): string {
  return `asset:brand-image/${id}`;
}

export function fontToken(name: FontName): string {
  return `asset:font/${name}`;
}

export type AssetRef =
  { kind: 'brand-image'; id: string } | { kind: 'font'; name: FontName };

/** A data URI (or any URL the caller trusts), or null when the asset is not available. */
export type AssetResolver = (ref: AssetRef) => string | null;

const IMG_TAG = new RegExp(
  `<img\\b[^>]*\\bsrc="asset:brand-image/(${UUID})"[^>]*>`,
  'g',
);
const FONT_TOKEN = new RegExp(`asset:font/(${FONT_NAMES.join('|')})`, 'g');
const FONT_FACE = /@font-face\s*\{[^}]*\}/g;
const STYLE_BLOCK = /<style>[\s\S]*?<\/style>/;

/**
 * Replaces every token. An image that cannot be resolved is left out (the
 * whole `<img>`), so a missing image never breaks the page. Tokens only count
 * where the renderer puts them: image sources and the style block. Text a
 * person typed is escaped, so it can never be one.
 */
export function inlineAssets(html: string, resolve: AssetResolver): string {
  const withImages = html.replace(IMG_TAG, (tag, id: string) => {
    const uri = resolve({ kind: 'brand-image', id });
    if (uri === null) return '';
    return tag.replace(brandImageToken(id), uri);
  });
  return withImages.replace(STYLE_BLOCK, (style) =>
    style.replace(FONT_FACE, (rule) => {
      let missing = false;
      const filled = rule.replace(FONT_TOKEN, (_whole, name: string) => {
        const uri = resolve({ kind: 'font', name: name as FontName });
        if (uri === null) missing = true;
        return uri ?? '';
      });
      // A rule whose file cannot be found is dropped, never left with an empty url().
      return missing ? '' : filled;
    }),
  );
}

/** The ids of the brand images a stored document refers to. */
export function brandImageIdsIn(html: string): string[] {
  const ids = new Set<string>();
  for (const match of html.matchAll(IMG_TAG)) {
    if (match[1] !== undefined) ids.add(match[1]);
  }
  return [...ids];
}

export const SIGNATURE_SLOT = '<div data-slot="signature"></div>';
export const PAY_NOW_SLOT = '<div data-slot="pay-now"></div>';

/**
 * Fills the exact empty slots. Only `SafeHtml` is accepted, so no text can
 * reach the document through a slot unescaped.
 */
export function fillSlots(
  html: string,
  slots: { signature?: SafeHtml; payNow?: SafeHtml },
): string {
  for (const value of [slots.signature, slots.payNow]) {
    if (value !== undefined && !isSafeHtml(value)) {
      throw new TypeError('Slots only take SafeHtml');
    }
  }
  let out = html;
  if (slots.signature !== undefined) {
    out = out.replace(
      SIGNATURE_SLOT,
      () =>
        `<div data-slot="signature">${slots.signature?.toString() ?? ''}</div>`,
    );
  }
  if (slots.payNow !== undefined) {
    out = out.replace(
      PAY_NOW_SLOT,
      () => `<div data-slot="pay-now">${slots.payNow?.toString() ?? ''}</div>`,
    );
  }
  return out;
}
