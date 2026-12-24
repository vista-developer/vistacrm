import {
  moneyValue,
  resolveColumns,
  type ExportColumn,
  type ExportColumnInfo,
  type ExportContext,
  type ExportValue,
} from '../common/export/export-columns';
import {
  BILLING_INTERVAL_LABELS,
  DEAL_LOST_REASON_LABELS,
  labelOf,
  labelsOf,
} from '../common/export/export-labels';
import type {
  MoneyReport,
  SalesReport,
  ServiceWorkReport,
} from './reports.types';

export type ReportTab = 'sales' | 'money' | 'service-work';

/** What a report table is, with its rows erased to values (plan 27, B2.2). */
export type BoundTable = {
  title: string;
  info: ExportColumnInfo[];
  keys: string[];
  /** The columns to write for these keys: defaults when none, registry order, currencies added. */
  resolve: (keys?: readonly string[]) => ExportColumn<never>[];
  /** One row of values per table row, for the resolved columns. */
  values: (
    keys: readonly string[] | undefined,
    ctx: ExportContext,
  ) => ExportValue[][];
};

type TableDef<Report, Row> = {
  title: string;
  registry: readonly ExportColumn<Row>[];
  /** Null: the reader may not see this table (a part of the report is null). */
  rows: (report: Report) => Row[] | null;
};

export type ReportTableSet<Report> = Readonly<
  Record<string, TableDef<Report, never>>
>;

function def<Report, Row>(
  title: string,
  registry: readonly ExportColumn<Row>[],
  rows: (report: Report) => Row[] | null,
): TableDef<Report, Row> {
  return { title, registry, rows };
}

