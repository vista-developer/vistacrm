import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;

export type PasswordRule =
  | "minLength"
  | "maxBytes"
  | "uppercase"
  | "lowercase"
  | "digit"
  | "symbol";

/** Short labels for the requirements checklist. */
export const PASSWORD_RULE_LABELS: Record<PasswordRule, string> = {
  minLength: `At least ${PASSWORD_MIN_LENGTH} characters`,
  maxBytes: `At most ${PASSWORD_MAX_BYTES} bytes`,
  uppercase: "An uppercase letter",
  lowercase: "A lowercase letter",
  digit: "A digit",
  symbol: "A symbol (any character that is not a letter or digit)",
};

/** Mirrors server/src/common/password-policy.ts verbatim. The server stays authoritative. */
export const PASSWORD_RULE_MESSAGES: Record<PasswordRule, string> = {
  minLength: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
  maxBytes: `Password must be at most ${PASSWORD_MAX_BYTES} bytes`,
  uppercase: "Password must contain an uppercase letter",
  lowercase: "Password must contain a lowercase letter",
  digit: "Password must contain a digit",
  symbol: "Password must contain a symbol",
};

export const PASSWORD_RULE_ORDER: PasswordRule[] = [
  "minLength",
  "uppercase",
  "lowercase",
  "digit",
  "symbol",
  "maxBytes",
];

export function checkPasswordPolicy(password: string): PasswordRule[] {
  const failed: PasswordRule[] = [];
  if ([...password].length < PASSWORD_MIN_LENGTH) failed.push("minLength");
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    failed.push("maxBytes");
  }
  if (!/\p{Lu}/u.test(password)) failed.push("uppercase");
  if (!/\p{Ll}/u.test(password)) failed.push("lowercase");
  if (!/\p{Nd}/u.test(password)) failed.push("digit");
  if (!/[^\p{L}\p{N}]/u.test(password)) failed.push("symbol");
  return failed;
}

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%^&*-_=+?";
const ALL_CHARS = UPPER + LOWER + DIGITS + SYMBOLS;

/** Uniform random integer in [0, max) from crypto.getRandomValues, by rejection sampling (no modulo bias). */
function randomBelow(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    if (buffer[0] < limit) return buffer[0] % max;
  }
}

function pick(set: string): string {
  return set.charAt(randomBelow(set.length));
}

/** A strong random password that meets the policy: one of each character set, no look-alikes. */
export function generateStrongPassword(length = 16): string {
  const size = Math.max(length, 4);
  for (;;) {
    const chars = [pick(UPPER), pick(LOWER), pick(DIGITS), pick(SYMBOLS)];
    while (chars.length < size) chars.push(pick(ALL_CHARS));
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomBelow(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    const password = chars.join("");
    if (checkPasswordPolicy(password).length === 0) return password;
  }
}

export const newPasswordSchema = z.string().superRefine((value, ctx) => {
  for (const rule of checkPasswordPolicy(value)) {
    ctx.addIssue({
      code: "custom",
      message: PASSWORD_RULE_MESSAGES[rule],
    });
  }
});
