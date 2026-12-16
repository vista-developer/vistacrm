/** Display form: trimmed, internal whitespace collapsed. */
export function cleanTagName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/** Comparison key stored in Tag.normalizedName. */
export function normalizeTagName(name: string): string {
  return cleanTagName(name).toLowerCase();
}
