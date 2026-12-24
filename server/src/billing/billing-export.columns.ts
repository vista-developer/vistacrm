import {
  dayValue,
  moneyValue,
  yesNo,
  YES_NO_LABELS,
  type ExportColumn,
} from '../common/export/export-columns';
import {
  BILLING_CYCLE_STATUS_LABELS,
  BILLING_INTERVAL_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_SOURCE_LABELS,
  labelOf,
  labelsOf,
} from '../common/export/export-labels';
import type { ExportSpec } from '../common/export/export-runner';
import {
  compact,
  listLine,
  namesLine,
  rangeLine,
  wordsLine,
  type NameLookup,
} from '../common/export/filter-words';
import type {
  BillingCycleRow,
  PaymentListRow,
  TaxInvoiceListRow,
} from './billing.types';
import type { ListBillingCyclesDto } from './dto/list-billing-cycles.dto';
import type { ListPaymentsDto } from './dto/list-payments.dto';
import type { ListTaxInvoicesDto } from './dto/list-tax-invoices.dto';

const ID_COLUMN = {
  key: 'id',
  label: 'Record id',
  type: 'text',
  defaultOn: false,
} as const;

// --- billing periods ------------------------------------------------------------

export const BILLING_CYCLE_EXPORT_COLUMNS: readonly ExportColumn<BillingCycleRow>[] =
  [
    {
      key: 'client',
      label: 'Client',
      type: 'text',
      defaultOn: true,
      value: (r) => r.client.name,
    },
    {
      key: 'deal',
      label: 'Deal',
      type: 'text',
      defaultOn: true,
      value: (r) => r.deal.title,
    },
    {
      key: 'periodStart',
      label: 'Period start',
      type: 'date',
      defaultOn: true,
      value: (r) => dayValue(r.periodStart),
    },
    {
      key: 'periodEnd',
      label: 'Period end',
      type: 'date',
      defaultOn: true,
      value: (r) => dayValue(r.periodEnd),
    },
    {
      key: 'dueDate',
      label: 'Due on',
      type: 'date',
      defaultOn: true,
      value: (r) => dayValue(r.dueDate),
    },
    {
      key: 'status',
      label: 'Status',
      type: 'enum',
      defaultOn: true,
      enumLabels: labelsOf(BILLING_CYCLE_STATUS_LABELS),
      value: (r) => labelOf(BILLING_CYCLE_STATUS_LABELS, r.status),
    },
    {
      key: 'overdue',
      label: 'Overdue',
      type: 'enum',
      defaultOn: true,
      enumLabels: YES_NO_LABELS,
      value: (r) => yesNo(r.overdue),
    },
    {
      key: 'currency',
      label: 'Currency',
      type: 'text',
      defaultOn: true,
      value: (r) => r.currency,
    },
    {
      key: 'amount',
      label: 'Amount',
      type: 'money',
      defaultOn: true,
      currencyKey: 'currency',
      value: (r) => moneyValue(r.amount),
    },
    {
      key: 'paid',
      label: 'Paid',
      type: 'money',
      defaultOn: true,
      currencyKey: 'currency',
      value: (r) => moneyValue(r.paidAmount),
    },
    {
      key: 'outstanding',
      label: 'Outstanding',
      type: 'money',
      defaultOn: true,
      currencyKey: 'currency',
      value: (r) => moneyValue(r.outstanding),
    },
    {
      key: 'proforma',
      label: 'Proforma',
      type: 'text',
      defaultOn: true,
      // `id === null` is a proforma the reader cannot see: an empty cell.
      value: (r) =>
        r.proforma !== null && r.proforma.id !== null
          ? r.proforma.number
          : null,
    },
    {
      key: 'taxInvoice',
      label: 'Tax invoice',
      type: 'text',
      defaultOn: true,
      value: (r) => r.taxInvoices.latestNumber,
    },
    {
      key: 'dealOwner',
      label: 'Deal owner',
      type: 'text',
      defaultOn: true,
      value: (r) => r.deal.owner.name,
    },
    { ...ID_COLUMN, value: (r) => r.id },
  ];

export const BILLING_CYCLE_EXPORT_KEYS: readonly string[] =
  BILLING_CYCLE_EXPORT_COLUMNS.map((column) => column.key);

export const BILLING_CYCLE_EXPORT_SPEC: ExportSpec<BillingCycleRow> = {
  list: 'BILLING_CYCLES',
  stem: 'billing-periods',
  sheetName: 'Billing periods',
  listTitle: 'Billing periods',
  registry: BILLING_CYCLE_EXPORT_COLUMNS,
  logName: 'billing',
};

// --- payments -------------------------------------------------------------------

export const PAYMENT_EXPORT_COLUMNS: readonly ExportColumn<PaymentListRow>[] = [
  {
    key: 'paidOn',
    label: 'Paid on',
    type: 'date',
    defaultOn: true,
    value: (r) => dayValue(r.paidOn),
  },
  {
    key: 'client',
    label: 'Client',
    type: 'text',
    defaultOn: true,
    value: (r) => r.client.name,
  },
  {
    key: 'deal',
    label: 'Deal',
    type: 'text',
    defaultOn: true,
    value: (r) => r.deal.title,
  },
  {
    key: 'currency',
    label: 'Currency',
    type: 'text',
    defaultOn: true,
    value: (r) => r.currency,
  },
  {
    key: 'amount',
    label: 'Amount',
    type: 'money',
    defaultOn: true,
    currencyKey: 'currency',
    value: (r) => moneyValue(r.amount),
  },
  {
    key: 'method',
    label: 'Method',
    type: 'enum',
    defaultOn: true,
    enumLabels: labelsOf(PAYMENT_METHOD_LABELS),
    value: (r) => labelOf(PAYMENT_METHOD_LABELS, r.method),
  },
  {
    key: 'source',
    label: 'Source',
    type: 'enum',
    defaultOn: true,
    enumLabels: labelsOf(PAYMENT_SOURCE_LABELS),
    value: (r) => labelOf(PAYMENT_SOURCE_LABELS, r.source),
  },
  {
    key: 'proforma',
    label: 'Proforma',
    type: 'text',
    defaultOn: true,
    // Null without PROFORMAS view over the deal: an empty cell.
    value: (r) => r.proforma?.number ?? null,
  },
  {
    key: 'dealOwner',
    label: 'Deal owner',
    type: 'text',
    defaultOn: true,
    value: (r) => r.deal.owner.name,
  },
  { ...ID_COLUMN, value: (r) => r.id },
];

