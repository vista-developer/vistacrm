import type {
  BillingInterval,
  CatalogPrice,
  CatalogPriceInput,
  VatMode,
} from "@/types";

export const FREQUENCY_LABEL: Record<BillingInterval, string> = {
  ONE_TIME: "One time",
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  YEARLY: "Yearly",
};

export const PRICE_LABEL: Record<BillingInterval, string> = {
  ONE_TIME: "One-time price",
  MONTHLY: "Monthly price",
  QUARTERLY: "Quarterly price",
  YEARLY: "Yearly price",
};

/** The order prices are listed and typed in. */
export const INTERVAL_ORDER: readonly BillingInterval[] = [
  "ONE_TIME",
  "MONTHLY",
  "QUARTERLY",
  "YEARLY",
];

export const VAT_MODE_LABEL: Record<VatMode, string> = {
  ADDED: "VAT added",
  INCLUDED: "VAT included",
};

export const VAT_MODE_SUFFIX: Record<VatMode, string> = {
  ADDED: "+ VAT",
  INCLUDED: "incl. VAT",
};

export const VAT_MODES: readonly VatMode[] = ["ADDED", "INCLUDED"];

/** What staff type for one period: the figure as text and its VAT option. */
export type PriceRow = { amount: string; vatMode: VatMode };
export type PriceRows = Record<BillingInterval, PriceRow>;

export function emptyPriceRows(): PriceRows {
  return {
    ONE_TIME: { amount: "", vatMode: "ADDED" },
    MONTHLY: { amount: "", vatMode: "ADDED" },
    QUARTERLY: { amount: "", vatMode: "ADDED" },
    YEARLY: { amount: "", vatMode: "ADDED" },
  };
}

export function rowsFromPrices(prices: CatalogPrice[]): PriceRows {
  const rows = emptyPriceRows();
  for (const price of prices) {
    rows[price.interval] = { amount: price.amount, vatMode: price.vatMode };
  }
  return rows;
}

/** Rows with an amount, in period order, as the API takes them. */
export function rowsToInput(rows: PriceRows): CatalogPriceInput[] {
  return INTERVAL_ORDER.flatMap((interval) => {
    const amount = rows[interval].amount.trim();
    return amount === ""
      ? []
      : [{ interval, amount, vatMode: rows[interval].vatMode }];
  });
}

/** True when both would send the same prices (an empty amount ignores the VAT option). */
export function samePriceRows(a: PriceRows, b: PriceRows): boolean {
  return INTERVAL_ORDER.every((interval) => {
    const x = a[interval];
    const y = b[interval];
    const ax = x.amount.trim();
    const ay = y.amount.trim();
    if (ax === "" && ay === "") return true;
    return ax === ay && x.vatMode === y.vatMode;
  });
}

export type CatalogFormError = {
  /** Messages by API field, only for the fields the form has. */
  fields: Record<string, string>;
  /** What is left: shown above the footer. */
  message: string | null;
  /** The item was changed by someone else (409 on `version`): offer Reload. */
  stale: boolean;
  /** The item is gone (404). */
  gone: boolean;
};

/** Sorts an API error into field messages, the "changed by someone else" case and the rest. */
export function readCatalogError(
  err: unknown,
  fields: readonly string[],
): CatalogFormError {
  if (
    typeof err !== "object" ||
    err === null ||
    !("status" in err) ||
    !("message" in err)
  ) {
    return {
      fields: {},
      message: "Something went wrong. Try again.",
      stale: false,
      gone: false,
    };
  }
  const apiError = err as {
    status: number;
    message: string;
    fieldErrors?: Record<string, string[]>;
  };
  const placed: Record<string, string> = {};
  for (const [field, messages] of Object.entries(apiError.fieldErrors ?? {})) {
    if (fields.includes(field)) placed[field] = messages.join(". ");
  }
  const stale = apiError.status === 409 && /just changed/i.test(apiError.message);
  const gone = apiError.status === 404;
  const hasField = Object.keys(placed).length > 0;
  return {
    fields: placed,
    message: hasField || stale || gone ? null : apiError.message,
    stale,
    gone,
  };
}
