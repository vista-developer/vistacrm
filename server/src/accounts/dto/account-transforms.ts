/** Strip spaces and dashes from a TRN; empty becomes null. */
export function stripTrn({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const stripped = value.replace(/[\s-]/g, '');
  return stripped === '' ? null : stripped;
}

export function upperOrNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim().toUpperCase();
  return trimmed === '' ? null : trimmed;
}
