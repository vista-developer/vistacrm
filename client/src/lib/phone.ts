import type { PhoneNumberUtil as PhoneNumberUtilType } from "google-libphonenumber";

type PhoneModule = typeof import("google-libphonenumber");

let utilPromise: Promise<{
  util: PhoneNumberUtilType;
  mod: PhoneModule;
} | null> | null = null;

/**
 * Loads google-libphonenumber on first use (it is large). Resolves to `null` if loading fails,
 * so callers can skip client validation and let the server decide.
 */
function loadPhoneLib() {
  utilPromise ??= import("google-libphonenumber")
    .then((loaded) => {
      const mod = ((loaded as { default?: PhoneModule }).default ??
        loaded) as PhoneModule;
      return { util: mod.PhoneNumberUtil.getInstance(), mod };
    })
    .catch(() => null);
  return utilPromise;
}

/** Warm the chunk up (for example when a form opens) so submit does not wait for it. */
export function preloadPhoneLib(): void {
  void loadPhoneLib();
}

function withPlus(value: string): string {
  const trimmed = value.trim();
  return trimmed.startsWith("+") ? trimmed : `+${trimmed.replace(/^0+/, "")}`;
}

/** `true` / `false`, or `null` when the library could not be loaded (do not block). */
export async function isValidPhone(value: string): Promise<boolean | null> {
  const lib = await loadPhoneLib();
  if (!lib) return null;
  try {
    return lib.util.isValidNumber(lib.util.parse(withPlus(value)));
  } catch {
    return false;
  }
}

/** E.164 text for a valid number, or `null` when it cannot be formatted (library missing or invalid). */
export async function toE164(value: string): Promise<string | null> {
  const lib = await loadPhoneLib();
  if (!lib) return null;
  try {
    const parsed = lib.util.parse(withPlus(value));
    if (!lib.util.isValidNumber(parsed)) return null;
    return lib.util.format(parsed, lib.mod.PhoneNumberFormat.E164);
  } catch {
    return null;
  }
}
