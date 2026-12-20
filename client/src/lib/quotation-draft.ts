import { AMOUNT_PATTERN } from "@/lib/deals";
import {
  QUOTATION_ITEM_DESCRIPTION_MAX_LENGTH,
  QUOTATION_ITEM_NAME_MAX_LENGTH,
} from "@/lib/constants";
import {
  blocksSignature,
  cleanBlocks,
  toDrafts,
  type BlockDraft,
} from "@/lib/document-blocks";
import { isPositiveQuantity } from "@/lib/quotations";
import type {
  BillingInterval,
  CatalogOption,
  PreviewQuotationTotalsRequest,
  QuotationDetail,
  QuotationIncludeLine,
  QuotationLine,
  QuotationLineInput,
  QuotationTotals,
  UpdateQuotationRequest,
  VatMode,
} from "@/types";

/**
 * One line as the editor holds it: every figure is the text the person typed. Nothing here adds,
 * multiplies or rounds an amount; the server works out net, VAT and totals.
 */
export type LineDraft = {
  /** Stable key for React and for matching the server's totals back to the line. */
  key: string;
  /** The saved line's id; absent on a line added in this session. */
  id?: string;
  kind: "SERVICE" | "PACKAGE" | "CUSTOM";
  /** The catalog item (service or package) the line is linked to. */
  catalogId: string | null;
  catalogArchived: boolean;
  name: string;
  /** Empty text means no description. */
  description: string;
  includes: QuotationIncludeLine[] | null;
  quantity: string;
  unitPrice: string;
  vatMode: VatMode;
  discount: string;
  /** Shown under the price when the catalog had none for this period. */
  priceHint?: string;
};

export type LineErrors = Partial<
  Record<"name" | "description" | "quantity" | "unitPrice" | "discount", string>
>;

let counter = 0;
export function newLineKey(): string {
  counter += 1;
  return `line-${counter}`;
}

export function lineFromServer(line: QuotationLine): LineDraft {
  return {
    key: line.id,
    id: line.id,
    kind: line.kind,
    catalogId: line.catalogId,
    catalogArchived: line.catalogArchived,
    name: line.name,
    description: line.description ?? "",
    includes: line.includes,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    vatMode: line.vatMode,
    discount: line.discount,
  };
}

export function customLine(): LineDraft {
  return {
    key: newLineKey(),
    kind: "CUSTOM",
    catalogId: null,
    catalogArchived: false,
    name: "",
    description: "",
    includes: null,
    quantity: "1",
    unitPrice: "",
    vatMode: "ADDED",
    discount: "",
  };
}

export const NO_CATALOG_PRICE = "No catalog price for this period. Enter the price";

/**
 * A new catalog line. Fill rule (form only): the item's price for the quotation's billing period
 * in the quotation's currency (amount and VAT option), else an empty price with a hint.
 */
export function catalogLine(
  option: CatalogOption,
  interval: BillingInterval,
  currency: string,
): LineDraft {
  const price = option.prices.find(
    (p) => p.interval === interval && p.currency === currency,
  );
  return {
    key: newLineKey(),
    kind: option.kind,
    catalogId: option.id,
    catalogArchived: false,
    name: option.name,
    description: option.kind === "SERVICE" ? (option.description ?? "") : "",
    includes: option.kind === "PACKAGE" ? option.lines : null,
    quantity: "1",
    unitPrice: price ? price.amount : "",
    vatMode: price ? price.vatMode : "ADDED",
    discount: "",
    priceHint: price ? undefined : NO_CATALOG_PRICE,
  };
}

/** Text checks only (patterns and lengths). Whether the discount fits the line is the server's call. */
export function checkLine(line: LineDraft): LineErrors {
  const errors: LineErrors = {};
  if (line.kind === "CUSTOM") {
    const name = line.name.trim();
    if (!name) errors.name = "Enter a name";
    else if (name.length > QUOTATION_ITEM_NAME_MAX_LENGTH)
      errors.name = `Use ${QUOTATION_ITEM_NAME_MAX_LENGTH} characters or fewer`;
  }
  if (line.description.length > QUOTATION_ITEM_DESCRIPTION_MAX_LENGTH) {
    errors.description = `Use ${QUOTATION_ITEM_DESCRIPTION_MAX_LENGTH} characters or fewer`;
  }
  if (!isPositiveQuantity(line.quantity.trim())) {
    errors.quantity = "Enter a quantity like 1 or 2.5";
  }
  const price = line.unitPrice.trim();
  if (!price) errors.unitPrice = "Enter a price";
  else if (!AMOUNT_PATTERN.test(price))
    errors.unitPrice = "Enter an amount like 1500 or 1500.50";
  const discount = line.discount.trim();
  if (discount && !AMOUNT_PATTERN.test(discount))
    errors.discount = "Enter an amount like 100 or 100.50";
  return errors;
}

export function hasErrors(errors: LineErrors): boolean {
  return Object.keys(errors).length > 0;
}

/** True when the figures of a line are fit to ask the server about. */
export function isPreviewable(line: LineDraft): boolean {
  const errors = checkLine(line);
  return !errors.quantity && !errors.unitPrice && !errors.discount;
}

