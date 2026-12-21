import {
  ONLINE_PAYMENT_MAX_MINOR,
  ONLINE_PAYMENT_MINIMUM,
} from '../common/constants';
import { Prisma } from '../generated/prisma/client';
import { currencyDecimals } from '../settings/currencies';

/** Only currencies with a listed minimum can be paid online. */
export function isPayableCurrency(code: string): boolean {
  return Object.hasOwn(ONLINE_PAYMENT_MINIMUM, code);
}

/**
 * The amount in the currency's smallest unit, for the gateway. Null for a
 * currency that cannot be paid online, an amount that is not positive, or one
 * that is not a whole number of units. Never rounds.
 */
export function toMinorUnits(
  amount: Prisma.Decimal,
  currency: string,
): number | null {
  const places = currencyDecimals(currency);
  if (places === null || !isPayableCurrency(currency)) return null;
  if (!amount.gt(0)) return null;
  const scaled = amount.mul(new Prisma.Decimal(10).pow(places));
  if (!scaled.isInteger() || scaled.gt(Number.MAX_SAFE_INTEGER)) return null;
  return scaled.toNumber();
}

/**
 * What the gateway reports, back to a decimal amount. Only currencies with 0
 * or 2 decimals are known to the app; a currency with three decimals that
 * arrived as a "received" amount would be read with two and then differs from
 * what we asked for, so it is flagged AMOUNT_MISMATCH rather than trusted.
 */
export function fromMinorUnits(
  minor: number,
  currency: string,
): Prisma.Decimal {
  const places = currencyDecimals(currency) ?? 2;
  return new Prisma.Decimal(minor).div(new Prisma.Decimal(10).pow(places));
}

/** The total can be taken online: listed currency, at or above the minimum, within the gateway's limit. */
export function canPayOnline(
  amount: Prisma.Decimal,
  currency: string,
): boolean {
  const minor = toMinorUnits(amount, currency);
  const minimum = ONLINE_PAYMENT_MINIMUM[currency];
  if (minor === null || minimum === undefined) return false;
  return amount.gte(minimum) && minor <= ONLINE_PAYMENT_MAX_MINOR;
}
