/** Digits only after removing spaces and dashes; null unless exactly 15 digits. */
export function normalizeTrn(input: string): string | null {
  const digits = input.replace(/[\s-]/g, '');
  return /^\d{15}$/.test(digits) ? digits : null;
}
