/**
 * Helpers for list filters that hold several values in one URL key ("a,b,c").
 * Shared by every list so parsing, adding and removing behave the same everywhere.
 */

/** At most this many values per field (the API rejects more). */
export const MAX_FILTER_VALUES = 50;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

type Accept = (value: string) => boolean;

/** Splits "a,b" into trimmed, valid, de-duplicated values, capped at `MAX_FILTER_VALUES`. */
export function parseListParam(
  raw: string | null,
  accept: Accept = () => true,
): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const value = part.trim();
    if (value && accept(value) && !out.includes(value)) out.push(value);
    if (out.length >= MAX_FILTER_VALUES) break;
  }
  return out;
}

function toParam(values: string[]): string | null {
  return values.length > 0 ? values.join(",") : null;
}

/** New URL value with `value` added (unchanged when present or at the cap). `null` when empty. */
export function addListValue(
  raw: string | null,
  value: string,
  accept?: Accept,
): string | null {
  const values = parseListParam(raw, accept);
  if (!values.includes(value) && values.length < MAX_FILTER_VALUES) {
    values.push(value);
  }
  return toParam(values);
}

/** New URL value with `value` removed. `null` when nothing is left. */
export function removeListValue(
  raw: string | null,
  value: string,
  accept?: Accept,
): string | null {
  return toParam(parseListParam(raw, accept).filter((v) => v !== value));
}

/** Comma-joined API value, or `undefined` when the list is empty. */
export function joinListParam(values: string[]): string | undefined {
  return values.length > 0 ? values.join(",") : undefined;
}

export type ParamPatch = Record<string, string | null>;
/** `setParams` from `useUrlQuery`: a patch, or a function of the latest pending query. */
export type SetParams = (
  patch: ParamPatch | ((latest: URLSearchParams) => ParamPatch),
) => void;

/** Adds or removes one value of a list key, based on the latest pending URL (so quick ticks all apply). */
export function toggleListParam(
  setParams: SetParams,
  key: string,
  value: string,
  selected: boolean,
  accept?: Accept,
): void {
  setParams((latest) => ({
    [key]: selected
      ? addListValue(latest.get(key), value, accept)
      : removeListValue(latest.get(key), value, accept),
  }));
}

/**
 * Handlers for one multi-value field in the URL: tick/untick one value, clear the field, and
 * remove one value (for chips). `onPick` gets the label of a value that was just ticked.
 */
export function listFieldHandlers(
  setParams: SetParams,
  key: string,
  options: {
    accept?: Accept;
    onPick?: (value: string, label: string) => void;
  } = {},
) {
  return {
    onToggle: (value: string, on: boolean, label: string) => {
      if (on) options.onPick?.(value, label);
      toggleListParam(setParams, key, value, on, options.accept);
    },
    onRemoveValue: (value: string) =>
      toggleListParam(setParams, key, value, false, options.accept),
    onClear: () => setParams({ [key]: null }),
  };
}

/** The value when it is one of `allowed`, else `fallback`: a sort read from the URL. */
export function parseSortValue<T extends string>(
  allowed: readonly T[],
  value: string | null,
  fallback: T,
): T {
  return allowed.find((s) => s === value) ?? fallback;
}
