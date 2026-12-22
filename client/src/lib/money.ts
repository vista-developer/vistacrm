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

const exactFormatters = new Map<string, DecimalFormatter>();

/**
 * "AED 476.19" and "AED 500.00": like `formatMoney`, but the digits after the point stay exactly
 * as the server sent them (the currency's decimals), so net, VAT and total line up. Still a
 * string all the way to Intl.
 */
export function formatMoneyExact(amount: string, currency: string): string {
  const decimals = amount.includes(".") ? amount.split(".")[1].length : 0;
  const key = `${currency}:${decimals}`;
  try {
    let known = exactFormatters.get(key);
    if (!known) {
      known = formatter({
        style: "currency",
        currency,
        currencyDisplay: "code",
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
      exactFormatters.set(key, known);
    }
    return known.format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

/** A VAT rate for display: "5.00" becomes "5", "7.50" stays "7.5". Text only. */
export function formatRate(rate: string): string {
  return rate.includes(".") ? rate.replace(/\.?0+$/, "") : rate;
}

/**
 * "1000" or "1000.5" as whole hundredths (an integer, never a fraction), or null when it is not an
 * amount with up to two decimals or is too large to add safely.
 */
function toHundredths(text: string): number | null {
  const match = /^(\d{1,13})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0") || "0");
}

/**
 * A preview of two amounts added, as a decimal string, in whole hundredths. It is only shown to the
 * person typing; the server works out the real total. Null while either is not a valid amount.
 */
export function addAmountsPreview(a: string, b: string): string | null {
  const x = toHundredths(a);
  const y = toHundredths(b);
  if (x === null || y === null) return null;
  const sum = x + y;
  const whole = Math.floor(sum / 100);
  const cents = String(sum % 100).padStart(2, "0");
  return `${whole}.${cents}`;
}

/** True when two decimal amounts are equal; false when they differ or either is not valid. */
export function sameAmount(a: string, b: string): boolean {
  const x = toHundredths(a);
  const y = toHundredths(b);
  return x !== null && y !== null && x === y;
}
