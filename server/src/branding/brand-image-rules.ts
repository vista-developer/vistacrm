/** Per-kind words and limits of brand images (plan 19a, 5.7). Pure. */
import { BRAND_IMAGE_LIMITS } from '../common/constants';
import type { BrandImageKind } from '../generated/prisma/client';

/** The kinds that live in the library (the logo has its own routes). */
export const LIBRARY_KINDS = [
  'COVER',
  'WATERMARK',
  'CLIENT_LOGOS',
  'FOOTER_STRIP',
  'QR_CODE',
] as const satisfies readonly BrandImageKind[];

export const BRAND_IMAGE_KINDS = [...LIBRARY_KINDS, 'LOGO'] as const;

const LABELS: Record<BrandImageKind, string> = {
  LOGO: 'logo',
  COVER: 'cover photo',
  WATERMARK: 'watermark',
  CLIENT_LOGOS: 'client logos image',
  FOOTER_STRIP: 'footer brand strip',
  QR_CODE: 'QR code',
};

export function kindLabel(kind: BrandImageKind): string {
  return LABELS[kind];
}

function sizeText(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${bytes / (1024 * 1024)} MB`
    : `${bytes / 1024} kB`;
}

export function sizeMessage(kind: BrandImageKind): string {
  return `The ${kindLabel(kind)} must be ${sizeText(BRAND_IMAGE_LIMITS[kind].maxBytes)} or smaller`;
}

export function unusableMessage(kind: BrandImageKind): string {
  return `This image can't be used. Save it as a standard PNG or JPEG, at most ${BRAND_IMAGE_LIMITS[kind].maxPixels} pixels wide`;
}

export const MSG_IMAGE_NO_FILE = 'Choose an image';
export const MSG_IMAGE_TYPE = 'Use a PNG or JPEG image';
export const MSG_IMAGE_NOT_FOUND = 'Image not found';
export const MSG_IMAGE_NOT_SAVED = 'The image could not be saved. Try again';

/** "This image is used by 2 templates, 5 quotations and 1 proforma". */
export function usageMessage(
  templates: number,
  quotations: number,
  proformas = 0,
): string {
  const part = (count: number, one: string, many: string): string | null =>
    count === 0 ? null : `${count} ${count === 1 ? one : many}`;
  const parts = [
    part(templates, 'template', 'templates'),
    part(quotations, 'quotation', 'quotations'),
    part(proformas, 'proforma', 'proformas'),
  ].filter((entry): entry is string => entry !== null);
  if (parts.length === 0) return 'This image is in use';
  const last = parts.pop();
  return parts.length === 0
    ? `This image is used by ${last ?? ''}`
    : `This image is used by ${parts.join(', ')} and ${last ?? ''}`;
}
