import type { BrandImageRef } from '../branding/branding.types';
import type {
  TemplateContent,
  TemplateImageSlot,
} from '../document-html/content';

/** Mirrored in client/src/types/index.ts (plan 19a, 4.3). */
export type QuotationTemplateListItem = {
  id: string;
  name: string;
  description: string | null;
  isDefault: boolean;
  archived: boolean;
  primaryColor: string;
  accentColor: string;
  enabledSections: number;
  usage: { quotations: number };
  updatedAt: string;
};

export type QuotationTemplateDetail = QuotationTemplateListItem & {
  numberPrefix: string | null;
  pricingStyle: 'SIMPLE' | 'DETAILED';
  content: TemplateContent;
  images: Record<TemplateImageSlot, BrandImageRef | null>;
  createdAt: string;
  actions: { archive: boolean; unarchive: boolean; makeDefault: boolean };
};

export type QuotationTemplateOption = {
  id: string;
  name: string;
  description: string | null;
  isDefault: boolean;
};

/** The preview PDF, ready to stream. */
export type TemplatePreview = { content: Buffer };
