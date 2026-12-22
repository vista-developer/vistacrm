/** Injection token of the accounting system a tax invoice comes from. */
export const ACCOUNTING_PROVIDER = Symbol('ACCOUNTING_PROVIDER');

/** Which system issued the invoice; the same values as `TaxInvoiceSource`. */
export type AccountingSource = 'MANUAL_TALLY';

/**
 * Where tax invoices come from (plan 22, 5.1). The platform never makes a tax
 * invoice number: today a person uploads what Tally issued; a Tally adapter
 * can replace this provider later without touching the billing code.
 */
export interface AccountingProvider {
  readonly source: AccountingSource;
  /**
   * Stores the invoice file under a new key and returns the key. The database
   * already knows the content may go (a clean-up row) until the record row is
   * saved. Throws when the file could not be stored.
   */
  store(input: {
    companyId: string;
    billingCycleId: string;
    file: Buffer;
  }): Promise<{ storageKey: string }>;
}
