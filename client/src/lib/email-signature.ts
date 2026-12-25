/** Mirrors server/src/common/constants.ts (plan 28d). */
export const EMAIL_SIGNATURE_MAX_LENGTH = 500;
export const EMAIL_SIGNATURE_MAX_LINES = 8;

/**
 * The same clean-up the server does (plan 28d 5.5): line endings, tabs, hidden characters,
 * trailing spaces, blank edges and runs of blank lines. Empty becomes null.
 */
export function normalizeSignature(text: string): string | null {
  const cleaned = text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(/[^\S\n]/gu, " ")
    .replace(
      /[\p{Cc}\u061c\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/gu,
      (char) => (char === "\n" ? char : ""),
    )
    .split("\n")
    .map((line) => line.replace(/ +$/, ""));
  const out: string[] = [];
  for (const line of cleaned) {
    if (line === "" && (out.length === 0 || out[out.length - 1] === ""))
      continue;
    out.push(line);
  }
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out.length === 0 ? null : out.join("\n");
}

export function signatureStats(text: string): {
  characters: number;
  lines: number;
  tooLong: boolean;
  tooManyLines: boolean;
} {
  const normal = normalizeSignature(text) ?? "";
  const characters = normal.length;
  const lines = normal === "" ? 0 : normal.split("\n").length;
  return {
    characters,
    lines,
    tooLong: characters > EMAIL_SIGNATURE_MAX_LENGTH,
    tooManyLines: lines > EMAIL_SIGNATURE_MAX_LINES,
  };
}
