export function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export function collapseSpaces({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
}

/** Lower-cases every string in an id list (non-strings are left for validation). */
export function lowerCaseIds({ value }: { value: unknown }): unknown {
  return Array.isArray(value)
    ? value.map((id: unknown) =>
        typeof id === 'string' ? id.toLowerCase() : id,
      )
    : value;
}

export function normalizeEmail({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

export function toBool({ value }: { value: unknown }): unknown {
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return value;
}

/** Maximum values accepted in one multi-select list filter. */
export const MAX_LIST_FILTER_ITEMS = 50;

/**
 * Comma list filter: `a,b` (or a repeated param) becomes a trimmed,
 * de-duplicated array with empty items dropped. No items left means the
 * filter is absent (undefined). Non-string input is left for validation.
 */
export function toList({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null) return undefined;
  const raw: unknown[] = Array.isArray(value) ? (value as unknown[]) : [value];
  if (!raw.every((item) => typeof item === 'string')) return value;
  const items = new Set<string>();
  for (const part of raw) {
    for (const piece of part.split(',')) {
      const trimmed = piece.trim();
      if (trimmed !== '') items.add(trimmed);
    }
  }
  return items.size === 0 ? undefined : [...items];
}

/** Trim; an empty string becomes null so optional fields can be cleared. */
export function emptyToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** Collapse spaces inside each tag name (non-strings are left for validation). */
export function collapseEach({ value }: { value: unknown }): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((item: unknown) =>
    typeof item === 'string' ? item.trim().replace(/\s+/g, ' ') : item,
  );
}

export function tagIdentity(value: unknown): unknown {
  return typeof value === 'string' ? value.toLowerCase() : value;
}

/** Collapse repeated spaces; an empty result becomes null so optional fields can be cleared. */
export function collapseToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const collapsed = value.trim().replace(/\s+/g, ' ');
  return collapsed === '' ? null : collapsed;
}

/** Lower-cases a single id (non-strings are left for validation). */
export function lowerCaseId({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.toLowerCase() : value;
}

/** Trim, upper-case; an empty string becomes null so an optional code can be cleared. */
export function emptyToNullUpper({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed.toUpperCase();
}

/** Control (except newline), zero-width and text-direction characters. */
const SIGNATURE_REMOVED_CHARS =
  /[\p{Cc}\u061c\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/gu;

/**
 * Plain-text email signature (plan 28d, 5.5): line breaks to `\n`, tabs to a
 * space, invisible and control characters removed, line ends trimmed, blank
 * lines at the edges dropped, at most one blank line in a row. Empty becomes
 * null so a signature can be cleared. Non-strings are left for validation.
 */
export function normalizeSignatureText(value: string): string | null {
  const lines = value
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/[^\S\n]/gu, (char) => (char === ' ' ? char : ' '))
    .replace(SIGNATURE_REMOVED_CHARS, (char) => (char === '\n' ? char : ''))
    .split('\n')
    .map((line) => line.trimEnd());
  const kept: string[] = [];
  for (const line of lines) {
    if (line === '' && (kept.length === 0 || kept[kept.length - 1] === '')) {
      continue;
    }
    kept.push(line);
  }
  while (kept.length > 0 && kept[kept.length - 1] === '') kept.pop();
  return kept.length === 0 ? null : kept.join('\n');
}

export function normalizeSignature({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? normalizeSignatureText(value) : value;
}
