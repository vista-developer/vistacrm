import { Prisma, type VatMode } from '../generated/prisma/client';
import { currencyDecimals } from '../settings/currencies';

/** All strings with the currency's decimals (`"476.19"`); never numbers. */
export type VatSplit = { net: string; vat: string; total: string };

// Own constructor: 40 significant digits and half-up, so a division never
// rounds early and the global Decimal settings are never touched.
const D = Prisma.Decimal.clone({
  precision: 40,
  rounding: Prisma.Decimal.ROUND_HALF_UP,
});
const HUNDRED = new D(100);

/**
 * The one VAT calculation of the app (plan 18, 5.3). `amount` is the figure as
 * typed: the net when `ADDED`, the total when `INCLUDED`. `ratePercent` is a
 * percent string such as `"5.00"`. Rounding is half-up to the currency's
 * decimals (0 for JPY and similar). For `INCLUDED` the net is rounded first and
 * the VAT is the remainder, so net + VAT always equals the figure typed.
 */
export function splitVat(
  amount: string,
  vatMode: VatMode,
  ratePercent: string,
  currency: string,
): VatSplit {
  const places = currencyDecimals(currency) ?? 2;
  const figure = new D(amount);
  const rate = new D(ratePercent);
  const round = (value: Prisma.Decimal): Prisma.Decimal =>
    value.toDecimalPlaces(places, D.ROUND_HALF_UP);

  switch (vatMode) {
    case 'ADDED': {
      const net = round(figure);
      const vat = round(figure.mul(rate).div(HUNDRED));
      return {
        net: net.toFixed(places),
        vat: vat.toFixed(places),
        total: net.plus(vat).toFixed(places),
      };
    }
    case 'INCLUDED': {
      const total = round(figure);
      const net = round(figure.mul(HUNDRED).div(HUNDRED.plus(rate)));
      return {
        net: net.toFixed(places),
        vat: total.minus(net).toFixed(places),
        total: total.toFixed(places),
      };
    }
    default: {
      const unreachable: never = vatMode;
      throw new Error(`Unknown VAT mode ${String(unreachable)}`);
    }
  }
}
