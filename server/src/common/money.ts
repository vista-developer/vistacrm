import { currencyDecimals } from '../settings/currencies';
import { fieldError } from './errors/field-error';

export const AMOUNT_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;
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

/** True when the amount cannot be held by the currency (decimals in a currency without any). */
export function amountOverflowsCurrency(
  amount: string,
  currency: string,
): boolean {
  return (currencyDecimals(currency) ?? 2) === 0 && hasFraction(amount);
}

/** Throws 400 on `field` when the currency has no decimals and the amount has some. */
export function assertAmountFits(
  amount: string | null,
  currency: string,
  field = 'amount',
): void {
  if (amount === null) return;
  if (amountOverflowsCurrency(amount, currency)) {
    throw fieldError(field, MSG_NO_DECIMALS);
  }
}