export const PAYMENT_EXPORT_KEYS: readonly string[] =
  PAYMENT_EXPORT_COLUMNS.map((column) => column.key);

export const PAYMENT_EXPORT_SPEC: ExportSpec<PaymentListRow> = {
  list: 'PAYMENTS',
  stem: 'payments',
  sheetName: 'Payments',
  listTitle: 'Payments',
  registry: PAYMENT_EXPORT_COLUMNS,
  logName: 'payments',
};

// --- tax invoices ---------------------------------------------------------------

export const TAX_INVOICE_EXPORT_COLUMNS: readonly ExportColumn<TaxInvoiceListRow>[] =
  [
    {
      key: 'invoiceNumber',
      label: 'Invoice number',
      type: 'text',
      defaultOn: true,
      value: (r) => r.invoiceNumber,
    },
    {
      key: 'issueDate',
      label: 'Issue date',
      type: 'date',
      defaultOn: true,
      value: (r) => dayValue(r.issueDate),
    },
    {
      key: 'client',
      label: 'Client',
      type: 'text',
      defaultOn: true,
      value: (r) => r.client.name,
    },
    {
      key: 'deal',
      label: 'Deal',
      type: 'text',
      defaultOn: true,
      value: (r) => r.deal.title,
    },
    {
      key: 'currency',
      label: 'Currency',
      type: 'text',
      defaultOn: true,
      value: (r) => r.currency,
    },
    {
      key: 'subtotal',
      label: 'Subtotal',
      type: 'money',
      defaultOn: true,
      currencyKey: 'currency',
      value: (r) => moneyValue(r.subtotal),
    },
    {
      key: 'vat',
      label: 'VAT',
      type: 'money',
      defaultOn: true,
      currencyKey: 'currency',
      value: (r) => moneyValue(r.vatAmount),
    },
    {
      key: 'total',
      label: 'Total',
      type: 'money',
      defaultOn: true,
      currencyKey: 'currency',
      value: (r) => moneyValue(r.total),
    },
    {
      key: 'dealOwner',
      label: 'Deal owner',
      type: 'text',
      defaultOn: true,
      value: (r) => r.deal.owner.name,
    },
    { ...ID_COLUMN, value: (r) => r.id },
  ];

export const TAX_INVOICE_EXPORT_KEYS: readonly string[] =
  TAX_INVOICE_EXPORT_COLUMNS.map((column) => column.key);

export const TAX_INVOICE_EXPORT_SPEC: ExportSpec<TaxInvoiceListRow> = {
  list: 'TAX_INVOICES',
  stem: 'tax-invoices',
  sheetName: 'Tax invoices',
  listTitle: 'Tax invoices',
  registry: TAX_INVOICE_EXPORT_COLUMNS,
  logName: 'tax-invoices',
};

// --- filter words ---------------------------------------------------------------

export type BillingFilterLookups = { users: NameLookup; accounts: NameLookup };

const DUE_WORDS = {
  OVERDUE: 'Overdue',
  NEXT_30_DAYS: 'Due in the next 30 days',
  LATER: 'Due later',
  LATE_1_30: 'Late 1 to 30 days',
  LATE_31_60: 'Late 31 to 60 days',
  LATE_61_90: 'Late 61 to 90 days',
  LATE_OVER_90: 'Late over 90 days',
};

const TAX_INVOICE_WORDS = {
  WITH: 'With a tax invoice',
  WITHOUT: 'Without a tax invoice',
};

export async function describeBillingCycleFilters(
  query: ListBillingCyclesDto,
  lookups: BillingFilterLookups,
): Promise<string[]> {
  return compact([
    wordsLine('Status', query.statuses, BILLING_CYCLE_STATUS_LABELS),
    wordsLine('Due', query.due, DUE_WORDS),
    await namesLine('Client', query.accountIds, lookups.accounts),
    listLine('Currency', query.currencies),
    await namesLine('Deal owner', query.ownerIds, lookups.users),
    wordsLine('Billing', query.intervals, BILLING_INTERVAL_LABELS),
    wordsLine('Tax invoice', query.taxInvoice, TAX_INVOICE_WORDS),
  ]);
}

export async function describePaymentFilters(
  query: ListPaymentsDto,
  lookups: BillingFilterLookups,
): Promise<string[]> {
  return compact([
    rangeLine('Paid', query.paidFrom, query.paidTo),
    listLine('Currency', query.currencies),
    await namesLine('Client', query.accountIds, lookups.accounts),
    await namesLine('Deal owner', query.ownerIds, lookups.users),
  ]);
}

export async function describeTaxInvoiceFilters(
  query: ListTaxInvoicesDto,
  lookups: BillingFilterLookups,
): Promise<string[]> {
  return compact([
    rangeLine('Issued', query.issuedFrom, query.issuedTo),
    listLine('Currency', query.currencies),
    await namesLine('Client', query.accountIds, lookups.accounts),
    await namesLine('Deal owner', query.ownerIds, lookups.users),
  ]);
}
