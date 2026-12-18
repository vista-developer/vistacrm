import { fieldError } from '../common/errors/field-error';
import { assertAmountFits, normalizeAmount } from '../common/money';
import { splitVat } from '../common/vat';
import {
  Prisma,
  type BillingInterval,
  type VatMode,
} from '../generated/prisma/client';
import { currencyDecimals } from '../settings/currencies';
import type { SeparatePrice } from './catalog.types';

export const MSG_ONE_PRICE_PER_PERIOD = 'Each period can have one price';
export const MSG_LINE_TWICE = 'Each service can be in a package once';
export const MSG_NONE_INCLUDED = 'Include at least one service';
export const MSG_LINE_SERVICE_GONE = 'One of these services no longer exists';
export const MSG_LINE_ARCHIVED = "Archived services can't be added";

/** Display and storage order of prices. */
export const INTERVAL_ORDER: readonly BillingInterval[] = [
  'ONE_TIME',
  'MONTHLY',
  'QUARTERLY',
  'YEARLY',
];

export type PriceInput = {
  interval: BillingInterval;
  amount: string;
  vatMode?: VatMode | undefined;
};

/** A price as stored: two-decimal string amount. */
export type StoredPrice = {
  interval: BillingInterval;
  currency: string;
  amount: string;
  vatMode: VatMode;
};

export function sortPrices<T extends { interval: BillingInterval }>(
  prices: readonly T[],
): T[] {
  return [...prices].sort(
    (a, b) =>
      INTERVAL_ORDER.indexOf(a.interval) - INTERVAL_ORDER.indexOf(b.interval),
  );
}

/**
 * The prices an item should have: normalised amounts (`1500` becomes
 * `1500.00`), VAT option defaulting to ADDED, one currency, in period order.
 * Throws 400 on `prices` for a period twice or an amount with decimals in a
 * currency without any.
 */
export function buildPrices(
  inputs: readonly PriceInput[],
  currency: string,
): StoredPrice[] {
  const seen = new Set<BillingInterval>();
  const prices: StoredPrice[] = [];
  for (const input of inputs) {
    if (seen.has(input.interval)) {
      throw fieldError('prices', MSG_ONE_PRICE_PER_PERIOD);
    }
    seen.add(input.interval);
    const amount = normalizeAmount(input.amount);
    assertAmountFits(amount, currency, 'prices');
    prices.push({
      interval: input.interval,
      currency,
      amount,
      vatMode: input.vatMode ?? 'ADDED',
    });
  }
  return sortPrices(prices);
}

export type PriceDiff = {
  /** Periods whose price is gone. */
  remove: BillingInterval[];
  update: StoredPrice[];
  insert: StoredPrice[];
};

/**
 * Rows to write so `stored` becomes `wanted`, keyed by period (one currency
 * per item in 18). An unchanged list gives three empty lists.
 */
export function diffPrices(
  stored: readonly StoredPrice[],
  wanted: readonly StoredPrice[],
): PriceDiff {
  const storedBy = new Map(stored.map((price) => [price.interval, price]));
  const wantedBy = new Map(wanted.map((price) => [price.interval, price]));
  const remove = stored
    .filter((price) => !wantedBy.has(price.interval))
    .map((price) => price.interval);
  const update: StoredPrice[] = [];
  const insert: StoredPrice[] = [];
  for (const price of wanted) {
    const current = storedBy.get(price.interval);
    if (current === undefined) insert.push(price);
    else if (
      current.amount !== price.amount ||
      current.vatMode !== price.vatMode ||
      current.currency !== price.currency
    ) {
      update.push(price);
    }
  }
  return { remove, update, insert };
}

export function hasPriceChanges(diff: PriceDiff): boolean {
  return (
    diff.remove.length > 0 || diff.update.length > 0 || diff.insert.length > 0
  );
}

export type LineInput = {
  serviceId: string;
  included: boolean;
  note: string | null;
};

/**
 * Checks a package's lines against what the database knows about the services
 * (read under a share lock). `current` holds the service ids already on the
 * package: an archived one may stay but not be newly added.
 */
export function checkLines(
  lines: readonly LineInput[],
  known: ReadonlyMap<string, { archived: boolean }>,
  current: ReadonlySet<string>,
): void {
  const ids = new Set<string>();
  for (const line of lines) {
    if (ids.has(line.serviceId)) throw fieldError('services', MSG_LINE_TWICE);
    ids.add(line.serviceId);
  }
  if (!lines.some((line) => line.included)) {
    throw fieldError('services', MSG_NONE_INCLUDED);
  }
  for (const line of lines) {
    if (!known.has(line.serviceId)) {
      throw fieldError('services', MSG_LINE_SERVICE_GONE);
    }
  }
  for (const line of lines) {
    if (known.get(line.serviceId)?.archived && !current.has(line.serviceId)) {
      throw fieldError('services', MSG_LINE_ARCHIVED);
    }
  }
}

export function sameLines(
  a: readonly LineInput[],
  b: readonly LineInput[],
): boolean {
  return (
    a.length === b.length &&
    a.every(
      (line, index) =>
        line.serviceId === b[index]?.serviceId &&
        line.included === b[index]?.included &&
        line.note === b[index]?.note,
    )
  );
}

/**
 * What the included services would cost bought separately: per period, the sum
 * of their NET prices in the package currency (net, so a mix of ADDED and
 * INCLUDED prices adds up). A period is left out when an included service has
 * no price for it. Not-included lines and other currencies never count.
 */
export function separatePrices(
  lines: readonly { included: boolean; prices: readonly StoredPrice[] }[],
  currency: string,
  rate: string,
): SeparatePrice[] {
  const included = lines.filter((line) => line.included);
  if (included.length === 0) return [];
  const places = currencyDecimals(currency) ?? 2;
  const result: SeparatePrice[] = [];
  for (const interval of INTERVAL_ORDER) {
    let sum = new Prisma.Decimal(0);
    let complete = true;
    for (const line of included) {
      const price = line.prices.find(
        (item) => item.interval === interval && item.currency === currency,
      );
      if (price === undefined) {
        complete = false;
        break;
      }
      sum = sum.plus(splitVat(price.amount, price.vatMode, rate, currency).net);
    }
    if (complete) result.push({ interval, currency, net: sum.toFixed(places) });
  }
  return result;
}

/** "A", "A and B", "A, B and C", "A, B, C and 2 more" (at most three names). */
export function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  if (names.length <= 3) {
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  }
  const more = names.length - 3;
  return `${names.slice(0, 3).join(', ')} and ${more} more`;
}
