import { guardFormula } from '../export/formula-guard';

const BOM = '\uFEFF';
const NEEDS_QUOTES = /["\r\n,;]/;

function quote(cell: string): string {
  const guarded = guardFormula(cell);
  return NEEDS_QUOTES.test(guarded)
    ? `"${guarded.replace(/"/g, '""')}"`
    : guarded;
}

/**
 * UTF-8 with a BOM, CRLF line ends, RFC 4180 quoting. Every cell goes through
 * the formula guard (plan 27, 5.4 and B2.4).
 */
export function toCsv(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): Buffer {
  const lines = [headers, ...rows].map((row) => row.map(quote).join(','));
  return Buffer.from(`${BOM}${lines.join('\r\n')}\r\n`, 'utf8');
}