export function toPreviewLine(
  line: LineDraft,
): PreviewQuotationTotalsRequest["lines"][number] {
  const discount = line.discount.trim();
  return {
    quantity: line.quantity.trim(),
    unitPrice: line.unitPrice.trim(),
    vatMode: line.vatMode,
    ...(discount ? { discount } : {}),
  };
}

/** One line as the update request takes it. */
export function toLineInput(line: LineDraft): QuotationLineInput {
  const base = {
    quantity: line.quantity.trim(),
    unitPrice: line.unitPrice.trim(),
    vatMode: line.vatMode,
    discount: line.discount.trim() || "0",
    description: line.description.trim() ? line.description.trim() : null,
  };
  if (line.id) {
    // A saved line keeps its catalog copy: the name is sent only for a custom line.
    return line.kind === "CUSTOM"
      ? { id: line.id, name: line.name.trim(), ...base }
      : { id: line.id, ...base };
  }
  if (line.kind === "SERVICE" && line.catalogId)
    return { serviceId: line.catalogId, ...base };
  if (line.kind === "PACKAGE" && line.catalogId)
    return { packageId: line.catalogId, ...base };
  return { name: line.name.trim(), ...base };
}

export type EditorFields = {
  currency: string;
  billingInterval: BillingInterval;
  validUntil: string;
  attentionName: string;
  /** Document fields (feature 19a); empty text means none. */
  serviceTitle: string;
  contractPeriod: string;
};

/** The texts this quotation can change; null when its template has no such section switched on. */
export type DocumentBlocks = {
  intro: BlockDraft[] | null;
  scope: BlockDraft[] | null;
  terms: BlockDraft[] | null;
};

export const DOCUMENT_SECTIONS = ["intro", "scope", "terms"] as const;
export type DocumentSection = (typeof DOCUMENT_SECTIONS)[number];

export function blocksFromServer(q: QuotationDetail): DocumentBlocks {
  const document = q.document;
  const take = (section: DocumentSection) =>
    document?.editable[section] ? toDrafts(document[section] ?? []) : null;
  return { intro: take("intro"), scope: take("scope"), terms: take("terms") };
}

export function fieldsFromServer(q: QuotationDetail): EditorFields {
  return {
    currency: q.currency,
    billingInterval: q.billingInterval,
    validUntil: q.validUntil,
    attentionName: q.attentionName ?? "",
    serviceTitle: q.document?.serviceTitle ?? "",
    contractPeriod: q.document?.contractPeriod ?? "",
  };
}

/** A comparable text of the lines: equal text means nothing the server stores has changed. */
export function linesSignature(lines: LineDraft[]): string {
  return JSON.stringify(
    lines.map((line) => [
      line.id ?? `new:${line.key}`,
      line.kind === "CUSTOM" ? line.name.trim() : "",
      line.description.trim(),
      line.quantity.trim(),
      line.unitPrice.trim(),
      line.vatMode,
      line.discount.trim() || "0",
    ]),
  );
}

type DraftState = {
  fields: EditorFields;
  lines: LineDraft[];
  blocks: DocumentBlocks;
};

/**
 * Only what differs from the saved quotation; `items` whole when any line changed, and a text
 * section (introduction, scope, terms) whole when any of its blocks changed.
 */
export function changesFor(
  saved: DraftState,
  next: DraftState,
): UpdateQuotationRequest {
  const changes: UpdateQuotationRequest = {};
  const a = saved.fields;
  const b = next.fields;
  if (b.currency !== a.currency) changes.currency = b.currency;
  if (b.billingInterval !== a.billingInterval)
    changes.billingInterval = b.billingInterval;
  if (b.validUntil !== a.validUntil) changes.validUntil = b.validUntil;
  if (b.attentionName.trim() !== a.attentionName.trim())
    changes.attentionName = b.attentionName.trim() || null;
  if (b.serviceTitle.trim() !== a.serviceTitle.trim())
    changes.serviceTitle = b.serviceTitle.trim() || null;
  if (b.contractPeriod.trim() !== a.contractPeriod.trim())
    changes.contractPeriod = b.contractPeriod.trim() || null;
  for (const section of DOCUMENT_SECTIONS) {
    const before = saved.blocks[section];
    const after = next.blocks[section];
    if (after && before && blocksSignature(after) !== blocksSignature(before))
      changes[section] = cleanBlocks(after);
  }
  if (linesSignature(next.lines) !== linesSignature(saved.lines))
    changes.items = next.lines.map(toLineInput);
  return changes;
}

/** The saved totals in the shape the preview returns, so one component shows both. */
export function totalsFromServer(q: QuotationDetail): QuotationTotals {
  return {
    vatRate: q.vatRate,
    lines: q.items.map((item) => item.totals),
    subtotal: q.subtotal,
    discountTotal: q.discountTotal,
    vatAmount: q.vatAmount,
    total: q.total,
  };
}

/** True when every line uses the same VAT option (the discount total is shown only then). */
export function sameVatMode(lines: { vatMode: VatMode }[]): boolean {
  return lines.every((line) => line.vatMode === lines[0]?.vatMode);
}
