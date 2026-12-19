/**
 * The COMPANY_BRANDING setting (plan 19, 5.12): the one logo of a company. A
 * missing row means no logo. The storage key is read by the settings service
 * only and is never returned by the API.
 */
import {
  COMPANY_LOGO_MAX_BYTES,
  COMPANY_LOGO_MAX_PIXELS,
} from '../common/constants';

export const LOGO_CONTENT_TYPES = ['image/png', 'image/jpeg'] as const;
export type LogoContentType = (typeof LOGO_CONTENT_TYPES)[number];

export type LogoValue = {
  storageKey: string;
  contentType: LogoContentType;
  byteSize: number;
  width: number;
  height: number;
  /** ISO time. */
  uploadedAt: string;
};

export type BrandingSetting = { logo: LogoValue | null };

export const NO_BRANDING: Readonly<BrandingSetting> = { logo: null };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isContentType(value: unknown): value is LogoContentType {
  return LOGO_CONTENT_TYPES.some((type) => type === value);
}

function whole(value: unknown, max: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= max
  );
}

/** Null for anything that is not a valid stored value. */
export function parseBrandingSetting(value: unknown): BrandingSetting | null {
  if (!isRecord(value) || !('logo' in value)) return null;
  const { logo } = value;
  if (logo === null) return { logo: null };
  if (!isRecord(logo)) return null;
  const { storageKey, contentType, byteSize, width, height, uploadedAt } = logo;
  if (
    typeof storageKey !== 'string' ||
    storageKey === '' ||
    !isContentType(contentType) ||
    !whole(byteSize, COMPANY_LOGO_MAX_BYTES) ||
    !whole(width, COMPANY_LOGO_MAX_PIXELS) ||
    !whole(height, COMPANY_LOGO_MAX_PIXELS) ||
    typeof uploadedAt !== 'string' ||
    Number.isNaN(Date.parse(uploadedAt))
  ) {
    return null;
  }
  return {
    logo: { storageKey, contentType, byteSize, width, height, uploadedAt },
  };
}
