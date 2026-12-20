import { QUOTATION_NUMBER_PATTERN_MAX_LENGTH } from "@/lib/constants";
import type { QuotationResetEvery } from "@/types";

/** Mirrors plan 19a 5.9. The server decides; this gives quick messages and a preview while typing. */
export const NUMBER_TOKENS = ["{PREFIX}", "{YYYY}", "{YY}", "{MM}", "{SEQ}"] as const;

const TOKEN_PATTERN = /\{(PREFIX|YYYY|YY|MM|SEQ)\}/g;
const LITERAL_PATTERN = /^[A-Z0-9/.-]*$/;

/** The first problem with a number format, or null. */
export function checkNumberPattern(
  pattern: string,
  resetEvery: QuotationResetEvery,
): string | null {
  const text = pattern.trim();
  if (text.length < 3 || text.length > QUOTATION_NUMBER_PATTERN_MAX_LENGTH)
    return `Use 3 to ${QUOTATION_NUMBER_PATTERN_MAX_LENGTH} characters`;
  const tokens = [...text.matchAll(TOKEN_PATTERN)].map((m) => m[1]);
  const rest = text.replace(TOKEN_PATTERN, "");
  if (!LITERAL_PATTERN.test(rest))
    return "Use the tokens below and only letters, digits, / - and .";
  const count = (name: string) => tokens.filter((t) => t === name).length;
  if (count("SEQ") !== 1) return "Use {SEQ} exactly once";
  for (const name of ["PREFIX", "YYYY", "YY", "MM"])
    if (count(name) > 1) return `Use {${name}} only once`;
  if (!/^(\{|[A-Z0-9])/.test(text))
    return "Start with a token, a letter or a digit";
  const hasYear = count("YYYY") + count("YY") > 0;
  if (resetEvery === "YEAR" && !hasYear)
    return "Restarting every year needs {YYYY} or {YY} in the format";
  if (resetEvery === "MONTH" && (!hasYear || count("MM") === 0))
    return "Restarting every month needs a year token and {MM} in the format";
  return null;
}

/** "VAT/2026/12/204" for a pattern, the settings prefix, the digits and a value, on a company day (YYYY-MM-DD). */
export function previewNumber(
  pattern: string,
  prefix: string,
  digits: number,
  sequence: number,
  today: string,
): string {
  const [year = "0000", month = "01"] = today.split("-");
  const seq = String(sequence).padStart(digits, "0");
  return pattern
    .trim()
    .replace(/\{PREFIX\}/g, prefix)
    .replace(/\{YYYY\}/g, year)
    .replace(/\{YY\}/g, year.slice(-2))
    .replace(/\{MM\}/g, month)
    .replace(/\{SEQ\}/g, seq);
}
