import { ACCOUNT_EXPORT_SPEC } from '../../accounts/account-export.columns';
import {
  BILLING_CYCLE_EXPORT_SPEC,
  PAYMENT_EXPORT_SPEC,
  TAX_INVOICE_EXPORT_SPEC,
} from '../../billing/billing-export.columns';
import { SERVICE_CYCLE_EXPORT_SPEC } from '../../client-services/service-cycle-export.columns';
import { CLIENT_EXPORT_SPEC } from '../../clients/client-export.columns';
import { CONTACT_EXPORT_SPEC } from '../../contacts/contact-export.columns';
import { DEAL_EXPORT_SPEC } from '../../deals/deal-export.columns';
import { FOLLOW_UP_EXPORT_SPEC } from '../../follow-ups/follow-up-export.columns';
import { LEAD_EXPORT_SPEC } from '../../leads/lead-export.columns';
import { PROFORMA_EXPORT_SPEC } from '../../proformas/proforma-export.columns';
import { QUOTATION_EXPORT_SPEC } from '../../quotations/quotation-export.columns';
import { ALL_REPORT_REGISTRIES } from '../../reports/report-export.columns';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveColumns, type ExportColumn } from './export-columns';

type AnyColumn = ExportColumn<never>;

const REGISTRIES: Record<string, readonly AnyColumn[]> = {
  leads: LEAD_EXPORT_SPEC.registry,
  accounts: ACCOUNT_EXPORT_SPEC.registry,
  contacts: CONTACT_EXPORT_SPEC.registry,
  deals: DEAL_EXPORT_SPEC.registry,
  quotations: QUOTATION_EXPORT_SPEC.registry,
  proformas: PROFORMA_EXPORT_SPEC.registry,
  billingCycles: BILLING_CYCLE_EXPORT_SPEC.registry,
  payments: PAYMENT_EXPORT_SPEC.registry,
  taxInvoices: TAX_INVOICE_EXPORT_SPEC.registry,
  clients: CLIENT_EXPORT_SPEC.registry,
  serviceCycles: SERVICE_CYCLE_EXPORT_SPEC.registry,
  followUps: FOLLOW_UP_EXPORT_SPEC.registry,
  ...ALL_REPORT_REGISTRIES,
};

describe.each(Object.entries(REGISTRIES))('export registry %s', (_n, reg) => {
  it('has unique keys and labels', () => {
    const keys = reg.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    const labels = reg.map((c) => c.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('gives every money column a currency column that exists', () => {
    for (const column of reg.filter((c) => c.type === 'money')) {
      expect(column.currencyKey).toBeDefined();
      expect(reg.some((c) => c.key === column.currencyKey)).toBe(true);
    }
  });

  it('gives every enum column its labels', () => {
    for (const column of reg.filter((c) => c.type === 'enum')) {
      expect(column.enumLabels?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it('turns on at least one column by default', () => {
    expect(reg.some((c) => c.defaultOn)).toBe(true);
  });

  it('adds the currency of a chosen money column and keeps registry order', () => {
    const money = reg.find((c) => c.type === 'money');
    if (money === undefined) return;
    const keys = resolveColumns(reg, [money.key]).map((c) => c.key);
    expect(keys).toContain(money.currencyKey);
    const order = reg.map((c) => c.key).filter((k) => keys.includes(k));
    expect(keys).toEqual(order);
  });
});

const ROUTE_FILES: [string, string, string[]][] = [
  ['leads/leads.controller.ts', 'LEADS', ['export']],
  ['accounts/accounts.controller.ts', 'ACCOUNTS', ['export']],
  ['contacts/contacts.controller.ts', 'CONTACTS', ['export']],
  ['deals/deals.controller.ts', 'DEALS', ['export']],
  ['quotations/quotations.controller.ts', 'QUOTATIONS', ['quotations/export']],
  ['proformas/proformas.controller.ts', 'PROFORMAS', ['proformas/export']],
  [
    'billing/billing.controller.ts',
    'BILLING',
    ['billing-cycles/export', 'payments/export', 'tax-invoices/export'],
  ],
  ['clients/clients.controller.ts', 'ACCOUNTS', ['export']],
  [
    'client-services/service-cycles.controller.ts',
    'CLIENT_SERVICES',
    ['export'],
  ],
  ['follow-ups/follow-ups.controller.ts', 'TASKS', ['follow-ups/export']],
  [
    'reports/reports.controller.ts',
    'REPORTS',
    ['sales/export', 'money/export', 'service-work/export'],
  ],
];

/** The controllers pull in ESM-only packages, so their metadata is read from the source. */
describe.each(ROUTE_FILES)('%s export routes', (file, _module, paths) => {
  const source = readFileSync(join(__dirname, '..', '..', file), 'utf8');

  it.each(paths.flatMap((p) => [p, `${p}/count`]))(
    '%s is a GET with the Export permission',
    (path) => {
      const at = source.indexOf(`@Get('${path}')`);
      expect(at).toBeGreaterThan(-1);
      const next = source.slice(at, at + 160);
      expect(next).toContain(`@RequirePermission(`);
      expect(next).toMatch(
        new RegExp(`@RequirePermission\\([\\w.]+, 'export'\\)`),
      );
    },
  );

  it('declares the export routes before the :id route', () => {
    const idRoute = source.search(/@Get\('(?:[\w-]+\/)?:\w+'\)/);
    for (const p of paths) {
      const at = source.indexOf(`@Get('${p}')`);
      if (idRoute >= 0 && !p.includes('/')) expect(at).toBeLessThan(idRoute);
    }
  });
});
