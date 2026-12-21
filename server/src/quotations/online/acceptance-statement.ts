import { money } from '../../document-html/format';

/**
 * The sentence the client ticks (plan 19b, 5.5), built on the server from the
 * frozen document and stored exactly as shown. Pure.
 */
export function acceptanceStatement(input: {
  number: string;
  version: number;
  seller: string;
  client: string;
  /** The stored total with the currency's decimals. */
  total: string;
  currency: string;
  /** "per month" and so on; null for a one-time price. */
  period: string | null;
}): string {
  const amount = money(input.total, input.currency);
  const period = input.period === null ? '' : ` ${input.period}`;
  return (
    `I accept quotation ${input.number} (version ${input.version}) from ` +
    `${input.seller} for ${amount}${period}, including its terms, on behalf ` +
    `of ${input.client}, and I am allowed to do so.`
  );
}
