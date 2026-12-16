import { fieldError } from '../common/errors/field-error';
import { currencyDecimals, type CurrencyOptions } from '../settings/currencies';

export const MSG_CURRENCY_INACTIVE = 'Choose one of the active currencies';
export const MSG_NO_DECIMALS = 'This currency has no decimals';

/** `12500` -> `12500.00`, `12500.5` -> `12500.50`. Input already matches the DTO pattern. */
export function normalizeAmount(amount: string): string {
  const [whole = '0', fraction = ''] = amount.split('.');
  return `${whole.replace(/^0+(?=\d)/, '')}.${fraction.padEnd(2, '0')}`;
}

/** True when the amount has a non-zero fraction (`12.00` has none). */
function hasFraction(amount: string): boolean {
  const fraction = amount.split('.')[1] ?? '';
  return /[1-9]/.test(fraction);
}

/** Throws 400 on `amount` when the currency has no decimals and the amount has some. */
export function assertAmountFits(
  amount: string | null,
  currency: string,
): void {
  if (amount === null) return;
  if ((currencyDecimals(currency) ?? 2) === 0 && hasFraction(amount)) {
    throw fieldError('amount', MSG_NO_DECIMALS);
  }
}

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
