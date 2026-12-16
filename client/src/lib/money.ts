import type { BillingInterval } from "@/types";

/**
 * The TypeScript lib may not know `trailingZeroDisplay` or a string passed to `format`. The
 * amount stays a decimal string all the way to Intl (never `Number()` or `parseFloat`), so these
 * types are widened here and nowhere else.
 */
type MoneyFormatOptions = Intl.NumberFormatOptions & {
  trailingZeroDisplay?: "auto" | "stripIfInteger";
};
type DecimalFormatter = { format(value: string): string };

function formatter(options: MoneyFormatOptions): DecimalFormatter {
  return new Intl.NumberFormat("en-AE", options) as unknown as DecimalFormatter;
}

const formatters = new Map<string, DecimalFormatter>();

/** "AED 1,000" and "USD 12,500.50": whole amounts drop the zeros. `amount` is a decimal string. */
export function formatMoney(amount: string, currency: string): string {
  try {
    let known = formatters.get(currency);
    if (!known) {
      known = formatter({
        style: "currency",
        currency,
        currencyDisplay: "code",
        // The server stores two decimals for every currency, whatever Intl's default is.
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
        trailingZeroDisplay: "stripIfInteger",
      });
      formatters.set(currency, known);
    }
    return known.format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

const plain = formatter({
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  trailingZeroDisplay: "stripIfInteger",
});

/** A grouped number with no currency and no period ("12,500.50"), for History. */
export function formatAmount(amount: string): string {
  try {
    return plain.format(amount);
  } catch {
    return amount;
  }
}

/** The short suffix after a price ("/m"), or null for one-time work. */
export const PERIOD_SUFFIX: Record<BillingInterval, string | null> = {
  ONE_TIME: null,
  MONTHLY: "/m",
  QUARTERLY: "/q",
  YEARLY: "/y",
};

/** The suffix in words, for screen readers. */
export const PERIOD_SPOKEN: Record<BillingInterval, string | null> = {
  ONE_TIME: null,
  MONTHLY: "per month",
  QUARTERLY: "per quarter",
  YEARLY: "per year",
};

/** Currency names come from the browser, so no list is copied into the client. */
export function currencyName(code: string): string {
  try {
    return (
      new Intl.DisplayNames("en", { type: "currency" }).of(code) ?? code
    );
  } catch {
    return code;
  }
}

/** "AED, UAE Dirham" style label for pickers. */
export function currencyLabel(code: string): string {
  const name = currencyName(code);
  return name === code ? code : `${code} · ${name}`;
}
