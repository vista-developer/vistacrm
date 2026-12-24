/** A plain number or phone: it cannot run as a formula, so it stays as it is. */
const PLAIN_NUMBER = /^[+-]?\d[\d\s().-]*$/;
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * Text that a spreadsheet could run as a formula gets a leading `'`. Shared by
 * the CSV and the Excel writers (plan 27, B2.5).
 */
export function guardFormula(text: string): string {
  if (!FORMULA_START.test(text)) return text;
  if (PLAIN_NUMBER.test(text)) return text;
  return `'${text}`;
}

/**
 * Undoes `guardFormula` for a value read back from a file (plan 27, 5.7): a
 * leading `'` before `=`, `+`, `-`, `@`, a tab or a carriage return is removed.
 */
export function unguardFormula(text: string): string {
  return /^'[=+\-@\t\r]/.test(text) ? text.slice(1) : text;
}
