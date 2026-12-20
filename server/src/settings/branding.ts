/**
 * The COMPANY_BRANDING setting (plan 19a, 3): the company logo is a BrandImage
 * of kind LOGO and this setting points at it. A missing row means no logo.
 */
export type BrandingSetting = { logo: { imageId: string } | null };

export const NO_BRANDING: Readonly<BrandingSetting> = { logo: null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Null for anything that is not a valid stored value (the old shape no longer parses). */
export function parseBrandingSetting(value: unknown): BrandingSetting | null {
  if (!isRecord(value) || !('logo' in value)) return null;
  const { logo } = value;
  if (logo === null) return { logo: null };
  if (!isRecord(logo)) return null;
  const { imageId } = logo;
  if (typeof imageId !== 'string' || !UUID.test(imageId)) return null;
  return { logo: { imageId } };
}
