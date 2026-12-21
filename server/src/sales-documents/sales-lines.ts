/**
 * The line shape shared by quotations and proformas (plan 20, 5.1): what a
 * line is before its totals are known, how stored JSON is read back, and the
 * audit view of a line. Pure.
 */
import type { QuotationLineValues } from '../audit/audit.types';
import type { Prisma } from '../generated/prisma/client';
import type { LineInput } from './quotation-totals';

export type Include = { name: string; included: boolean; note: string | null };

/** A line as it will be stored, before the totals are known. */
export type DraftLine = {
  serviceId: string | null;
  packageId: string | null;
  name: string;
  description: string | null;
  includes: Include[] | null;
  quantity: string;
  unitPrice: string;
  vatMode: LineInput['vatMode'];
  discount: string;
};

/** What a stored line row carries into a copy or a recalculation. */
export type StoredLineRow = {
  serviceId: string | null;
  packageId: string | null;
  name: string;
  description: string | null;
  includes: Prisma.JsonValue | null;
  quantity: { toFixed(places: number): string };
  unitPrice: { toFixed(places: number): string };
  vatMode: LineInput['vatMode'];
  discount: { toFixed(places: number): string };
};

export function readIncludes(value: Prisma.JsonValue | null): Include[] | null {
  if (!Array.isArray(value)) return null;
  const out: Include[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      continue;
    }
    const { name, included, note } = entry as Record<string, unknown>;
    if (typeof name === 'string' && typeof included === 'boolean') {
      out.push({
        name,
        included,
        note: typeof note === 'string' ? note : null,
      });
    }
  }
  return out;
}

export function kindOf(item: {
  serviceId: string | null;
  packageId: string | null;
}): 'SERVICE' | 'PACKAGE' | 'CUSTOM' {
  if (item.serviceId !== null) return 'SERVICE';
  if (item.packageId !== null) return 'PACKAGE';
  return 'CUSTOM';
}

export function auditLine(item: DraftLine): QuotationLineValues {
  return {
    kind: kindOf(item),
    catalogId: item.serviceId ?? item.packageId,
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    vatMode: item.vatMode,
    discount: item.discount,
  };
}

/** A stored line as the maths and the copy see it. */
export function storedLine(item: StoredLineRow): DraftLine {
  return {
    serviceId: item.serviceId,
    packageId: item.packageId,
    name: item.name,
    description: item.description,
    includes: readIncludes(item.includes),
    quantity: item.quantity.toFixed(2),
    unitPrice: item.unitPrice.toFixed(2),
    vatMode: item.vatMode,
    discount: item.discount.toFixed(2),
  };
}
