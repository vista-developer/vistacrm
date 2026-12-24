import {
  Agreement01Icon,
  Building03Icon,
  ContactBookIcon,
  Invoice01Icon,
  Invoice03Icon,
  UserIcon,
} from "@hugeicons/core-free-icons";
import type { SearchHit, SearchKind } from "@/types";

type HugeIcon = typeof UserIcon;

export const SEARCH_KIND_LABEL: Record<SearchKind, string> = {
  LEAD: "Leads",
  CONTACT: "Contacts",
  ACCOUNT: "Companies",
  DEAL: "Deals",
  QUOTATION: "Quotations",
  PROFORMA: "Proformas",
};

export const SEARCH_KIND_ICON: Record<SearchKind, HugeIcon> = {
  LEAD: UserIcon,
  CONTACT: ContactBookIcon,
  ACCOUNT: Building03Icon,
  DEAL: Agreement01Icon,
  QUOTATION: Invoice03Icon,
  PROFORMA: Invoice01Icon,
};

/** Where each kind's list lives. Every list reads its search text from the `q` query key. */
const LIST_PATH: Record<SearchKind, string> = {
  LEAD: "/leads",
  CONTACT: "/contacts",
  ACCOUNT: "/companies",
  DEAL: "/deals",
  QUOTATION: "/quotations",
  PROFORMA: "/proformas",
};

/** The one place that builds "See all" links. Change the query key here if a list reads another. */
export const SEARCH_LIST_QUERY_KEY = "q";

export function searchSeeAllHref(kind: SearchKind, q: string): string {
  const params = new URLSearchParams({ [SEARCH_LIST_QUERY_KEY]: q });
  return `${LIST_PATH[kind]}?${params.toString()}`;
}

/** The record's own page. */
export function searchHitHref(hit: SearchHit): string {
  return `${LIST_PATH[hit.kind]}/${hit.id}`;
}
