import { LEGAL_SUFFIXES } from '../constants';

const SUFFIXES_LONGEST_FIRST: readonly string[] = [...LEGAL_SUFFIXES].sort(
  (a, b) => b.length - a.length,
);

/**
 * Comparison key for duplicate detection: lowercase, `&` as "and", punctuation
 * as spaces, spaces collapsed, one trailing legal suffix removed.
 */
export function normalizeCompanyName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  for (const suffix of SUFFIXES_LONGEST_FIRST) {
    if (base.endsWith(` ${suffix}`)) {
      const stripped = base.slice(0, -(suffix.length + 1)).trim();
      if (stripped !== '') return stripped;
    }
  }
  return base;
}
