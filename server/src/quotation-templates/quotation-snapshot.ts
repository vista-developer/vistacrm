/**
 * Pure builders of the copy a quotation keeps of its template (plan 19a, 5.5).
 * The service loads the template, locks what it must and resolves the
 * packages; these functions only shape the JSON.
 */
import { randomUUID } from 'node:crypto';
import type {
  PackageSnapshot,
  PricingStyle,
  QuotationContent,
  QuotationSection,
  TemplateContent,
  TemplateImageSlot,
} from '../document-html/content';
import type { StandardTemplateContent } from './standard-templates';

/** The template columns the snapshot reads. */
export type SnapshotTemplate = {
  id: string;
  name: string;
  numberPrefix: string | null;
  primaryColor: string;
  accentColor: string;
  pricingStyle: PricingStyle;
  content: TemplateContent;
};

export type ImageColumns = {
  coverImageId: string | null;
  watermarkImageId: string | null;
  clientLogosImageId: string | null;
  footerStripImageId: string | null;
  qrCodeImageId: string | null;
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Standard or copied content with a new id on every section. */
export function withFreshIds(
  content: StandardTemplateContent | TemplateContent,
): TemplateContent {
  const copy = clone(content);
  return {
    ...copy,
    sections: copy.sections.map((section) => ({
      ...section,
      id: randomUUID(),
    })),
  };
}

/** Image ids of a template by slot. */
export function slotIds(
  row: ImageColumns,
): Record<TemplateImageSlot, string | null> {
  return {
    cover: row.coverImageId,
    watermark: row.watermarkImageId,
    clientLogos: row.clientLogosImageId,
    footerStrip: row.footerStripImageId,
    qrCode: row.qrCodeImageId,
  };
}

/**
 * The content of a new quotation (create), or of a draft that switches
 * template: the template meta, the fields (`keep` holds the values the
 * quotation already has; null means "take the template's default"), a deep
 * copy of the sections, and the packages resolved for each PACKAGES section.
 */
export function buildQuotationContent(
  template: SnapshotTemplate,
  packages: ReadonlyMap<string, PackageSnapshot[]>,
  keep: { serviceTitle: string | null; contractPeriod: string | null } | null,
): QuotationContent {
  const { defaults, cover, sections } = clone(template.content);
  return {
    schema: 1,
    template: {
      id: template.id,
      name: template.name,
      numberPrefix: template.numberPrefix,
      primaryColor: template.primaryColor,
      accentColor: template.accentColor,
      pricingStyle: template.pricingStyle,
      cover,
    },
    fields: {
      serviceTitle: keep?.serviceTitle ?? defaults.serviceTitle,
      contractPeriod: keep?.contractPeriod ?? defaults.contractPeriod,
    },
    sections: sections.map((section): QuotationSection =>
      section.kind === 'PACKAGES'
        ? { ...section, packages: packages.get(section.id) ?? [] }
        : section,
    ),
    frozen: null,
  };
}

/** The same content with its packages resolved again (interval or currency changed, or send). */
export function withPackages(
  content: QuotationContent,
  packages: ReadonlyMap<string, PackageSnapshot[]>,
): QuotationContent {
  return {
    ...content,
    sections: content.sections.map((section) =>
      section.kind === 'PACKAGES'
        ? { ...section, packages: packages.get(section.id) ?? [] }
        : section,
    ),
  };
}

/** A revision copies the content of the version it revises, with `frozen` reset. */
export function copyForRevision(content: QuotationContent): QuotationContent {
  return { ...clone(content), frozen: null };
}
