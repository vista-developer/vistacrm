import type { BillingInterval, VatMode } from '../generated/prisma/client';
import type { VatSplit } from '../common/vat';

export type { Paginated } from '../common/types/paginated';
export type { CurrencyOptions } from '../settings/currencies';
export type { BillingInterval, VatMode, VatSplit };

/** Mirrored in client/src/types/index.ts. */
export type VatSplitResult = { vatRate: string; lines: VatSplit[] };

export type CatalogPrice = {
  interval: BillingInterval;
  currency: string;
  /** As typed, two decimals: net when ADDED, the total when INCLUDED. */
  amount: string;
  vatMode: VatMode;
  /** At the company's current VAT rate, computed on read. */
  split: VatSplit;
};

export type ServiceItem = {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  defaultFrequency: BillingInterval;
  /** Work is due this long after its period ends (plan 24). */
  dueMonthsAfter: number;
  dueDaysAfter: number;
  /** Of its prices; the default currency when it has none. */
  currency: string;
  prices: CatalogPrice[];
  archivedAt: string | null;
  version: number;
  updatedAt: string;
  usage: {
    packages: number;
    deals: number;
    quotations: number;
    proformas: number;
    /** Companies that bought it (plan 21): distinct client companies. */
    clients: number;
  };
  actions: { edit: boolean; archive: boolean; delete: boolean };
};

/** A service as onboarding suggests it (plan 21, 4.4 `services`). */
export type ClientServiceSuggestion = {
  serviceId: string;
  name: string;
  frequency: BillingInterval;
  fromPackage: string | null;
};

export type PackageLine = {
  serviceId: string;
  name: string;
  defaultFrequency: BillingInterval;
  archived: boolean;
  included: boolean;
  note: string | null;
};

export type SeparatePrice = {
  interval: BillingInterval;
  currency: string;
  net: string;
};

export type ServicePackageItem = {
  id: string;
  name: string;
  tagline: string | null;
  currency: string;
  prices: CatalogPrice[];
  services: PackageLine[];
  separatePrices: SeparatePrice[];
  archivedAt: string | null;
  version: number;
  updatedAt: string;
  usage: { deals: number; quotations: number; proformas: number };
  actions: { edit: boolean; archive: boolean; delete: boolean };
};

export type CatalogOption = {
  kind: 'SERVICE' | 'PACKAGE';
  id: string;
  name: string;
  code: string | null;
  defaultFrequency: BillingInterval | null;
  currency: string;
  prices: CatalogPrice[];
  /** Services: the default text of a quotation line. Packages: null. */
  description: string | null;
  /** Packages: what the package contains, in package order, archived services included. Services: null. */
  lines: { name: string; included: boolean; note: string | null }[] | null;
};

export type CatalogOptions = {
  vatRate: string;
  services: CatalogOption[];
  packages: CatalogOption[];
};

export type CatalogKind = 'SERVICE' | 'PACKAGE';

/** Name and archived flag of a linked item, for deal reads. */
export type CatalogRef = { kind: CatalogKind; name: string; archived: boolean };

export type CatalogRefs = {
  services: Map<string, CatalogRef>;
  packages: Map<string, CatalogRef>;
};

/** What a quotation line copies from a catalog item when it is added (plan 19, 4.4). */
export type CatalogSnapshot = {
  name: string;
  description: string | null;
  /** Packages only. */
  includes: { name: string; included: boolean; note: string | null }[] | null;
};

export type CatalogSnapshots = {
  services: Map<string, CatalogSnapshot>;
  packages: Map<string, CatalogSnapshot>;
};
