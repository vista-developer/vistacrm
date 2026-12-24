import { dayInWords } from './export-about';

export type NameLookup = (ids: string[]) => Promise<Map<string, string>>;

/** Names for the About sheet; ids that resolve to nothing read "1 other". */
export async function namesLine(
  label: string,
  ids: readonly string[] | undefined,
  lookup: NameLookup,
): Promise<string | null> {
  if (ids === undefined || ids.length === 0) return null;
  const names = await lookup([...ids]);
  const known: string[] = [];
  let others = 0;
  for (const id of ids) {
    const name = names.get(id);
    if (name === undefined) others += 1;
    else known.push(name);
  }
  if (others > 0) known.push(others === 1 ? '1 other' : `${others} others`);
  return `${label}: ${known.join(', ')}`;
}

/** Fixed values in the words the screen shows. */
export function wordsLine(
  label: string,
  values: readonly string[] | undefined,
  words: Readonly<Record<string, string>>,
): string | null {
  if (values === undefined || values.length === 0) return null;
  return `${label}: ${values.map((value) => words[value] ?? value).join(', ')}`;
}

/** Free values such as currencies. */
export function listLine(
  label: string,
  values: readonly string[] | undefined,
): string | null {
  if (values === undefined || values.length === 0) return null;
  return `${label}: ${values.join(', ')}`;
}

export function rangeLine(
  label: string,
  from: string | undefined,
  to: string | undefined,
): string | null {
  if (from === undefined && to === undefined) return null;
  if (from !== undefined && to !== undefined) {
    return `${label}: ${dayInWords(from)} – ${dayInWords(to)}`;
  }
  return from !== undefined
    ? `${label}: from ${dayInWords(from)}`
    : `${label}: up to ${dayInWords(to ?? '')}`;
}

export function archivedLine(archived: boolean | undefined): string | null {
  return archived === true ? 'Records: Archived' : null;
}

export function compact(lines: readonly (string | null)[]): string[] {
  return lines.filter((line): line is string => line !== null);
}

/** Capitalised words of an enum code, when no label map exists. */
export function plainWords(code: string): string {
  const text = code.toLowerCase().replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
