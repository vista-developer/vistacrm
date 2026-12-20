/**
 * Pure helpers over a quotation's stored `content` (plan 19a, 5.5): the three
 * per-quotation text overrides, the editable view the client gets, and the
 * numbers' file names. No database, no clock.
 */
import { QUOTATION_CONTENT_MAX_BYTES } from '../common/constants';
import { fieldError, issuesError } from '../common/errors/field-error';
import {
  cleanText,
  parseBlocks,
  type QuotationContent,
  type QuotationSection,
  type SectionKind,
  type TemplateBlock,
} from '../document-html/content';
import { sectionTitle } from '../document-html/sections';
import type { DocumentImages } from '../document-html/types';
import type { BrandImageKind } from '../generated/prisma/client';
import type { QuotationDocument } from './quotations.types';

export type OverrideKey = 'intro' | 'scope' | 'terms';

const OVERRIDE_KIND = {
  intro: 'INTRO',
  scope: 'SCOPE',
  terms: 'TERMS',
} as const satisfies Record<OverrideKey, SectionKind>;

const OVERRIDE_WORD = {
  intro: 'Introduction',
  scope: 'Scope',
  terms: 'Terms',
} as const satisfies Record<OverrideKey, string>;

export const OVERRIDE_KEYS: readonly OverrideKey[] = [
  'intro',
  'scope',
  'terms',
];

/** `VAT/2026/12/203` becomes `VAT-2026-12-203`, for downloads and attachments. */
export function fileSafeNumber(number: string): string {
  return number.replace(/\//g, '-');
}

export function pdfFileName(number: string, version: number): string {
  return `${fileSafeNumber(number)}-v${version}.pdf`;
}

/** The first switched-on section of the kind (the one the quotation edits). */
function editableSection(
  content: QuotationContent,
  key: OverrideKey,
): QuotationSection | null {
  return (
    content.sections.find(
      (section) => section.kind === OVERRIDE_KIND[key] && section.enabled,
    ) ?? null
  );
}

export type OverrideInput = {
  serviceTitle?: string | null;
  contractPeriod?: string | null;
  intro?: unknown[];
  scope?: unknown[];
  terms?: unknown[];
};

/**
 * The content with the draft's overrides applied. Blocks are checked with the
 * template's rules and refused with the path of every problem
 * (`intro[0].text`). Returns the kinds whose text changed.
 */
export function applyOverrides(
  content: QuotationContent,
  input: OverrideInput,
): { content: QuotationContent; changed: SectionKind[] } {
  const replace = new Map<string, TemplateBlock[]>();
  const changed: SectionKind[] = [];
  for (const key of OVERRIDE_KEYS) {
    const value = input[key];
    if (value === undefined) continue;
    const section = editableSection(content, key);
    if (section === null) {
      throw fieldError(
        key,
        `This quotation's template has no ${OVERRIDE_WORD[key]} section`,
      );
    }
    const parsed = parseBlocks(value, key);
    if (!parsed.ok) throw issuesError(parsed.issues);
    if (JSON.stringify(parsed.value) !== JSON.stringify(section.blocks)) {
      replace.set(section.id, parsed.value);
      changed.push(OVERRIDE_KIND[key]);
    }
  }
  const next: QuotationContent = {
    ...content,
    fields: {
      serviceTitle:
        input.serviceTitle === undefined
          ? content.fields.serviceTitle
          : input.serviceTitle,
      contractPeriod:
        input.contractPeriod === undefined
          ? content.fields.contractPeriod
          : input.contractPeriod,
    },
    sections: content.sections.map((section) => {
      const blocks = replace.get(section.id);
      return blocks === undefined ? section : { ...section, blocks };
    }),
    frozen: null,
  };
  const size = Buffer.byteLength(JSON.stringify(next), 'utf8');
  if (size > QUOTATION_CONTENT_MAX_BYTES) {
    const key = OVERRIDE_KEYS.find(
      (candidate) => input[candidate] !== undefined,
    );
    throw fieldError(
      key ?? 'intro',
      `Use ${Math.floor(QUOTATION_CONTENT_MAX_BYTES / 1000)} kB of text or less in total`,
    );
  }
  return { content: next, changed };
}

/** The old plain-text terms of a version sent before 19a, as paragraphs. */
export function legacyTermsBlocks(terms: string): TemplateBlock[] {
  return cleanText(terms)
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .slice(0, 40)
    .map((text): TemplateBlock => ({
      type: 'paragraph',
      text: text.slice(0, 2000),
    }));
}

/** A copy of the content whose TERMS section carries the given blocks, when it has one. */
export function withLegacyTerms(
  content: QuotationContent,
  terms: string | null,
): QuotationContent {
  if (terms === null) return content;
  const section = editableSection(content, 'terms');
  if (section === null) return content;
  const blocks = legacyTermsBlocks(terms);
  const checked = parseBlocks(blocks, 'terms');
  if (!checked.ok) return content;
  return {
    ...content,
    sections: content.sections.map((candidate) =>
      candidate.id === section.id
        ? { ...candidate, blocks: checked.value }
        : candidate,
    ),
  };
}

/** What the client edits: the three texts, the two fields, the section list. */
export function documentView(
  content: QuotationContent,
  templateArchived: boolean,
): QuotationDocument {
  const blocksOf = (key: OverrideKey): TemplateBlock[] | null =>
    editableSection(content, key)?.blocks ?? null;
  return {
    template: {
      id: content.template.id,
      name: content.template.name,
      archived: templateArchived,
    },
    serviceTitle: content.fields.serviceTitle,
    contractPeriod: content.fields.contractPeriod,
    editable: {
      intro: editableSection(content, 'intro') !== null,
      scope: editableSection(content, 'scope') !== null,
      terms: editableSection(content, 'terms') !== null,
    },
    intro: blocksOf('intro'),
    scope: blocksOf('scope'),
    terms: blocksOf('terms'),
    sections: content.sections.map((section) => ({
      kind: section.kind,
      title: sectionTitle(section),
      enabled: section.enabled,
    })),
  };
}

/** `QuotationImage.slot` as the renderer's image key. */
export function imagesOf(
  rows: readonly { slot: BrandImageKind; brandImageId: string }[],
  logoId: string | null,
): DocumentImages {
  const pick = (kind: BrandImageKind): string | null =>
    rows.find((row) => row.slot === kind)?.brandImageId ?? null;
  return {
    logo: logoId,
    cover: pick('COVER'),
    watermark: pick('WATERMARK'),
    clientLogos: pick('CLIENT_LOGOS'),
    footerStrip: pick('FOOTER_STRIP'),
    qrCode: pick('QR_CODE'),
  };
}

/** The template image slots as the `QuotationImage.slot` kinds. */
export const SLOT_KIND = {
  cover: 'COVER',
  watermark: 'WATERMARK',
  clientLogos: 'CLIENT_LOGOS',
  footerStrip: 'FOOTER_STRIP',
  qrCode: 'QR_CODE',
} as const satisfies Record<string, BrandImageKind>;
