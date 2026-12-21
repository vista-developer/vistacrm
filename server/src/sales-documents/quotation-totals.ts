/**
 * The money of a quotation (plan 19, 5.3). Pure, `Prisma.Decimal` end to end,
 * and the only place line and quotation totals are worked out; the client
 * never computes or submits a total. VAT goes through `splitVat`.
 */
import { assertAmountFits, normalizeAmount } from '../common/money';
import { fieldError } from '../common/errors/field-error';
import { splitVat } from '../common/vat';
import { Prisma, type VatMode } from '../generated/prisma/client';
import { currencyDecimals } from '../settings/currencies';

export const MSG_DISCOUNT_TOO_LARGE = 'The discount is larger than the line';
export const MSG_QUANTITY = 'The quantity must be above zero';
export const MSG_LINE_TOO_LARGE = 'This line is too large';
export const MSG_QUOTATION_TOO_LARGE = 'This quotation is too large';

// Own constructor: half-up and plenty of digits, global settings untouched.
const D = Prisma.Decimal.clone({
  precision: 40,
  rounding: Prisma.Decimal.ROUND_HALF_UP,
});
/** 12 integer digits: what Decimal(14,2) can hold. */
const LIMIT = new D('1000000000000');

/** What a line carries into the maths: strings as typed. */
export type LineInput = {
  quantity: string;
  unitPrice: string;
  vatMode: VatMode;
  /** Default "0". */
  discount?: string;
};

/** Strings with the currency's decimals. */
export type LineTotals = {
  /** quantity x unitPrice, rounded. */
  gross: string;
  net: string;
  vat: string;
  total: string;
  /** The discount as typed, with the currency's decimals. */
  discount: string;
};

export type QuotationTotals = {
  vatRate: string;
  lines: LineTotals[];
  subtotal: string;
  discountTotal: string;
  vatAmount: string;
  total: string;
};

function placesOf(currency: string): number {
  return currencyDecimals(currency) ?? 2;
}

/** Totals of one line, or a 400 on `items` when it does not fit. */
export function lineTotals(
  line: LineInput,
  ratePercent: string,
  currency: string,
): LineTotals {
  const places = placesOf(currency);
  if (!new D(line.quantity).gt(0)) {
    throw fieldError('items', MSG_QUANTITY);
  }
  const unitPrice = normalizeAmount(line.unitPrice);
  const discountText = normalizeAmount(line.discount ?? '0');
  assertAmountFits(unitPrice, currency, 'items');
  assertAmountFits(discountText, currency, 'items');

  const gross = new D(line.quantity)
    .mul(new D(unitPrice))
    .toDecimalPlaces(places, D.ROUND_HALF_UP);
  if (gross.gte(LIMIT)) throw fieldError('items', MSG_LINE_TOO_LARGE);
  const discount = new D(discountText).toDecimalPlaces(places, D.ROUND_HALF_UP);
  if (discount.gt(gross)) throw fieldError('items', MSG_DISCOUNT_TOO_LARGE);

  const figure = gross.minus(discount).toFixed(places);
  const split = splitVat(figure, line.vatMode, ratePercent, currency);
  if (new D(split.total).gte(LIMIT)) {
    throw fieldError('items', MSG_LINE_TOO_LARGE);
  }
  return {
    gross: gross.toFixed(places),
    net: split.net,
    vat: split.vat,
    total: split.total,
    discount: discount.toFixed(places),
  };
}

/**
 * Totals of a whole quotation. VAT is rounded per line and summed, so the
 * lines' VAT figures always add up to the VAT total and `total` is exactly
 * `subtotal + vatAmount`. `discountTotal` is the sum of the discounts as
 * typed, for display only.
 */
export function quotationTotals(
  lines: readonly LineInput[],
  ratePercent: string,
  currency: string,
): QuotationTotals {
  const places = placesOf(currency);
  const worked = lines.map((line) => lineTotals(line, ratePercent, currency));
  const sum = (pick: (line: LineTotals) => string): Prisma.Decimal =>
    worked.reduce((acc, line) => acc.plus(new D(pick(line))), new D(0));
  const subtotal = sum((line) => line.net);
  const vatAmount = sum((line) => line.vat);
  const total = subtotal.plus(vatAmount);
  const discountTotal = sum((line) => line.discount);
  if (total.gte(LIMIT) || discountTotal.gte(LIMIT)) {
    throw fieldError('items', MSG_QUOTATION_TOO_LARGE);
  }
  return {
    vatRate: ratePercent,
    lines: worked,
    subtotal: subtotal.toFixed(places),
    discountTotal: discountTotal.toFixed(places),
    vatAmount: vatAmount.toFixed(places),
    total: total.toFixed(places),
  };
}

/** True when every line has the same VAT option, so a total discount is meaningful. */
export function sameVatMode(lines: readonly { vatMode: VatMode }[]): boolean {
  const [first] = lines;
  return first !== undefined && lines.every((l) => l.vatMode === first.vatMode);
}
