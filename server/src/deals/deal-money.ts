import { fieldError } from '../common/errors/field-error';
import {
  MSG_NO_DECIMALS,
  assertAmountFits,
  normalizeAmount,
} from '../common/money';
import { splitVat } from '../common/vat';
import type { VatMode } from '../generated/prisma/client';
import type { CurrencyOptions } from '../settings/currencies';

export const MSG_CURRENCY_INACTIVE = 'Choose one of the active currencies';
export { MSG_NO_DECIMALS };

export type DealMoney = {
  currency: string;
  /** Two decimals, or null when not known yet. */
  amount: string | null;
};

/**
 * Create: the sent currency must be active; none sent takes the default.
 * Throws 400 on `currency` or `amount`.
 */
export function resolveCreateMoney(
  request: {
    currency?: string | undefined;
    amount?: string | null | undefined;
  },
  options: CurrencyOptions,
): DealMoney {
  const currency = request.currency ?? options.default;
  if (!options.active.includes(currency)) {
    throw fieldError('currency', MSG_CURRENCY_INACTIVE);
  }
  const amount =
    request.amount === undefined || request.amount === null
      ? null
      : normalizeAmount(request.amount);
  assertAmountFits(amount, currency);
  return { currency, amount };
}

export type DealMoneyUpdate = DealMoney & {
  currencyChanged: boolean;
  amountChanged: boolean;
};

/**
 * Update: "active" is checked only when the code really changes, so a deal in
 * a turned-off currency stays editable and keeps it. The decimals rule is
 * checked on the resulting pair whenever either one changes. Neither value is
 * ever recalculated.
 */
export function resolveUpdateMoney(
  existing: DealMoney,
  request: {
    currency?: string | undefined;
    amount?: string | null | undefined;
  },
  options: CurrencyOptions,
): DealMoneyUpdate {
  const currencyChanged =
    request.currency !== undefined && request.currency !== existing.currency;
  if (currencyChanged && !options.active.includes(request.currency ?? '')) {
    throw fieldError('currency', MSG_CURRENCY_INACTIVE);
  }
  const currency = currencyChanged
    ? (request.currency ?? existing.currency)
    : existing.currency;
  const requested =
    request.amount === undefined
      ? existing.amount
      : request.amount === null
        ? null
        : normalizeAmount(request.amount);
  const amountChanged = requested !== existing.amount;
  if (currencyChanged || amountChanged) assertAmountFits(requested, currency);
  return { currency, amount: requested, currencyChanged, amountChanged };
}

/** The VAT columns of a deal. The split is null exactly when the amount is. */
export type DealVat = {
  vatMode: VatMode;
  vatRate: string | null;
  netAmount: string | null;
  vatAmount: string | null;
};

const NO_SPLIT = { vatRate: null, netAmount: null, vatAmount: null } as const;

function splitOf(
  money: DealMoney,
  vatMode: VatMode,
  rate: string,
): Pick<DealVat, 'vatRate' | 'netAmount' | 'vatAmount'> {
  if (money.amount === null) return NO_SPLIT;
  const { net, vat } = splitVat(money.amount, vatMode, rate, money.currency);
  return { vatRate: rate, netAmount: net, vatAmount: vat };
}

/** Create: the option defaults to ADDED; the split is worked out when there is an amount. */
export function resolveCreateVat(
  money: DealMoney,
  requestedMode: VatMode | undefined,
  rate: string,
): DealVat {
  const vatMode = requestedMode ?? 'ADDED';
  return { vatMode, ...splitOf(money, vatMode, rate) };
}

export type DealVatUpdate = DealVat & {
  vatModeChanged: boolean;
  /** True when the stored split columns must be written (new split or cleared). */
  splitChanged: boolean;
};

/**
 * Update (plan 18, 5.3). The split is recomputed at the current rate when the
 * amount, the currency or the VAT option changes while an amount is set;
 * cleared when the amount is cleared; otherwise the stored split is kept, so
 * a later rate change never rewrites a deal. Only the option changing with no
 * amount stores the option alone.
 */
export function resolveUpdateVat(
  existing: DealVat,
  money: DealMoneyUpdate,
  requestedMode: VatMode | undefined,
  rate: string,
): DealVatUpdate {
  const vatMode = requestedMode ?? existing.vatMode;
  const vatModeChanged = vatMode !== existing.vatMode;
  const touched =
    money.amountChanged || money.currencyChanged || vatModeChanged;
  if (!touched) {
    return { ...existing, vatModeChanged, splitChanged: false };
  }
  if (money.amount === null) {
    const hadSplit = existing.vatRate !== null;
    return { vatMode, ...NO_SPLIT, vatModeChanged, splitChanged: hadSplit };
  }
  return {
    vatMode,
    ...splitOf(money, vatMode, rate),
    vatModeChanged,
    splitChanged: true,
  };
}
