/**
 * Inline marks (plan 19a, 5.3): `**bold**`, `==highlight==` and `{placeholder}`.
 * The whole text is escaped first, so no user character can make a tag or an
 * attribute; the markers are ASCII and survive escaping.
 */
import { escapeHtml } from './escape';
import { SafeHtml } from './safe-html';

export const PLACEHOLDER_KEYS = [
  'client',
  'attention',
  'service',
  'contractPeriod',
  'number',
  'date',
  'validUntil',
  'company',
] as const;
export type PlaceholderKey = (typeof PLACEHOLDER_KEYS)[number];
export type Placeholders = Readonly<Record<PlaceholderKey, string>>;

type Marker = '**' | '==';

const OPEN: Record<Marker, string> = {
  '**': '<strong>',
  '==': '<span class="hl">',
};
const CLOSE: Record<Marker, string> = { '**': '</strong>', '==': '</span>' };

function isMarker(token: string): token is Marker {
  return token === '**' || token === '==';
}

/** One line: pairs of markers become tags, properly nested; the rest stays literal. */
function markLine(line: string): string {
  // The split keeps the markers, so text and markers alternate.
  const tokens = line.split(/(\*\*|==)/);
  const out = [...tokens];
  const open: { marker: Marker; index: number }[] = [];
  tokens.forEach((token, i) => {
    if (!isMarker(token)) return;
    const top = open[open.length - 1];
    if (top !== undefined && top.marker === token) {
      // Some text must sit between the two markers.
      const between = tokens.slice(top.index + 1, i).join('');
      if (between !== '') {
        out[top.index] = OPEN[token];
        out[i] = CLOSE[token];
        open.pop();
      }
      return;
    }
    // A marker that would cross another open one stays literal.
    if (!open.some((entry) => entry.marker === token)) {
      open.push({ marker: token, index: i });
    }
  });
  return out.join('');
}

const PLACEHOLDER = new RegExp(`\\{(${PLACEHOLDER_KEYS.join('|')})\\}`, 'g');

/**
 * Marked text as safe HTML. Placeholder values are escaped and are put in
 * after the marks, so they are never read for marks themselves. Line breaks
 * become `<br>`.
 */
export function renderMarks(
  text: string,
  placeholders: Readonly<Partial<Record<PlaceholderKey, string>>>,
): SafeHtml {
  const marked = escapeHtml(text).split('\n').map(markLine).join('\n');
  const filled = marked.replace(PLACEHOLDER, (_whole, key: string) =>
    escapeHtml(placeholders[key as PlaceholderKey] ?? ''),
  );
  return SafeHtml.raw(filled.replace(/\n/g, '<br>'));
}