/** The table of a report, or null when the reader may not see it. */
export function bindTable<Report>(
  table: TableDef<Report, never>,
  report: Report,
): BoundTable | null {
  // The rows were typed with their own row type; the cast below only erases it.
  const typed = table as unknown as TableDef<Report, unknown>;
  const rows = typed.rows(report);
  if (rows === null) return null;
  const registry = typed.registry;
  return {
    title: table.title,
    info: registry.map((column) => ({
      key: column.key,
      label: column.label,
      type: column.type,
      defaultOn: column.defaultOn,
      currencyKey: column.currencyKey ?? null,
    })),
    keys: registry.map((column) => column.key),
    resolve: (keys) => resolveColumns(registry, keys),
    values: (keys, ctx) => {
      const columns = resolveColumns(registry, keys);
      return rows.map((row) => columns.map((column) => column.value(row, ctx)));
    },
  };
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** `2026-12` as "December 2026". */
export function monthWords(month: string): string {
  const [year, number] = month.split('-');
  const name = MONTH_NAMES[Number(number) - 1];
  return name === undefined || year === undefined ? month : `${name} ${year}`;
}

function percent(part: number, whole: number): number | null {
  return whole === 0 ? null : Math.round((part / whole) * 100);
}

type Col<Row> = Omit<ExportColumn<Row>, 'defaultOn'> & { defaultOn?: boolean };

/** Every report column is on by default (B2.2). */
function cols<Row>(list: readonly Col<Row>[]): ExportColumn<Row>[] {
  return list.map((column) => ({ defaultOn: true, ...column }));
}

const text = <Row>(
  key: string,
  label: string,
  value: (row: Row) => string | null,
): Col<Row> => ({ key, label, type: 'text', value });

const count = <Row>(
  key: string,
  label: string,
  value: (row: Row) => number | null,
): Col<Row> => ({ key, label, type: 'number', value });

// ---- Sales ----------------------------------------------------------------------

type StaffLeads = NonNullable<SalesReport['leads']>['byOwner'][number];
type SourceLeads = NonNullable<SalesReport['leads']>['bySource'][number];

const LEADS_BY_STAFF = cols<StaffLeads>([
  text('staff', 'Staff', (r) => r.owner.name),
  count('received', 'Received', (r) => r.received),
  count('atc', 'Tried to contact', (r) => r.atc),
  count('contacted', 'Contacted', (r) => r.contacted),
  count('qualified', 'Qualified', (r) => r.qualified),
  count('converted', 'Converted', (r) => r.converted),
  count('closed', 'Closed', (r) => r.closed),
  // Null without Deals View: an empty cell, never 0.
  count('won', 'Won', (r) => r.won),
  count('conversion', 'Conversion (%)', (r) =>
    percent(r.converted, r.received),
  ),
]);

const LEADS_BY_SOURCE = cols<SourceLeads>([
  text('source', 'Source', (r) => r.source?.name ?? 'No source'),
  count('received', 'Received', (r) => r.received),
  count('converted', 'Converted', (r) => r.converted),
  count('won', 'Won', (r) => r.won),
  count('conversion', 'Conversion (%)', (r) =>
    percent(r.converted, r.received),
  ),
]);

/** One row per staff member and value line; the counts sit on the first row only. */
type ClosedStaffRow = {
  staff: string;
  won: number | null;
  lost: number | null;
  value: string | null;
  currency: string | null;
  billing: string | null;
};

const CLOSED_BY_STAFF = cols<ClosedStaffRow>([
  text('staff', 'Staff', (r) => r.staff),
  count('won', 'Won', (r) => r.won),
  count('lost', 'Lost', (r) => r.lost),
  {
    key: 'wonValue',
    label: 'Won value',
    type: 'money',
    currencyKey: 'currency',
    value: (r) => moneyValue(r.value),
  },
  text('currency', 'Currency', (r) => r.currency),
  {
    key: 'billing',
    label: 'Billing',
    type: 'enum',
    enumLabels: labelsOf(BILLING_INTERVAL_LABELS),
    value: (r) => r.billing,
  },
]);

type LostReasonRow = { reason: string; deals: number };

const LOST_REASONS = cols<LostReasonRow>([
  text('reason', 'Reason', (r) => r.reason),
  count('deals', 'Deals', (r) => r.deals),
]);

/** One row per stage and value line; the counts sit on the first row only. */
type OpenStageRow = {
  stage: string;
  chance: number | null;
  deals: number | null;
  withoutAmount: number | null;
  value: string | null;
  weighted: string | null;
  currency: string | null;
  billing: string | null;
};

const OPEN_BY_STAGE = cols<OpenStageRow>([
  text('stage', 'Stage', (r) => r.stage),
  count('chance', 'Chance (%)', (r) => r.chance),
  count('deals', 'Deals', (r) => r.deals),
  count('withoutAmount', 'Without amount', (r) => r.withoutAmount),
  {
    key: 'value',
    label: 'Value',
    type: 'money',
    currencyKey: 'currency',
    value: (r) => moneyValue(r.value),
  },
  {
    key: 'weighted',
    label: 'Weighted value',
    type: 'money',
    currencyKey: 'currency',
    value: (r) => moneyValue(r.weighted),
  },
  text('currency', 'Currency', (r) => r.currency),
  {
    key: 'billing',
    label: 'Billing',
    type: 'enum',
    enumLabels: labelsOf(BILLING_INTERVAL_LABELS),
    value: (r) => r.billing,
  },
]);

function closedRows(report: SalesReport): ClosedStaffRow[] | null {
  const closed = report.closedDeals;
  if (closed === null) return null;
  return closed.byOwner.flatMap((row): ClosedStaffRow[] => {
    const name = row.owner.name;
    if (row.wonByCurrency.length === 0) {
      return [
        {
          staff: name,
          won: row.won,
          lost: row.lost,
          value: null,
          currency: null,
          billing: null,
        },
      ];
    }
    return row.wonByCurrency.map((line, index) => ({
      staff: name,
      won: index === 0 ? row.won : null,
      lost: index === 0 ? row.lost : null,
      value: line.value,
      currency: line.currency,
      billing: labelOf(BILLING_INTERVAL_LABELS, line.billingInterval),
    }));
  });
}

function stageRows(report: SalesReport): OpenStageRow[] | null {
  const open = report.openDeals;
  if (open === null) return null;
  return open.byStage.flatMap((row): OpenStageRow[] => {
    const base = {
      stage: row.stage.name,
      chance: row.stage.probability,
    };
    if (row.byCurrency.length === 0) {
      return [
        {
          ...base,
          deals: row.deals,
          withoutAmount: row.withoutAmount,
          value: null,
          weighted: null,
          currency: null,
          billing: null,
        },
      ];
    }
    return row.byCurrency.map((line, index) => ({
      stage: base.stage,
      chance: index === 0 ? base.chance : null,
      deals: index === 0 ? row.deals : null,
      withoutAmount: index === 0 ? row.withoutAmount : null,
      value: line.value,
      weighted: line.weighted,
      currency: line.currency,
      billing: labelOf(BILLING_INTERVAL_LABELS, line.billingInterval),
    }));
  });
}

export const SALES_TABLES: ReportTableSet<SalesReport> = {
  'leads-by-staff': def<SalesReport, StaffLeads>(
    'Leads by staff',
    LEADS_BY_STAFF,
    (report) => report.leads?.byOwner ?? null,
  ),
  'leads-by-source': def<SalesReport, SourceLeads>(
    'Where leads came from',
    LEADS_BY_SOURCE,
    (report) => report.leads?.bySource ?? null,
  ),
  'closed-by-staff': def<SalesReport, ClosedStaffRow>(
    'Deals won and lost by staff',
    CLOSED_BY_STAFF,
    closedRows,
  ),
  'lost-reasons': def<SalesReport, LostReasonRow>(
    'Lost reasons',
    LOST_REASONS,
    (report) =>
      report.closedDeals?.lost.byReason.map((row) => ({
        reason:
          row.reason === null
            ? 'No reason given'
            : (labelOf(DEAL_LOST_REASON_LABELS, row.reason) ?? row.reason),
        deals: row.deals,
      })) ?? null,
  ),
  'open-by-stage': def<SalesReport, OpenStageRow>(
    'Open deals by stage',
    OPEN_BY_STAGE,
    stageRows,
  ),
} as unknown as ReportTableSet<SalesReport>;

// ---- Money ----------------------------------------------------------------------

type MonthMoneyRow = {
  month: string;
  currency: string;
  received: string;
  payments: number;
  invoicedNet: string;
  invoicedVat: string;
  invoicedTotal: string;
  invoices: number;
};

const money = <Row>(
  key: string,
  label: string,
  value: (row: Row) => string | null,
): Col<Row> => ({
  key,
  label,
  type: 'money',
  currencyKey: 'currency',
  value: (row) => moneyValue(value(row)),
});

const MONEY_MONTHS = cols<MonthMoneyRow>([
  text('month', 'Month', (r) => monthWords(r.month)),
  text('currency', 'Currency', (r) => r.currency),
  money('received', 'Received', (r) => r.received),
  count('payments', 'Payments', (r) => r.payments),
  money('invoicedNet', 'Invoiced (net)', (r) => r.invoicedNet),
  money('invoicedVat', 'Invoiced VAT', (r) => r.invoicedVat),
  money('invoicedTotal', 'Invoiced (total)', (r) => r.invoicedTotal),
  count('invoices', 'Tax invoices', (r) => r.invoices),
]);

type AgeingTableRow = {
  currency: string;
  bucket: string;
  periods: number;
  amount: string;
};

const AGEING_LABELS: Readonly<Record<string, string>> = {
  NOT_DUE: 'Not due yet',
  LATE_1_30: '1–30 days late',
  LATE_31_60: '31–60 days late',
  LATE_61_90: '61–90 days late',
  LATE_OVER_90: 'Over 90 days late',
};

const RECEIVABLES = cols<AgeingTableRow>([
  text('bucket', 'How late', (r) => r.bucket),
  text('currency', 'Currency', (r) => r.currency),
  count('periods', 'Bills', (r) => r.periods),
  money('amount', 'Still to pay', (r) => r.amount),
]);

type TopClientRow = {
  currency: string;
  client: string;
  amount: string;
  payments: number;
};

const TOP_CLIENTS = cols<TopClientRow>([
  text('client', 'Client', (r) => r.client),
  text('currency', 'Currency', (r) => r.currency),
  money('amount', 'Received', (r) => r.amount),
  count('payments', 'Payments', (r) => r.payments),
]);

type TopStaffRow = {
  currency: string;
  staff: string;
  amount: string;
  previous: string;
  changePercent: number | null;
};

const TOP_STAFF = cols<TopStaffRow>([
  text('staff', 'Staff', (r) => r.staff),
  text('currency', 'Currency', (r) => r.currency),
  money('amount', 'Received', (r) => r.amount),
  money('previous', 'Previous period', (r) => r.previous),
  count('changePercent', 'Change (%)', (r) => r.changePercent),
]);

export const MONEY_TABLES: ReportTableSet<MoneyReport> = {
  months: def<MoneyReport, MonthMoneyRow>(
    'Money by month',
    MONEY_MONTHS,
    (report) =>
      report.months.flatMap((month) =>
        month.byCurrency.map((cell) => ({
          month: month.month,
          currency: cell.currency,
          received: cell.received,
          payments: cell.payments,
          invoicedNet: cell.invoicedNet,
          invoicedVat: cell.invoicedVat,
          invoicedTotal: cell.invoicedTotal,
          invoices: cell.invoices,
        })),
      ),
  ),
  receivables: def<MoneyReport, AgeingTableRow>(
    'Receivables ageing',
    RECEIVABLES,
    (report) =>
      report.receivables.byCurrency.flatMap((line) =>
        line.buckets.map((bucket) => ({
          currency: line.currency,
          bucket: AGEING_LABELS[bucket.bucket] ?? bucket.bucket,
          periods: bucket.periods,
          amount: bucket.amount,
        })),
      ),
  ),
  'top-clients': def<MoneyReport, TopClientRow>(
    'Top clients',
    TOP_CLIENTS,
    (report) =>
      report.topClients.flatMap((rank) =>
        rank.rows.map((row) => ({
          currency: rank.currency,
          client: row.account.name,
          amount: row.amount,
          payments: row.payments,
        })),
      ),
  ),
  'top-staff': def<MoneyReport, TopStaffRow>('Top staff', TOP_STAFF, (report) =>
    report.topStaff.byCurrency.flatMap((rank) =>
      rank.rows.map((row) => ({
        currency: rank.currency,
        staff: row.owner.name,
        amount: row.amount,
        previous: row.previous,
        changePercent: row.changePercent,
      })),
    ),
  ),
} as unknown as ReportTableSet<MoneyReport>;

// ---- Service work ---------------------------------------------------------------

type OutcomeRow = {
  name: string;
  due: number;
  onTime: number;
  doneLate: number;
  skipped: number;
  open: number;
  lateNow: number;
  onTimeRate: number | null;
};

function outcomeColumns(nameLabel: string): ExportColumn<OutcomeRow>[] {
  return cols<OutcomeRow>([
    text('name', nameLabel, (r) => r.name),
    count('due', 'Due', (r) => r.due),
    count('onTime', 'On time', (r) => r.onTime),
    count('doneLate', 'Done late', (r) => r.doneLate),
    count('skipped', 'Skipped', (r) => r.skipped),
    count('open', 'Open', (r) => r.open),
    count('lateNow', 'Late now', (r) => r.lateNow),
    count('onTimeRate', 'On-time rate (%)', (r) => r.onTimeRate),
  ]);
}

export const SERVICE_WORK_TABLES: ReportTableSet<ServiceWorkReport> = {
  months: def<ServiceWorkReport, OutcomeRow>(
    'Service work by month',
    outcomeColumns('Month'),
    (report) =>
      report.months.map((row) => ({ ...row, name: monthWords(row.month) })),
  ),
  'by-service': def<ServiceWorkReport, OutcomeRow>(
    'Service work by service',
    outcomeColumns('Service'),
    (report) =>
      report.byService.map((row) => ({ ...row, name: row.service.name })),
  ),
  'by-person': def<ServiceWorkReport, OutcomeRow>(
    'Service work by person',
    outcomeColumns('Person'),
    (report) =>
      report.byPerson.map((row) => ({ ...row, name: row.person.name })),
  ),
} as unknown as ReportTableSet<ServiceWorkReport>;

/** The table keys per tab, for the DTO's `table` check. */
export const SALES_TABLE_KEYS = Object.keys(SALES_TABLES);
export const MONEY_TABLE_KEYS = Object.keys(MONEY_TABLES);
export const SERVICE_WORK_TABLE_KEYS = Object.keys(SERVICE_WORK_TABLES);

/** Every column key of every table of a tab: what the DTO's `columns` check accepts. */
function keysOf<Report>(set: ReportTableSet<Report>): string[] {
  const out = new Set<string>();
  for (const table of Object.values(set)) {
    const typed = table as unknown as TableDef<Report, unknown>;
    for (const column of typed.registry) out.add(column.key);
  }
  return [...out];
}

export const SALES_COLUMN_KEYS = keysOf(SALES_TABLES);
export const MONEY_COLUMN_KEYS = keysOf(MONEY_TABLES);
export const SERVICE_WORK_COLUMN_KEYS = keysOf(SERVICE_WORK_TABLES);

// Used by the unit specs, which walk every registry.
export const ALL_REPORT_REGISTRIES: Readonly<
  Record<string, readonly ExportColumn<never>[]>
> = {
  ...Object.fromEntries(
    Object.entries(SALES_TABLES).map(([key, table]) => [
      `sales/${key}`,
      (table as unknown as TableDef<unknown, never>).registry,
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(MONEY_TABLES).map(([key, table]) => [
      `money/${key}`,
      (table as unknown as TableDef<unknown, never>).registry,
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(SERVICE_WORK_TABLES).map(([key, table]) => [
      `service-work/${key}`,
      (table as unknown as TableDef<unknown, never>).registry,
    ]),
  ),
};
