/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unnecessary-type-assertion */
import { HttpException, Logger } from '@nestjs/common';
import { addLocalDays, companyDay } from '../common/company-time';
import type { AuthUser, PermissionEntry } from '../common/types/auth-user';
import {
  PermissionModule,
  Prisma,
  SystemRole,
} from '../generated/prisma/client';
import {
  parseTemplateContent,
  type QuotationContent,
} from '../document-html/content';
import {
  buildQuotationContent,
  withFreshIds,
} from '../quotation-templates/quotation-snapshot';
import { STANDARD_TEMPLATES } from '../quotation-templates/standard-templates';
import { DEFAULT_QUOTATION_SETTINGS } from '../settings/quotation-settings';
import { SalesLinesService } from '../sales-documents/sales-lines.service';
import { QuotationsService } from './quotations.service';

beforeAll(() => Logger.overrideLogger(false));
afterAll(() => Logger.overrideLogger(['log', 'warn', 'error']));

const D = (value: string | number): Prisma.Decimal => new Prisma.Decimal(value);

const COMPANY = 'company-1';
const OTHER_COMPANY = 'company-2';
const ZONE = 'Asia/Dubai';
const SALES_ID = 'user-sales';
const BOSS_ID = 'user-boss';
const OTHER_ID = 'user-other';
const ADMIN_ID = 'user-admin';
const DEAL = 'deal-1';
const TODAY = companyDay(new Date(), ZONE);
const TEMPLATE = '9d1b7c52-3d1e-4c0a-9a41-6f0d2b7e8a09';
const LOGO = '7e1b7c52-3d1e-4c0a-9a41-6f0d2b7e8a10';

/** The content a created draft has: the standard template, copied. */
function draftContent(
  frozen: QuotationContent['frozen'] = null,
): QuotationContent {
  const standard = STANDARD_TEMPLATES[0];
  if (standard === undefined) throw new Error('no standard template');
  const parsed = parseTemplateContent(withFreshIds(standard.content));
  if (!parsed.ok) throw new Error('standard template invalid');
  // The test template always has an introduction to edit.
  parsed.value.sections = parsed.value.sections.map((x) =>
    x.kind === 'INTRO'
      ? {
          ...x,
          enabled: true,
          blocks: [{ type: 'paragraph', text: 'Dear {client}' }],
        }
      : x,
  );
  return {
    ...buildQuotationContent(
      {
        id: TEMPLATE,
        name: standard.name,
        numberPrefix: null,
        primaryColor: standard.primaryColor,
        accentColor: standard.accentColor,
        pricingStyle: standard.pricingStyle,
        content: parsed.value,
      },
      new Map(),
      null,
    ),
    frozen,
  };
}
const NEXT_MONTH = addLocalDays(TODAY, 20);

// --- users ---------------------------------------------------------------

function entry(flags: Partial<PermissionEntry> = {}): PermissionEntry {
  return {
    view: false,
    create: false,
    edit: false,
    delete: false,
    import: false,
    export: false,
    assign: false,
    send: false,
    configure: false,
    scope: 'OWN',
    ...flags,
  };
}

function user(
  id: string,
  grants: Partial<Record<PermissionModule, Partial<PermissionEntry>>>,
  extra: Partial<AuthUser> = {},
): AuthUser {
  const permissions = Object.fromEntries(
    Object.values(PermissionModule).map((module) => [
      module,
      entry(grants[module]),
    ]),
  ) as AuthUser['permissions'];
  return {
    id,
    companyId: COMPANY,
    email: `${id}@example.test`,
    name: id,
    teamId: null,
    reportingManagerId: null,
    sessionId: 's',
    company: { id: COMPANY, name: 'Vista', timezone: ZONE },
    companyRole: { id: 'r', code: 'X', name: 'X', systemRole: null },
    isSuperAdmin: false,
    permissions,
    managedTeamIds: [],
    teamScopeUserIds: [id],
    ...extra,
  };
}

const SALES = user(SALES_ID, {
  QUOTATIONS: {
    view: true,
    create: true,
    edit: true,
    send: true,
    scope: 'OWN',
  },
  DEALS: { view: true, edit: true, scope: 'OWN' },
  CATALOG: { view: true, scope: 'COMPANY' },
  ACTIVITIES: { create: true, scope: 'OWN' },
});
const MANAGER = user(
  BOSS_ID,
  {
    QUOTATIONS: {
      view: true,
      create: true,
      edit: true,
      send: true,
      scope: 'TEAM',
    },
    DEALS: { view: true, edit: true, scope: 'TEAM' },
    CATALOG: { view: true, scope: 'COMPANY' },
  },
  { teamScopeUserIds: [BOSS_ID, SALES_ID] },
);
const ADMIN = user(
  ADMIN_ID,
  {
    QUOTATIONS: {
      view: true,
      create: true,
      edit: true,
      delete: true,
      send: true,
      scope: 'COMPANY',
    },
    DEALS: { view: true, edit: true, scope: 'COMPANY' },
    CATALOG: { view: true, scope: 'COMPANY' },
  },
  { companyRole: { id: 'r', code: 'ADMIN', name: 'Admin', systemRole: null } },
);
const SUPER = user(
  'user-super',
  {},
  {
    isSuperAdmin: true,
    companyRole: {
      id: 'r',
      code: 'SUPER_ADMIN',
      name: 'Super Admin',
      systemRole: SystemRole.SUPER_ADMIN,
    },
  },
);
const NO_CATALOG = user(SALES_ID, {
  QUOTATIONS: {
    view: true,
    create: true,
    edit: true,
    send: true,
    scope: 'OWN',
  },
  DEALS: { view: true, edit: true, scope: 'OWN' },
});
/** Own scope with delete: still only reaches its own deals. */
const OWN_WITH_DELETE = user(SALES_ID, {
  QUOTATIONS: { view: true, delete: true, edit: true, scope: 'OWN' },
});

// --- the stateful fake database ---------------------------------------------

type Item = {
  id: string;
  serviceId: string | null;
  packageId: string | null;
  name: string;
  description: string | null;
  includes: unknown;
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  vatMode: 'ADDED' | 'INCLUDED';
  discount: Prisma.Decimal;
  vatRate: Prisma.Decimal;
  netAmount: Prisma.Decimal;
  vatAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
};

type Q = {
  id: string;
  companyId: string;
  dealId: string;
  number: string;
  version: number;
  status: string;
  currency: string;
  billingInterval: string;
  validUntil: Date;
  vatRate: Prisma.Decimal;
  subtotal: Prisma.Decimal;
  discountTotal: Prisma.Decimal;
  vatAmount: Prisma.Decimal;
  total: Prisma.Decimal;
  attentionName: string | null;
  terms: string | null;
  templateId: string | null;
  content: unknown;
  htmlStorageKey: string | null;
  images: { slot: string; brandImageId: string }[];
  template: { archivedAt: Date | null } | null;
  revisedFromId: string | null;
  sendStartedAt: Date | null;
  sentAt: Date | null;
  sentById: string | null;
  sentByEmail: boolean | null;
  pdfStorageKey: string | null;
  decidedAt: Date | null;
  decidedVia: 'STAFF' | 'ONLINE' | null;
  decisionNote: string | null;
  expiredAt: Date | null;
  supersededAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  items: Item[];
};

type DealState = {
  id: string;
  title: string;
  ownerId: string;
  archivedAt: Date | null;
  stageType: 'OPEN' | 'WON' | 'LOST';
};

let itemSeq = 0;
function item(extra: Partial<Item> = {}): Item {
  itemSeq += 1;
  return {
    id: `item-${itemSeq}`,
    serviceId: null,
    packageId: null,
    name: 'Bookkeeping',
    description: null,
    includes: null,
    quantity: D('1'),
    unitPrice: D('500'),
    vatMode: 'ADDED',
    discount: D('0'),
    vatRate: D('5'),
    netAmount: D('500'),
    vatAmount: D('25'),
    totalAmount: D('525'),
    ...extra,
  };
}

function quote(extra: Partial<Q> = {}): Q {
  return {
    id: 'q1',
    companyId: COMPANY,
    dealId: DEAL,
    number: 'QT-2026-0001',
    version: 1,
    status: 'DRAFT',
    currency: 'AED',
    billingInterval: 'MONTHLY',
    validUntil: new Date(`${NEXT_MONTH}T00:00:00.000Z`),
    vatRate: D('5'),
    subtotal: D('500'),
    discountTotal: D('0'),
    vatAmount: D('25'),
    total: D('525'),
    attentionName: 'Sara',
    terms: null,
    templateId: TEMPLATE,
    content: draftContent(),
    htmlStorageKey: null,
    images: [],
    template: { archivedAt: null },
    revisedFromId: null,
    sendStartedAt: null,
    sentAt: null,
    sentById: null,
    sentByEmail: null,
    pdfStorageKey: null,
    decidedAt: null,
    decidedVia: null,
    decisionNote: null,
    expiredAt: null,
    supersededAt: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-10T10:00:00.000Z'),
    items: [item({ id: 'line-1' })],
    ...extra,
  };
}

function sent(extra: Partial<Q> = {}): Q {
  return quote({
    status: 'SENT',
    sentAt: new Date('2026-12-11T10:00:00Z'),
    sentById: SALES_ID,
    sentByEmail: true,
    pdfStorageKey: 'documents/c/quotation/q1/a.pdf',
    htmlStorageKey: 'documents/c/quotation/q1/a.html',
    ...extra,
  });
}

function accepted(extra: Partial<Q> = {}): Q {
  return sent({
    status: 'ACCEPTED',
    decidedAt: new Date(),
    decidedVia: 'STAFF',
    ...extra,
  });
}

type Setup = {
  quotes?: Q[];
  deal?: Partial<DealState>;
  user?: AuthUser;
  vatRate?: string;
  mailConfigured?: boolean;
  mailFails?: boolean;
  activeCurrencies?: string[];
  storageSaveFails?: boolean;
  settleWithin?: boolean;
  logoId?: string;
};

const MONEY_KEYS = [
  'vatRate',
  'subtotal',
  'discountTotal',
  'vatAmount',
  'total',
];

function build(setup: Setup = {}) {
  const deal: DealState = {
    id: DEAL,
    title: 'Audit 2026',
    ownerId: SALES_ID,
    archivedAt: null,
    stageType: 'OPEN',
    ...setup.deal,
  };
  const quotes = new Map<string, Q>();
  for (const q of setup.quotes ?? [quote()]) quotes.set(q.id, q);
  let seq = 0;
  const calls = {
    audit: [] as unknown[][],
    transactions: 0,
    order: [] as string[],
  };

  const series = (dealId: string): Q[] =>
    [...quotes.values()].filter((q) => q.dealId === dealId);

  const scopeOk = (where: Record<string, any>, q: Q): boolean => {
    if (where.companyId !== undefined && where.companyId !== q.companyId) {
      return false;
    }
    const filter = where.deal as Record<string, any> | undefined;
    if (filter?.ownerId !== undefined) {
      const owner = filter.ownerId;
      if (typeof owner === 'string' && owner !== deal.ownerId) return false;
      if (typeof owner === 'object' && !owner.in.includes(deal.ownerId)) {
        return false;
      }
    }
    return true;
  };

  const full = (q: Q) => ({
    ...q,
    revisedTo: series(q.dealId).find((r) => r.revisedFromId === q.id)
      ? { id: 'next' }
      : null,
    deal: {
      id: deal.id,
      title: deal.title,
      ownerId: deal.ownerId,
      archivedAt: deal.archivedAt,
      primaryContactId: 'contact-1',
      owner: { name: 'Owner' },
      account: {
        id: 'account-1',
        name: 'Client LLC',
        city: 'Dubai',
        country: 'AE',
      },
      stage: { type: deal.stageType },
      quotations: series(q.dealId).map((r) => ({
        version: r.version,
        status: r.status,
      })),
    },
    createdBy: { id: SALES_ID, name: 'Sales' },
    sentBy: q.sentById ? { id: q.sentById, name: 'Sender' } : null,
    decidedBy: null,
    decidedVia: q.decidedVia ?? null,
    links: [],
    signature: null,
    signedFile: null,
    items: q.items,
  });

  const findIn = (where: Record<string, any>): Q | undefined =>
    [...quotes.values()].find(
      (q) =>
        (where.id === undefined || q.id === where.id) &&
        (where.number === undefined || q.number === where.number) &&
        (where.pdfStorageKey === undefined ||
          q.pdfStorageKey === where.pdfStorageKey) &&
        (where.OR === undefined ||
          where.OR.some(
            (alt: Record<string, any>) =>
              (alt.pdfStorageKey !== undefined &&
                q.pdfStorageKey === alt.pdfStorageKey) ||
              (alt.htmlStorageKey !== undefined &&
                q.htmlStorageKey === alt.htmlStorageKey),
          )) &&
        scopeOk(where, q),
    );

  const tx: Record<string, any> = {
    $queryRaw: jest.fn(() => Promise.resolve([{ value: 1 }])),
    quotation: {
      findFirst: jest.fn((args: any) => {
        const found = findIn(args.where);
        if (found === undefined) return Promise.resolve(null);
        const keys = Object.keys(args.select ?? {});
        if (keys.length === 1 && keys[0] === 'dealId') {
          return Promise.resolve({ dealId: found.dealId });
        }
        if (keys.length === 1 && keys[0] === 'id') {
          return Promise.resolve({ id: found.id });
        }
        return Promise.resolve(full(found));
      }),
      count: jest.fn((args: any) =>
        Promise.resolve(series(args.where.dealId).length),
      ),
      create: jest.fn((args: any) => {
        seq += 1;
        const d = args.data;
        const created = quote({
          id: `new-${seq}`,
          companyId: d.companyId,
          dealId: d.dealId,
          number: d.number,
          version: d.version,
          status: 'DRAFT',
          currency: d.currency,
          billingInterval: d.billingInterval,
          validUntil: d.validUntil,
          attentionName: d.attentionName,
          terms: d.terms ?? null,
          templateId: d.templateId ?? null,
          content: d.content ?? null,
          vatRate: D(d.vatRate),
          subtotal: D(d.subtotal),
          discountTotal: D(d.discountTotal),
          vatAmount: D(d.vatAmount),
          total: D(d.total),
          revisedFromId: d.revisedFromId ?? null,
          items: [],
        });
        quotes.set(created.id, created);
        return Promise.resolve({ id: created.id });
      }),
      findUnique: jest.fn((args: any) => {
        const q = quotes.get(args.where.id);
        return Promise.resolve(q === undefined ? null : { content: q.content });
      }),
      update: jest.fn((args: any) => {
        const q = quotes.get(args.where.id);
        if (!q) throw new Error('no row');
        for (const [key, value] of Object.entries(args.data)) {
          (q as any)[key] = MONEY_KEYS.includes(key)
            ? D(value as string)
            : value;
        }
        q.updatedAt = new Date(q.updatedAt.getTime() + 1000);
        return Promise.resolve({ id: q.id });
      }),
      updateMany: jest.fn((args: any) => {
        const q = quotes.get(args.where.id);
        if (!q || (args.where.status && q.status !== args.where.status)) {
          return Promise.resolve({ count: 0 });
        }
        if (
          args.where.sendStartedAt !== undefined &&
          q.sendStartedAt?.getTime() !== args.where.sendStartedAt?.getTime()
        ) {
          return Promise.resolve({ count: 0 });
        }
        Object.assign(q, args.data);
        q.updatedAt = new Date(q.updatedAt.getTime() + 1000);
        return Promise.resolve({ count: 1 });
      }),
      delete: jest.fn((args: any) => {
        quotes.delete(args.where.id);
        return Promise.resolve({ id: args.where.id });
      }),
      findMany: jest.fn((args: any) =>
        Promise.resolve(
          [...quotes.values()]
            .filter(
              (q) =>
                q.dealId === args.where.dealId &&
                q.status === args.where.status &&
                q.id !== args.where.id?.not,
            )
            .map((q) => ({ id: q.id })),
        ),
      ),
    },
    quotationImage: {
      createMany: jest.fn((args: any) => {
        const q = quotes.get(args.data[0].quotationId);
        for (const row of args.data) {
          q?.images.push({ slot: row.slot, brandImageId: row.brandImageId });
        }
        return Promise.resolve({ count: args.data.length });
      }),
      findFirst: jest.fn((args: any) => {
        const q = quotes.get(args.where.quotationId);
        const found = q?.images.find((i) => i.slot === args.where.slot);
        return Promise.resolve(
          found ? { brandImageId: found.brandImageId } : null,
        );
      }),
      deleteMany: jest.fn((args: any) => {
        const q = quotes.get(args.where.quotationId);
        if (q) {
          const keep = (slot: string): boolean =>
            args.where.slot === 'LOGO'
              ? slot !== 'LOGO'
              : args.where.slot?.not === 'LOGO'
                ? slot === 'LOGO'
                : false;
          q.images = q.images.filter((image) => keep(image.slot));
        }
        return Promise.resolve({ count: 1 });
      }),
    },
    brandImage: {
      findFirst: jest.fn((args: any) => Promise.resolve({ id: args.where.id })),
    },
    quotationItem: {
      update: jest.fn((args: any) => {
        for (const q of quotes.values()) {
          const row = q.items.find((i: any) => i.id === args.where.id);
          if (row)
            Object.assign(row, {
              vatRate: D(args.data.vatRate),
              netAmount: D(args.data.netAmount),
              vatAmount: D(args.data.vatAmount),
              totalAmount: D(args.data.totalAmount),
            });
        }
        return Promise.resolve({ id: args.where.id });
      }),
      deleteMany: jest.fn((args: any) => {
        const q = quotes.get(args.where.quotationId);
        if (q) q.items = [];
        return Promise.resolve({ count: 1 });
      }),
      createMany: jest.fn((args: any) => {
        const q = quotes.get(args.data[0].quotationId);
        for (const row of args.data) {
          q?.items.push(
            item({
              serviceId: row.serviceId,
              packageId: row.packageId,
              name: row.name,
              description: row.description,
              includes: row.includes ?? null,
              quantity: D(row.quantity),
              unitPrice: D(row.unitPrice),
              vatMode: row.vatMode,
              discount: D(row.discount),
              vatRate: D(row.vatRate),
              netAmount: D(row.netAmount),
              vatAmount: D(row.vatAmount),
              totalAmount: D(row.totalAmount),
            }),
          );
        }
        return Promise.resolve({ count: args.data.length });
      }),
    },
  };

  const prismaQuotation = {
    findFirst: jest.fn((args: any) => {
      const found = findIn(args.where);
      return Promise.resolve(found === undefined ? null : full(found));
    }),
    findMany: jest.fn((args: any) =>
      Promise.resolve(
        [...quotes.values()]
          .filter(
            (q) =>
              (args?.where?.dealId === undefined ||
                q.dealId === args.where.dealId) &&
              scopeOk(args?.where ?? {}, q),
          )
          .sort((x, y) => y.version - x.version)
          .map(full),
      ),
    ),
    count: jest.fn(() => Promise.resolve(0)),
    updateMany: tx.quotation.updateMany,
  };
  const prisma = {
    quotation: prismaQuotation,
    numberSequence: { findUnique: jest.fn(() => Promise.resolve(null)) },
    $transaction: jest.fn((fn: (t: unknown) => Promise<unknown>) => {
      calls.transactions += 1;
      return fn(tx);
    }),
  };

  const dealFacts = () => ({
    id: deal.id,
    title: deal.title,
    ownerId: deal.ownerId,
    ownerName: 'Owner',
    accountId: 'account-1',
    accountName: 'Client LLC',
    stageType: deal.stageType,
    archived: deal.archivedAt !== null,
    currency: 'AED',
    billingInterval: 'MONTHLY',
    amount: '2000.00',
    vatMode: 'ADDED',
    serviceId: null,
    packageId: null,
    primaryContactId: 'contact-1',
  });
  const deals = {
    lockForQuotation: jest.fn(() => Promise.resolve(dealFacts())),
    lockForQuotationWrite: jest.fn(() => Promise.resolve(dealFacts())),
    quotationDealRead: jest.fn(() => Promise.resolve(dealFacts())),
    moveToAwaitingPayment: jest.fn(() => {
      calls.order.push('moveToAwaitingPayment');
      return Promise.resolve();
    }),
  };
  const contacts = {
    visibleName: jest.fn(() => Promise.resolve('Sara Khan')),
    emailOptions: jest.fn(() =>
      Promise.resolve([
        {
          id: 'contact-1',
          name: 'Sara Khan',
          email: 'sara@client.test',
          isPrimary: true,
          isBillingContact: false,
        },
      ]),
    ),
  };
  const catalog = {
    refs: jest.fn(() =>
      Promise.resolve({ services: new Map(), packages: new Map() }),
    ),
    lockPickable: jest.fn(() => Promise.resolve()),
    snapshot: jest.fn(() =>
      Promise.resolve({
        services: new Map([
          [
            'svc-1',
            { name: 'VAT filing', description: 'Quarterly', includes: null },
          ],
        ]),
        packages: new Map(),
      }),
    ),
  };
  const settings = {
    vatRate: jest.fn(() => Promise.resolve(setup.vatRate ?? '5.00')),
    quotationSettings: jest.fn(() =>
      Promise.resolve({ ...DEFAULT_QUOTATION_SETTINGS }),
    ),
    currencies: jest.fn(() =>
      Promise.resolve({
        default: 'AED',
        active: setup.activeCurrencies ?? ['AED', 'USD'],
      }),
    ),
    companyProfile: jest.fn(() =>
      Promise.resolve({
        legalName: 'Vista LLC',
        addressLines: [],
        trn: null,
        phone: null,
        additionalPhones: [],
        email: null,
        website: null,
      }),
    ),
    currentLogoImageId: jest.fn((): Promise<string | null> =>
      Promise.resolve(setup.logoId ?? null),
    ),
  };
  const audit = {
    record: jest.fn((...args: unknown[]) => {
      calls.audit.push(args);
      return Promise.resolve();
    }),
  };
  const activities = { addWithin: jest.fn(() => Promise.resolve()) };
  const pdf = {
    renderSalesDocument: jest.fn((_view?: any, _assets?: any) =>
      Promise.resolve({
        pdf: Buffer.from('%PDF-1.7 x'),
        html: '<!doctype html><p>x</p>',
      }),
    ),
  };
  const templates = {
    snapshotFor: jest.fn((_tx: any, _user: any, templateId: string | null) =>
      Promise.resolve({
        templateId: templateId ?? TEMPLATE,
        numberPrefix: null as string | null,
        content: draftContent(),
        images: {
          cover: null as string | null,
          watermark: null as string | null,
          clientLogos: null as string | null,
          footerStrip: null as string | null,
          qrCode: null as string | null,
        },
      }),
    ),
    refreshPackages: jest.fn(
      (_tx: any, _company: string, content: QuotationContent) =>
        Promise.resolve(content),
    ),
  };
  const branding = {
    assetsFor: jest.fn(() => Promise.resolve(new Map<string, string>())),
    lockLogoWithin: jest.fn((_tx: unknown, _company: string, id: string) =>
      Promise.resolve(id),
    ),
    deleteIfUnusedWithin: jest.fn(() => Promise.resolve(null)),
    removeContent: jest.fn(() => Promise.resolve()),
  };
  const mail = {
    isConfigured: jest.fn(() => setup.mailConfigured ?? true),
    send: jest.fn(() => {
      calls.order.push('mail');
      return setup.mailFails
        ? Promise.reject(new Error('smtp refused'))
        : Promise.resolve();
    }),
  };
  const cleanup = {
    expect: jest.fn(() => {
      calls.order.push('expect');
      return Promise.resolve();
    }),
    settleWithin: jest.fn(() => Promise.resolve(setup.settleWithin ?? true)),
    claim: jest.fn(() => Promise.resolve(true)),
    remove: jest.fn(() => Promise.resolve('REMOVED')),
  };
  const storage = {
    save: jest.fn(() => {
      calls.order.push('save');
      return setup.storageSaveFails
        ? Promise.reject(new Error('disk full'))
        : Promise.resolve();
    }),
    open: jest.fn(() => Promise.reject(new Error('not stored'))),
  };
  const links = {
    ensureWithin: jest.fn(() => Promise.resolve('link-1')),
    allowsPaymentWithin: jest.fn(() => Promise.resolve(true)),
    defaultAllowPayment: jest.fn(() => Promise.resolve(true)),
    urlOf: jest.fn((id: string) => `https://app.test/q#token=${id}`),
    replace: jest.fn(() => Promise.resolve()),
    turnOff: jest.fn(() => Promise.resolve()),
  };
  const notifications = { create: jest.fn(() => Promise.resolve(true)) };
  // Online payment is off here; its own specs live in online-payments/.
  const payments = {
    mode: 'OFF',
    rowsFor: jest.fn(() => Promise.resolve(new Map())),
    canPay: jest.fn(() => false),
    closeOpen: jest.fn(() => Promise.resolve()),
  };
  const service = new QuotationsService(
    prisma as any,
    audit as any,
    deals as any,
    contacts as any,
    catalog as any,
    { register: jest.fn() } as any,
    settings as any,
    activities as any,
    pdf as any,
    templates as any,
    branding as any,
    mail as any,
    cleanup as any,
    { register: jest.fn() } as any,
    links as any,
    {} as any,
    notifications as any,
    storage as any,
    payments as any,
    new SalesLinesService(catalog as any),
  );
  return {
    service,
    quotes,
    deal,
    tx,
    prisma,
    deals,
    contacts,
    catalog,
    settings,
    audit,
    activities,
    pdf,
    templates,
    branding,
    mail,
    cleanup,
    storage,
    links,
    notifications,
    payments,
    calls,
    who: setup.user ?? SALES,
  };
}

type H = ReturnType<typeof build>;

const contentOf = (h: H, id = 'q1'): QuotationContent =>
  h.quotes.get(id)?.content as QuotationContent;

const ifMatch = (q: Q): string => q.updatedAt.toISOString();
const stamp = (h: H, id = 'q1'): string => ifMatch(h.quotes.get(id) as Q);

async function refusal(promise: Promise<unknown>): Promise<HttpException> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpException) return error;
    throw error;
  }
  throw new Error('expected a refusal');
}

const itemsOf = (h: H, id = 'q1'): Item[] => h.quotes.get(id)?.items ?? [];

const line = (extra: Record<string, unknown> = {}) => ({
  quantity: '1',
  unitPrice: '500',
  vatMode: 'ADDED' as const,
  name: 'Setup',
  ...extra,
});

function storedStream(text: string) {
  return {
    stream: (async function* () {
      await Promise.resolve();
      yield Buffer.from(text);
    })(),
    size: text.length,
  };
}

// --- update: If-Match, totals ----------------------------------------------------

describe('QuotationsService.update: If-Match', () => {
  it('answers 428 when If-Match is missing and opens no transaction', async () => {
    const h = build();
    const error = await refusal(
      h.service.update(h.who, 'q1', { serviceTitle: 'x' } as any, undefined),
    );
    expect(error.getStatus()).toBe(428);
    expect(error.message).toBe('Reload and try again');
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('answers 412 when the quoted updatedAt is stale and writes nothing', async () => {
    const h = build();
    const error = await refusal(
      h.service.update(
        h.who,
        'q1',
        { serviceTitle: 'x' } as any,
        '2026-12-09T10:00:00.000Z',
      ),
    );
    expect(error.getStatus()).toBe(412);
    expect(error.message).toBe(
      'This quotation was just changed. Reload and try again',
    );
    expect(h.tx.quotation.update).not.toHaveBeenCalled();
    expect(h.tx.quotationItem.deleteMany).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
  });

  it.each([
    ['bare', (q: Q) => q.updatedAt.toISOString()],
    ['quoted', (q: Q) => `"${q.updatedAt.toISOString()}"`],
    ['weak', (q: Q) => `W/"${q.updatedAt.toISOString()}"`],
  ])('accepts a %s ETag form', async (_name, make) => {
    const h = build();
    await h.service.update(
      h.who,
      'q1',
      { serviceTitle: 'New' } as any,
      make(h.quotes.get('q1') as Q),
    );
    expect(contentOf(h).fields.serviceTitle).toBe('New');
  });

  it('answers 400 "Change at least one field" for an empty change', async () => {
    const h = build();
    const error = await refusal(
      h.service.update(h.who, 'q1', {} as any, stamp(h)),
    );
    expect(error.getStatus()).toBe(400);
    expect(error.message).toBe('Change at least one field');
  });

  it('a second save with the same (now stale) If-Match is refused', async () => {
    const h = build();
    const first = stamp(h);
    await h.service.update(h.who, 'q1', { serviceTitle: 'A' } as any, first);
    const error = await refusal(
      h.service.update(h.who, 'q1', { serviceTitle: 'B' } as any, first),
    );
    expect(error.getStatus()).toBe(412);
    expect(contentOf(h).fields.serviceTitle).toBe('A');
  });
});

describe('QuotationsService: totals are worked out by the server only', () => {
  it('stores line and quotation figures worked out at the company VAT rate', async () => {
    const h = build();
    await h.service.update(
      h.who,
      'q1',
      {
        items: [
          line({ quantity: '2', unitPrice: '500' }),
          line({ name: 'Included', unitPrice: '500', vatMode: 'INCLUDED' }),
        ],
      } as any,
      stamp(h),
    );
    const lines = itemsOf(h);
    expect(
      lines.map((l) =>
        [l.netAmount, l.vatAmount, l.totalAmount].map((v) => v.toFixed(2)),
      ),
    ).toEqual([
      ['1000.00', '50.00', '1050.00'],
      ['476.19', '23.81', '500.00'],
    ]);
    const q = h.quotes.get('q1') as Q;
    expect(q.subtotal.toFixed(2)).toBe('1476.19');
    expect(q.vatAmount.toFixed(2)).toBe('73.81');
    expect(q.total.toFixed(2)).toBe('1550.00');
    expect(q.vatRate.toFixed(2)).toBe('5.00');
    expect(q.subtotal.plus(q.vatAmount).equals(q.total)).toBe(true);
  });

  it('uses the rate from the settings, not from the request', async () => {
    const h = build({ vatRate: '10.00' });
    await h.service.update(
      h.who,
      'q1',
      { items: [line()], vatRate: '0', total: '1' } as any,
      stamp(h),
    );
    const q = h.quotes.get('q1') as Q;
    expect(q.vatRate.toFixed(2)).toBe('10.00');
    expect(q.vatAmount.toFixed(2)).toBe('50.00');
    expect(q.total.toFixed(2)).toBe('550.00');
    expect(itemsOf(h)[0]?.vatRate.toFixed(2)).toBe('10.00');
  });

  it('ignores any total, net or VAT a client sneaks into the body', async () => {
    const h = build();
    await h.service.update(
      h.who,
      'q1',
      {
        items: [
          line({
            total: '1',
            netAmount: '1',
            vatAmount: '1',
            totalAmount: '1',
          }),
        ],
        subtotal: '1',
        total: '1',
      } as any,
      stamp(h),
    );
    expect((h.quotes.get('q1') as Q).total.toFixed(2)).toBe('525.00');
    expect(itemsOf(h)[0]?.totalAmount.toFixed(2)).toBe('525.00');
  });

  it('rounds quantity x price half-up before the discount', async () => {
    const h = build();
    await h.service.update(
      h.who,
      'q1',
      {
        items: [
          line({ quantity: '2.5', unitPrice: '199.99', discount: '0.50' }),
        ],
      } as any,
      stamp(h),
    );
    // 2.5 x 199.99 = 499.975 -> 499.98, minus 0.50 = 499.48
    expect(itemsOf(h)[0]?.netAmount.toFixed(2)).toBe('499.48');
  });

  it('refuses a discount larger than the line with a 400 on items and writes nothing', async () => {
    const h = build();
    const error = await refusal(
      h.service.update(
        h.who,
        'q1',
        { items: [line({ discount: '500.01' })] } as any,
        stamp(h),
      ),
    );
    expect(error.getStatus()).toBe(400);
    expect(error.message).toBe('The discount is larger than the line');
    expect((error.getResponse() as any).fieldErrors).toHaveProperty('items');
    expect(h.tx.quotationItem.createMany).not.toHaveBeenCalled();
  });

  it('previews with the same maths and writes nothing', async () => {
    const h = build();
    const preview = await h.service.previewTotals(h.who, {
      currency: 'AED',
      lines: [
        { quantity: '2', unitPrice: '500', vatMode: 'ADDED' },
        { quantity: '1', unitPrice: '500', vatMode: 'INCLUDED', discount: '0' },
      ],
    } as any);
    expect(preview).toMatchObject({
      vatRate: '5.00',
      subtotal: '1476.19',
      vatAmount: '73.81',
      total: '1550.00',
    });
    expect(preview.lines[1]).toEqual({
      net: '476.19',
      vat: '23.81',
      total: '500.00',
      gross: '500.00',
    });
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
    expect(h.tx.quotation.update).not.toHaveBeenCalled();
  });

  it('refuses decimals in a zero-decimal currency with a 400 on items', async () => {
    const h = build({ quotes: [quote({ currency: 'JPY' })] });
    const error = await refusal(
      h.service.update(
        h.who,
        'q1',
        { items: [line({ unitPrice: '100.50' })] } as any,
        stamp(h),
      ),
    );
    expect(error.getStatus()).toBe(400);
    expect((error.getResponse() as any).fieldErrors).toHaveProperty('items');
  });

  it('a zero quantity must not reach the database (plan 4.2: quantity above 0)', async () => {
    const h = build();
    const error = await refusal(
      h.service.update(
        h.who,
        'q1',
        { items: [line({ quantity: '0' })] } as any,
        stamp(h),
      ),
    );
    expect(error.getStatus()).toBe(400);
  });
});

describe('QuotationsService.update: line and field rules', () => {
  const saved = (h: H, dto: Record<string, unknown>, who = h.who) =>
    h.service.update(who, 'q1', dto as any, stamp(h));

  it('refuses a name on a linked line (the name comes from the catalog)', async () => {
    const h = build({
      quotes: [
        quote({
          items: [
            item({ id: 'line-1', serviceId: 'svc-1', name: 'VAT filing' }),
          ],
        }),
      ],
    });
    const error = await refusal(
      saved(h, { items: [line({ id: 'line-1', name: 'Renamed' })] }),
    );
    expect(error.getStatus()).toBe(400);
    expect(error.message).toBe('The name comes from the catalog');
  });

  it('keeps a linked line with its catalog copy when only the price changes', async () => {
    const h = build({
      quotes: [
        quote({
          items: [
            item({
              id: 'line-1',
              serviceId: 'svc-1',
              name: 'VAT filing',
              description: 'Quarterly',
            }),
          ],
        }),
      ],
    });
    await saved(h, {
      items: [
        { id: 'line-1', quantity: '1', unitPrice: '300', vatMode: 'ADDED' },
      ],
    });
    expect(itemsOf(h)[0]).toMatchObject({
      serviceId: 'svc-1',
      name: 'VAT filing',
      description: 'Quarterly',
    });
    expect(itemsOf(h)[0]?.unitPrice.toFixed(2)).toBe('300.00');
  });

  it('refuses a line id that is not a line of this draft', async () => {
    const h = build();
    const error = await refusal(
      saved(h, { items: [line({ id: 'someone-elses' })] }),
    );
    expect(error.getStatus()).toBe(400);
    expect(error.message).toBe(
      'This line no longer exists. Reload and try again',
    );
  });

  it('refuses two catalog ids on one line', async () => {
    const h = build();
    const error = await refusal(
      saved(h, {
        items: [line({ name: undefined, serviceId: 's', packageId: 'p' })],
      }),
    );
    expect(error.message).toBe('Choose a service or a package, not both');
  });

  it('refuses a custom line with no name', async () => {
    const h = build();
    const error = await refusal(
      saved(h, { items: [line({ name: undefined })] }),
    );
    expect(error.getStatus()).toBe(400);
  });

  it('adds a catalog line with the catalog copy when the editor may see the catalog', async () => {
    const h = build();
    await saved(h, {
      items: [line({ name: undefined, serviceId: 'svc-1' })],
    });
    expect(h.catalog.lockPickable).toHaveBeenCalled();
    expect(itemsOf(h)[0]).toMatchObject({
      serviceId: 'svc-1',
      name: 'VAT filing',
      description: 'Quarterly',
    });
  });

  it('answers 403 for a catalog line without CATALOG view, but allows custom lines', async () => {
    const h = build({ user: NO_CATALOG });
    const error = await refusal(
      saved(
        h,
        { items: [line({ name: undefined, serviceId: 'svc-1' })] },
        NO_CATALOG,
      ),
    );
    expect(error.getStatus()).toBe(403);
    expect(error.message).toBe("You can't pick from the catalog");
    expect(h.tx.quotationItem.createMany).not.toHaveBeenCalled();
    await saved(h, { items: [line()] }, NO_CATALOG);
    expect(itemsOf(h)[0]?.name).toBe('Setup');
  });

  it('keeps a catalog line already on the draft and adds a custom line without CATALOG view', async () => {
    const h = build({
      user: NO_CATALOG,
      quotes: [
        quote({
          items: [
            item({ id: 'line-1', serviceId: 'svc-1', name: 'VAT filing' }),
          ],
        }),
      ],
    });
    await saved(
      h,
      {
        items: [
          line({ id: 'line-1', name: undefined }),
          line({ name: 'Backlog 2025' }),
        ],
      },
      NO_CATALOG,
    );
    expect(h.catalog.lockPickable).not.toHaveBeenCalled();
    expect(itemsOf(h).map((i) => i.name)).toEqual([
      'VAT filing',
      'Backlog 2025',
    ]);
  });

  it('refuses a currency that is not active', async () => {
    const h = build({ activeCurrencies: ['AED'] });
    const error = await refusal(saved(h, { currency: 'USD' }));
    expect(error.getStatus()).toBe(400);
    expect(error.message).toBe('Choose one of the active currencies');
  });

  it('keeps the stored currency even when it is no longer active', async () => {
    const h = build({ activeCurrencies: ['USD'] });
    await saved(h, { currency: 'AED', serviceTitle: 'x' });
    expect(h.quotes.get('q1')?.currency).toBe('AED');
  });

  it('refuses a valid-until date before company today, accepts today', async () => {
    const h = build();
    const error = await refusal(
      saved(h, { validUntil: addLocalDays(TODAY, -1) }),
    );
    expect(error.message).toBe('Choose today or a later date');
    await saved(h, { validUntil: TODAY });
  });

  it.each(['SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'SUPERSEDED'])(
    'refuses to edit a %s quotation',
    async (status) => {
      const h = build({ quotes: [sent({ status })] });
      const error = await refusal(saved(h, { serviceTitle: 'x' }));
      expect(error.getStatus()).toBe(409);
      expect(error.message).toBe(
        "Sent quotations can't be changed. Revise it instead",
      );
    },
  );

  it('refuses to edit while a send lease is active, but not after it expired', async () => {
    const h = build({ quotes: [quote({ sendStartedAt: new Date() })] });
    const error = await refusal(saved(h, { serviceTitle: 'x' }));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe(
      'This quotation is being sent. Try again in a minute',
    );
    const old = build({
      quotes: [quote({ sendStartedAt: new Date(Date.now() - 6 * 60_000) })],
    });
    await saved(old, { serviceTitle: 'x' });
  });

  it('refuses a write on an archived deal and says to unarchive it', async () => {
    const h = build({ deal: { archivedAt: new Date() } });
    const error = await refusal(saved(h, { serviceTitle: 'x' }));
    expect(error.message).toBe('Unarchive the deal first');
  });

  it('audits only what changed', async () => {
    const h = build();
    const h0 = build();
    await saved(h, { serviceTitle: 'New title' });
    expect(h.audit.record).toHaveBeenCalledTimes(1);
    const [, , entries] = h.audit.record.mock.calls[0] as any;
    expect(entries).toEqual([
      {
        action: 'quotation.updated',
        entityId: 'q1',
        before: { serviceTitle: contentOf(h0).fields.serviceTitle },
        after: { serviceTitle: 'New title' },
      },
    ]);
  });
});

// --- scope on the deal owner ---------------------------------------------------

describe('QuotationsService: scope is the deal owner under QUOTATIONS', () => {
  const edit = (h: H, who: AuthUser) =>
    h.service.update(who, 'q1', { serviceTitle: 'x' } as any, stamp(h));

  it('Sales (Own) works on quotations of their own deals only', async () => {
    await edit(build(), SALES);
    const others = build({ deal: { ownerId: OTHER_ID } });
    const error = await refusal(edit(others, SALES));
    expect(error.getStatus()).toBe(404);
    expect(error.message).toBe('Quotation not found');
    expect(others.tx.quotation.update).not.toHaveBeenCalled();
  });

  it("Manager (Team) reaches a direct report's deal but not a stranger's", async () => {
    await edit(build(), MANAGER);
    const stranger = build({ deal: { ownerId: OTHER_ID } });
    const error = await refusal(edit(stranger, MANAGER));
    expect(error.getStatus()).toBe(404);
  });

  it('Admin (Company) and Super Admin reach every deal of the company', async () => {
    await edit(build({ deal: { ownerId: OTHER_ID } }), ADMIN);
    await edit(build({ deal: { ownerId: OTHER_ID } }), SUPER);
  });

  it('never reaches a quotation of another company, even as Admin', async () => {
    const h = build({ quotes: [quote({ companyId: OTHER_COMPANY })] });
    const error = await refusal(edit(h, ADMIN));
    expect(error.getStatus()).toBe(404);
    expect(error.message).toBe('Quotation not found');
  });

  it('answers 404, not 403, for get, pdf, send options, decide, revise and delete out of scope', async () => {
    const h = build({
      deal: { ownerId: OTHER_ID },
      quotes: [sent()],
    });
    const calls: Promise<unknown>[] = [
      h.service.get(SALES, 'q1'),
      h.service.pdfOf(SALES, 'q1'),
      h.service.sendOptions(SALES, 'q1'),
      h.service.decide(SALES, 'q1', { status: 'REJECTED' } as any),
      h.service.revise(SALES, 'q1'),
      h.service.remove(OWN_WITH_DELETE, 'q1'),
      h.service.markSent(SALES, 'q1', stamp(h)),
    ];
    for (const call of calls) {
      const error = await refusal(call);
      expect(error.getStatus()).toBe(404);
    }
  });

  it('puts the scope filter on the deal owner in list queries', async () => {
    const query = (versions: 'LATEST' | 'ALL') =>
      ({ page: 1, limit: 25, versions, sort: '-createdAt' }) as any;
    const whereOf = (h: H): any =>
      (h.prisma.quotation.findMany.mock.calls[0] as any)[0].where;

    const own = build();
    await own.service.list(SALES, query('ALL'));
    expect(whereOf(own).AND[0]).toEqual({
      companyId: COMPANY,
      deal: { ownerId: SALES_ID },
    });
    const team = build();
    await team.service.list(MANAGER, query('ALL'));
    expect(whereOf(team).AND[0]).toEqual({
      companyId: COMPANY,
      deal: { ownerId: { in: [BOSS_ID, SALES_ID] } },
    });
    const all = build();
    await all.service.list(ADMIN, query('ALL'));
    expect(whereOf(all).AND[0]).toEqual({ companyId: COMPANY, deal: {} });
  });

  it('only shows the latest version per deal by default', async () => {
    const h = build();
    await h.service.list(ADMIN, {
      page: 1,
      limit: 25,
      versions: 'LATEST',
      sort: 'number',
    } as any);
    const where = (h.prisma.quotation.findMany.mock.calls[0] as any)[0].where;
    expect(where.AND).toContainEqual({ revisedTo: null });
  });

  it('listForDeal gives canCreate only with create permission, DEALS scope and no version yet', async () => {
    const none = build({ quotes: [] });
    expect((await none.service.listForDeal(SALES, DEAL)).canCreate).toBe(true);
    const own = build({ quotes: [] });
    own.deals.quotationDealRead.mockResolvedValueOnce({
      ...(await own.deals.quotationDealRead()),
      ownerId: OTHER_ID,
    });
    expect((await own.service.listForDeal(SALES, DEAL)).canCreate).toBe(false);
    const hasOne = build();
    expect((await hasOne.service.listForDeal(SALES, DEAL)).canCreate).toBe(
      false,
    );
  });

  it('listForDeal answers "Deal not found" for a deal the reader cannot see', async () => {
    const h = build({ quotes: [] });
    h.deals.quotationDealRead.mockResolvedValueOnce(null as never);
    const error = await refusal(h.service.listForDeal(SALES, DEAL));
    expect(error.getStatus()).toBe(404);
    expect(error.message).toBe('Deal not found');
  });
});

// --- create --------------------------------------------------------------------

describe('QuotationsService.create', () => {
  it('prefills a draft v1 from the deal with server totals and the next number', async () => {
    const h = build({ quotes: [] });
    h.tx.$queryRaw.mockResolvedValueOnce([{ value: 4 }]);
    const detail = await h.service.create(h.who, DEAL, {});
    const year = TODAY.slice(0, 4);
    expect(detail).toMatchObject({
      number: `QT-${year}-0004`,
      version: 1,
      status: 'DRAFT',
      currency: 'AED',
      billingInterval: 'MONTHLY',
      validUntil: addLocalDays(TODAY, 30),
      attentionName: 'Sara Khan',
      terms: null,
      document: { template: { id: TEMPLATE, archived: false } },
      total: '2100.00',
      subtotal: '2000.00',
      vatAmount: '100.00',
    });
    expect(detail.items).toHaveLength(1);
    expect(detail.items[0]).toMatchObject({
      kind: 'CUSTOM',
      name: 'Audit 2026',
      unitPrice: '2000.00',
      quantity: '1.00',
    });
    expect(h.deals.lockForQuotation).toHaveBeenCalledWith(h.tx, h.who, DEAL);
  });

  it('writes the number, the audit row and the lines in one transaction', async () => {
    const h = build({ quotes: [] });
    await h.service.create(h.who, DEAL, {});
    expect(h.calls.transactions).toBe(1);
    const [tx, actor, entries] = h.audit.record.mock.calls[0] as any;
    expect(tx).toBe(h.tx);
    expect(actor).toBe(h.who);
    expect(entries[0]).toMatchObject({
      action: 'quotation.created',
      after: { version: 1, total: '2100.00', revisedFromId: null },
    });
  });

  it('refuses when the deal already has a version', async () => {
    const h = build();
    const error = await refusal(h.service.create(h.who, DEAL, {}));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe(
      'This deal already has a quotation. Revise it instead',
    );
    expect(h.tx.quotation.create).not.toHaveBeenCalled();
  });

  it.each(['WON', 'LOST'] as const)(
    'refuses on a %s deal',
    async (stageType) => {
      const h = build({ quotes: [], deal: { stageType } });
      const error = await refusal(h.service.create(h.who, DEAL, {}));
      expect(error.message).toBe('This deal is closed');
    },
  );

  it('refuses on an archived deal', async () => {
    const h = build({ quotes: [], deal: { archivedAt: new Date() } });
    const error = await refusal(h.service.create(h.who, DEAL, {}));
    expect(error.message).toBe('Unarchive the deal first');
  });

  it('passes the deals module "Deal not found" through (scope on DEALS) and writes nothing', async () => {
    const h = build({ quotes: [] });
    h.deals.lockForQuotation.mockRejectedValueOnce(
      new HttpException('Deal not found', 404),
    );
    const error = await refusal(h.service.create(h.who, DEAL, {}));
    expect(error.getStatus()).toBe(404);
    expect(error.message).toBe('Deal not found');
    expect(h.tx.quotation.create).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
  });

  it('retries once with the next number when the number is taken, then gives 409', async () => {
    const year = TODAY.slice(0, 4);
    const taken = build({
      quotes: [
        quote({ id: 'old', dealId: 'other-deal', number: `QT-${year}-0001` }),
      ],
    });
    taken.tx.$queryRaw
      .mockResolvedValueOnce([{ value: 1 }])
      .mockResolvedValueOnce([{ value: 2 }]);
    const detail = await taken.service.create(taken.who, DEAL, {});
    expect(detail.number).toBe(`QT-${year}-0002`);

    const both = build({
      quotes: [
        quote({ id: 'a', dealId: 'd1', number: `QT-${year}-0001` }),
        quote({ id: 'b', dealId: 'd2', number: `QT-${year}-0002` }),
      ],
    });
    both.tx.$queryRaw
      .mockResolvedValueOnce([{ value: 1 }])
      .mockResolvedValueOnce([{ value: 2 }]);
    const error = await refusal(both.service.create(both.who, DEAL, {}));
    expect(error.getStatus()).toBe(409);
  });
});

// --- decide ----------------------------------------------------------------------

describe('QuotationsService.decide', () => {
  it('accepts and moves the deal to Awaiting Payment in the same transaction', async () => {
    const h = build({ quotes: [sent()] });
    const detail = await h.service.decide(h.who, 'q1', {
      status: 'ACCEPTED',
      note: 'Signed',
    } as any);
    expect(detail.status).toBe('ACCEPTED');
    expect(h.calls.transactions).toBe(1);
    expect(h.deals.moveToAwaitingPayment).toHaveBeenCalledTimes(1);
    expect(h.deals.moveToAwaitingPayment).toHaveBeenCalledWith(
      h.tx,
      COMPANY,
      SALES_ID,
      DEAL,
    );
    const [, , entries] = h.audit.record.mock.calls[0] as any;
    expect(entries).toEqual([
      {
        action: 'quotation.accepted',
        entityId: 'q1',
        after: { note: 'Signed', via: 'STAFF' },
      },
    ]);
    const q = h.quotes.get('q1') as Q;
    expect(q.decidedAt).toBeInstanceOf(Date);
    expect(q.decidedVia).toBe('STAFF');
    expect(q.decisionNote).toBe('Signed');
  });

  it('writes no accepted audit row when the deal move fails (one transaction, so all of it rolls back)', async () => {
    const h = build({ quotes: [sent()] });
    h.deals.moveToAwaitingPayment.mockRejectedValueOnce(
      new Error('stage missing'),
    );
    const error = await refusal(
      h.service.decide(h.who, 'q1', { status: 'ACCEPTED' } as any),
    );
    expect(error.getStatus()).toBe(500);
    expect(h.audit.record).not.toHaveBeenCalled();
    expect(h.calls.transactions).toBe(1);
  });

  it('rejects without moving the deal, with the note audited', async () => {
    const h = build({ quotes: [sent()] });
    const detail = await h.service.decide(h.who, 'q1', {
      status: 'REJECTED',
      note: 'Too dear',
    } as any);
    expect(detail.status).toBe('REJECTED');
    expect(h.deals.moveToAwaitingPayment).not.toHaveBeenCalled();
    expect((h.audit.record.mock.calls[0] as any)[2]).toEqual([
      {
        action: 'quotation.rejected',
        entityId: 'q1',
        after: { note: 'Too dear' },
      },
    ]);
  });

  it.each(['DRAFT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'SUPERSEDED'])(
    'refuses to decide a %s quotation',
    async (status) => {
      const h = build({ quotes: [quote({ status })] });
      for (const to of ['ACCEPTED', 'REJECTED']) {
        const error = await refusal(
          h.service.decide(h.who, 'q1', { status: to } as any),
        );
        expect(error.getStatus()).toBe(409);
        expect(error.message).toBe(
          'Only a sent quotation can be accepted or rejected',
        );
      }
      expect(h.deals.moveToAwaitingPayment).not.toHaveBeenCalled();
    },
  );

  it('refuses to accept past valid-until, but still lets staff record a rejection', async () => {
    const past = new Date(`${addLocalDays(TODAY, -1)}T00:00:00.000Z`);
    const h = build({ quotes: [sent({ validUntil: past })] });
    const error = await refusal(
      h.service.decide(h.who, 'q1', { status: 'ACCEPTED' } as any),
    );
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe(
      'This quotation has expired. Revise it to send a new version',
    );
    expect(h.deals.moveToAwaitingPayment).not.toHaveBeenCalled();
    const detail = await h.service.decide(h.who, 'q1', {
      status: 'REJECTED',
    } as any);
    expect(detail.status).toBe('REJECTED');
  });

  it('accepts on the valid-until day itself', async () => {
    const h = build({
      quotes: [sent({ validUntil: new Date(`${TODAY}T00:00:00.000Z`) })],
    });
    const detail = await h.service.decide(h.who, 'q1', {
      status: 'ACCEPTED',
    } as any);
    expect(detail.status).toBe('ACCEPTED');
  });

  it('refuses a second accept when another version is accepted', async () => {
    const h = build({
      quotes: [
        accepted({ id: 'q1', version: 1 }),
        sent({
          id: 'q2',
          version: 2,
          pdfStorageKey: 'b',
          revisedFromId: 'q1',
        }),
      ],
    });
    const error = await refusal(
      h.service.decide(h.who, 'q2', { status: 'ACCEPTED' } as any),
    );
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe('Another version of this quotation is accepted');
    expect(h.deals.moveToAwaitingPayment).not.toHaveBeenCalled();
  });

  it('answers 409 for the unique-index race on the accepted index', async () => {
    const h = build({ quotes: [sent()] });
    h.tx.quotation.updateMany.mockRejectedValueOnce(
      Object.assign(new Error('unique'), {
        code: 'P2002',
        meta: { target: ['Quotation_one_accepted_per_deal'] },
      }),
    );
    const error = await refusal(
      h.service.decide(h.who, 'q1', { status: 'ACCEPTED' } as any),
    );
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe('Another version of this quotation is accepted');
  });

  it('answers 409 when the status changed under it (the guarded update matched nothing)', async () => {
    const h = build({ quotes: [sent()] });
    h.tx.quotation.updateMany.mockResolvedValueOnce({ count: 0 });
    const error = await refusal(
      h.service.decide(h.who, 'q1', { status: 'REJECTED' } as any),
    );
    expect(error.getStatus()).toBe(409);
    expect(h.audit.record).not.toHaveBeenCalled();
  });

  it.each(['WON', 'LOST'] as const)(
    'refuses to accept on a %s deal, allows rejecting',
    async (stageType) => {
      const h = build({ quotes: [sent()], deal: { stageType } });
      const error = await refusal(
        h.service.decide(h.who, 'q1', { status: 'ACCEPTED' } as any),
      );
      expect(error.message).toBe('This deal is closed');
      await h.service.decide(h.who, 'q1', { status: 'REJECTED' } as any);
    },
  );

  it('refuses any decision on an archived deal', async () => {
    const h = build({ quotes: [sent()], deal: { archivedAt: new Date() } });
    const error = await refusal(
      h.service.decide(h.who, 'q1', { status: 'REJECTED' } as any),
    );
    expect(error.message).toBe('Unarchive the deal first');
  });
});

// --- templates: create, overrides, change, revise -------------------------------

describe('QuotationsService.create with a template', () => {
  it('takes the default template when none is chosen, and a chosen one when given', async () => {
    const h = build({ quotes: [] });
    await h.service.create(h.who, DEAL, {});
    expect((h.templates.snapshotFor.mock.calls[0] as any)[2]).toBeNull();
    const chosen = build({ quotes: [] });
    await chosen.service.create(chosen.who, DEAL, { templateId: TEMPLATE });
    expect((chosen.templates.snapshotFor.mock.calls[0] as any)[2]).toBe(
      TEMPLATE,
    );
  });

  it('snapshots inside the transaction, for the interval and currency of the deal, and writes templateId and content', async () => {
    const h = build({ quotes: [] });
    await h.service.create(h.who, DEAL, {});
    const [tx, , , facts] = h.templates.snapshotFor.mock.calls[0] as any;
    expect(tx).toBe(h.tx);
    expect(facts).toMatchObject({
      billingInterval: 'MONTHLY',
      currency: 'AED',
      keepFields: null,
    });
    const data = (h.tx.quotation.create.mock.calls[0] as any)[0].data;
    expect(data.templateId).toBe(TEMPLATE);
    expect(data.content.schema).toBe(1);
    expect(data.content.frozen).toBeNull();
    expect(data.terms).toBeUndefined();
  });

  it('writes one QuotationImage per set template image slot', async () => {
    const h = build({ quotes: [] });
    h.templates.snapshotFor.mockResolvedValueOnce({
      templateId: TEMPLATE,
      numberPrefix: null,
      content: draftContent(),
      images: {
        cover: 'img-cover',
        watermark: null,
        clientLogos: 'img-logos',
        footerStrip: null,
        qrCode: null,
      },
    });
    await h.service.create(h.who, DEAL, {});
    const rows = (h.tx.quotationImage.createMany.mock.calls[0] as any)[0].data;
    expect(rows.map((r: any) => [r.slot, r.brandImageId]).sort()).toEqual([
      ['CLIENT_LOGOS', 'img-logos'],
      ['COVER', 'img-cover'],
    ]);
    expect(rows.every((r: any) => r.companyId === COMPANY)).toBe(true);
  });

  it('passes a bad or archived template through as 400 "Choose an active template" and writes nothing', async () => {
    const h = build({ quotes: [] });
    h.templates.snapshotFor.mockRejectedValueOnce(
      new HttpException('Choose an active template', 400),
    );
    const error = await refusal(
      h.service.create(h.who, DEAL, { templateId: TEMPLATE }),
    );
    expect(error.getStatus()).toBe(400);
    expect(h.tx.quotation.create).not.toHaveBeenCalled();
    expect(h.audit.record).not.toHaveBeenCalled();
  });

  it('records the template in the created audit row', async () => {
    const h = build({ quotes: [] });
    await h.service.create(h.who, DEAL, {});
    expect((h.audit.record.mock.calls[0] as any)[2][0].after.templateId).toBe(
      TEMPLATE,
    );
  });

  it('uses the template prefix in the number when it has one, else the settings prefix', async () => {
    const h = build({ quotes: [] });
    h.templates.snapshotFor.mockResolvedValueOnce({
      templateId: TEMPLATE,
      numberPrefix: 'VAT',
      content: draftContent(),
      images: {
        cover: null,
        watermark: null,
        clientLogos: null,
        footerStrip: null,
        qrCode: null,
      },
    });
    h.tx.$queryRaw.mockResolvedValueOnce([{ value: 204 }]);
    const detail = await h.service.create(h.who, DEAL, {});
    expect(detail.number).toBe(`VAT-${TODAY.slice(0, 4)}-0204`);
  });

  it('uses the pattern, digits and reset period of the settings (the firm numbers)', async () => {
    const h = build({ quotes: [] });
    h.settings.quotationSettings.mockResolvedValueOnce({
      ...DEFAULT_QUOTATION_SETTINGS,
      prefix: 'VAT',
      numberPattern: '{PREFIX}/{YYYY}/{MM}/{SEQ}',
      sequenceDigits: 1,
    });
    h.tx.$queryRaw.mockResolvedValueOnce([{ value: 204 }]);
    const detail = await h.service.create(h.who, DEAL, {});
    expect(detail.number).toBe(
      `VAT/${TODAY.slice(0, 4)}/${TODAY.slice(5, 7)}/204`,
    );
  });

  it('skips a value whose number is already used, up to five attempts, then gives 409', async () => {
    const taken = build({ quotes: [] });
    taken.tx.quotation.findFirst.mockImplementation((args: any) =>
      args.where.number === undefined
        ? Promise.resolve({ id: 'x' })
        : Promise.resolve({ id: 'used' }),
    );
    const error = await refusal(taken.service.create(taken.who, DEAL, {}));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe(
      'The next quotation number is already used. Change the numbering in Settings > Quotations',
    );
    const sequences = taken.tx.$queryRaw.mock.calls.length;
    expect(sequences).toBe(5);
  });

  it('refuses a number longer than 40 characters instead of writing it', async () => {
    const h = build({ quotes: [] });
    h.settings.quotationSettings.mockResolvedValueOnce({
      ...DEFAULT_QUOTATION_SETTINGS,
      numberPattern: '{PREFIX}-{YYYY}-{SEQ}-' + 'A'.repeat(30),
    });
    const error = await refusal(h.service.create(h.who, DEAL, {}));
    expect(error.getStatus()).toBe(409);
    expect(h.tx.quotation.create).not.toHaveBeenCalled();
  });
});

describe('QuotationsService.update: document fields', () => {
  const blocks = (text: string) => [{ type: 'paragraph', text }];
  const section = (h: H, kind: string) =>
    contentOf(h).sections.find((x: any) => x.kind === kind && x.enabled) as any;

  it('stores the service title and contract period, null clears', async () => {
    const h = build();
    await h.service.update(
      h.who,
      'q1',
      { serviceTitle: 'Audit', contractPeriod: '6 months' } as any,
      stamp(h),
    );
    expect(contentOf(h).fields).toEqual({
      serviceTitle: 'Audit',
      contractPeriod: '6 months',
    });
    await h.service.update(
      h.who,
      'q1',
      { serviceTitle: null } as any,
      stamp(h),
    );
    expect(contentOf(h).fields.serviceTitle).toBeNull();
    expect(contentOf(h).fields.contractPeriod).toBe('6 months');
  });

  it('replaces the blocks of the introduction, scope and terms sections only', async () => {
    const h = build();
    const before = contentOf(h);
    await h.service.update(
      h.who,
      'q1',
      {
        intro: blocks('Hi {client}'),
        scope: blocks('Scope'),
        terms: blocks('Terms'),
      } as any,
      stamp(h),
    );
    expect(section(h, 'INTRO').blocks).toEqual(blocks('Hi {client}'));
    expect(section(h, 'SCOPE').blocks).toEqual(blocks('Scope'));
    expect(section(h, 'TERMS').blocks).toEqual(blocks('Terms'));
    const after = contentOf(h);
    expect(after.sections.map((x: any) => [x.id, x.kind, x.enabled])).toEqual(
      before.sections.map((x: any) => [x.id, x.kind, x.enabled]),
    );
    expect(after.template).toEqual(before.template);
  });

  it('audits the changed section kinds, not their text', async () => {
    const h = build();
    await h.service.update(
      h.who,
      'q1',
      { terms: blocks('Secret terms') } as any,
      stamp(h),
    );
    const [, , entries] = h.audit.record.mock.calls[0] as any;
    expect(entries[0].after).toEqual({ changedSections: ['TERMS'] });
    expect(JSON.stringify(entries)).not.toContain('Secret terms');
  });

  it('does not audit or report a section whose blocks did not change', async () => {
    const h = build();
    await h.service.update(
      h.who,
      'q1',
      { terms: section(h, 'TERMS').blocks, attentionName: 'Other' } as any,
      stamp(h),
    );
    const [, , entries] = h.audit.record.mock.calls[0] as any;
    expect(entries[0].after.changedSections).toBeUndefined();
  });

  it('refuses a block problem with the path of each problem, and writes nothing', async () => {
    const h = build();
    const error = await refusal(
      h.service.update(
        h.who,
        'q1',
        {
          intro: [
            { type: 'paragraph', text: 'ok' },
            { type: 'bullets', items: ['a', 5] },
          ],
        } as any,
        stamp(h),
      ),
    );
    expect(error.getStatus()).toBe(400);
    const errors = (error.getResponse() as any).fieldErrors;
    expect(Object.keys(errors)).toEqual(['intro[1].items[1]']);
    expect(h.tx.quotation.update).not.toHaveBeenCalled();
  });

  it('refuses a block of an unknown type on its path', async () => {
    const h = build();
    const error = await refusal(
      h.service.update(
        h.who,
        'q1',
        { scope: [{ type: 'script', text: '<script>' }] } as any,
        stamp(h),
      ),
    );
    const errors = (error.getResponse() as any).fieldErrors;
    expect(Object.keys(errors)[0]).toMatch(/^scope\[0\]/);
  });

  it.each([
    ['intro', 'Introduction'],
    ['scope', 'Scope'],
    ['terms', 'Terms'],
  ])(
    'refuses %s when the template copy has no such section switched on',
    async (key, word) => {
      const content = draftContent();
      content.sections = content.sections.map((x) =>
        x.kind === key.toUpperCase() ? { ...x, enabled: false } : x,
      );
      const h = build({ quotes: [quote({ content })] });
      const error = await refusal(
        h.service.update(h.who, 'q1', { [key]: [] } as any, stamp(h)),
      );
      expect(error.getStatus()).toBe(400);
      expect((error.getResponse() as any).fieldErrors).toEqual({
        [key]: [`This quotation's template has no ${word} section`],
      });
    },
  );

  it('reprices the packages for the currency and interval of the save', async () => {
    const h = build();
    await h.service.update(
      h.who,
      'q1',
      { billingInterval: 'YEARLY' } as any,
      stamp(h),
    );
    const call = h.templates.refreshPackages.mock.calls[0] as any;
    expect(call[1]).toBe(COMPANY);
    expect(call[3]).toBe('YEARLY');
    expect(call[4]).toBe('AED');
  });

  it('resets a stale frozen copy on save', async () => {
    const frozen = {
      seller: {
        legalName: 'X',
        addressLines: [],
        trn: null,
        phone: null,
        email: null,
        website: null,
        additionalPhones: [],
      },
      client: { name: 'X', city: null, country: null },
      issuedOn: '2020-01-01',
    };
    const h = build({ quotes: [quote({ content: draftContent(frozen) })] });
    await h.service.update(h.who, 'q1', { serviceTitle: 'Y' } as any, stamp(h));
    expect(contentOf(h).frozen).toBeNull();
  });

  it('refuses a document change on a sent version', async () => {
    const h = build({ quotes: [sent()] });
    const error = await refusal(
      h.service.update(h.who, 'q1', { intro: [] } as any, stamp(h)),
    );
    expect(error.getStatus()).toBe(409);
  });

  it('gives 500 without detail when the stored content cannot be read', async () => {
    const h = build({ quotes: [quote({ content: { schema: 2 } })] });
    const error = await refusal(
      h.service.update(h.who, 'q1', { serviceTitle: 'x' } as any, stamp(h)),
    );
    expect(error.getStatus()).toBe(500);
    expect(error.message).toBe('The quotation document could not be read');
  });
});

describe('QuotationsService.applyTemplate', () => {
  const NEW_TEMPLATE = 'aa1b7c52-3d1e-4c0a-9a41-6f0d2b7e8a11';

  it('needs If-Match: 428 without, 412 when stale', async () => {
    const h = build();
    const missing = await refusal(
      h.service.applyTemplate(
        h.who,
        'q1',
        { templateId: NEW_TEMPLATE },
        undefined,
      ),
    );
    expect(missing.getStatus()).toBe(428);
    const stale = await refusal(
      h.service.applyTemplate(
        h.who,
        'q1',
        { templateId: NEW_TEMPLATE },
        '2020-01-01T00:00:00.000Z',
      ),
    );
    expect(stale.getStatus()).toBe(412);
    expect(h.tx.quotation.update).not.toHaveBeenCalled();
  });

  it('replaces the template, content and images, and keeps the fields the quotation has', async () => {
    const content = draftContent();
    content.fields = { serviceTitle: 'My title', contractPeriod: null };
    const h = build({
      quotes: [
        quote({
          content,
          images: [
            { slot: 'COVER', brandImageId: 'old-cover' },
            { slot: 'LOGO', brandImageId: LOGO },
          ],
        }),
      ],
    });
    h.templates.snapshotFor.mockResolvedValueOnce({
      templateId: NEW_TEMPLATE,
      numberPrefix: null,
      content: draftContent(),
      images: {
        cover: 'new-cover',
        watermark: null,
        clientLogos: null,
        footerStrip: null,
        qrCode: null,
      },
    });
    const detail = await h.service.applyTemplate(
      h.who,
      'q1',
      { templateId: NEW_TEMPLATE },
      stamp(h),
    );
    const call = h.templates.snapshotFor.mock.calls[0] as any;
    expect(call[2]).toBe(NEW_TEMPLATE);
    expect(call[3].keepFields).toEqual({
      serviceTitle: 'My title',
      contractPeriod: null,
    });
    const q = h.quotes.get('q1') as Q;
    expect(q.templateId).toBe(NEW_TEMPLATE);
    expect(q.images).toEqual([
      { slot: 'LOGO', brandImageId: LOGO },
      { slot: 'COVER', brandImageId: 'new-cover' },
    ]);
    expect(detail.actions.changeTemplate).toBe(true);
    expect((h.audit.record.mock.calls[0] as any)[2][0]).toEqual({
      action: 'quotation.updated',
      entityId: 'q1',
      before: { templateId: TEMPLATE },
      after: { templateId: NEW_TEMPLATE },
    });
  });

  it('leaves lines, currency, dates and attention alone', async () => {
    const h = build();
    const before = { ...(h.quotes.get('q1') as Q) };
    await h.service.applyTemplate(
      h.who,
      'q1',
      { templateId: NEW_TEMPLATE },
      stamp(h),
    );
    const q = h.quotes.get('q1') as Q;
    expect(q.currency).toBe(before.currency);
    expect(q.validUntil).toEqual(before.validUntil);
    expect(q.attentionName).toBe(before.attentionName);
    expect(q.total.toFixed(2)).toBe('525.00');
    expect(h.tx.quotationItem.deleteMany).not.toHaveBeenCalled();
  });

  it.each(['SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'SUPERSEDED'])(
    'refuses on a %s quotation with the plan 19 message',
    async (status) => {
      const h = build({ quotes: [sent({ status })] });
      const error = await refusal(
        h.service.applyTemplate(
          h.who,
          'q1',
          { templateId: NEW_TEMPLATE },
          stamp(h),
        ),
      );
      expect(error.getStatus()).toBe(409);
      expect(error.message).toBe(
        "Sent quotations can't be changed. Revise it instead",
      );
    },
  );

  it('refuses while a send lease is active', async () => {
    const h = build({ quotes: [quote({ sendStartedAt: new Date() })] });
    const error = await refusal(
      h.service.applyTemplate(
        h.who,
        'q1',
        { templateId: NEW_TEMPLATE },
        stamp(h),
      ),
    );
    expect(error.getStatus()).toBe(409);
  });

  it('passes "Choose an active template" through and changes nothing', async () => {
    const h = build();
    h.templates.snapshotFor.mockRejectedValueOnce(
      new HttpException('Choose an active template', 400),
    );
    const error = await refusal(
      h.service.applyTemplate(
        h.who,
        'q1',
        { templateId: NEW_TEMPLATE },
        stamp(h),
      ),
    );
    expect(error.getStatus()).toBe(400);
    expect(h.tx.quotation.update).not.toHaveBeenCalled();
  });

  it('is 404 for a quotation outside the scope of the editor', async () => {
    const h = build({ deal: { ownerId: OTHER_ID } });
    const error = await refusal(
      h.service.applyTemplate(
        h.who,
        'q1',
        { templateId: NEW_TEMPLATE },
        stamp(h),
      ),
    );
    expect(error.getStatus()).toBe(404);
  });
});

describe('QuotationsService.get: document', () => {
  it('shows the three texts, which are editable, the fields and the section list', async () => {
    const h = build();
    const detail = await h.service.get(h.who, 'q1');
    expect(detail.document).toMatchObject({
      template: { id: TEMPLATE, archived: false },
      editable: { intro: true, scope: true, terms: true },
    });
    expect(detail.document?.intro?.length).toBeGreaterThan(0);
    expect(detail.document?.sections[0]).toEqual({
      kind: 'COVER',
      title: '',
      enabled: true,
    });
    expect(detail.actions.changeTemplate).toBe(true);
  });

  it('says a template is archived, and has no change-template action on a sent version', async () => {
    const h = build({
      quotes: [sent({ template: { archivedAt: new Date() } })],
    });
    const detail = await h.service.get(h.who, 'q1');
    expect(detail.document?.template.archived).toBe(true);
    expect(detail.actions.changeTemplate).toBe(false);
  });

  it('has document null and the old terms for a version sent before 19a', async () => {
    const h = build({
      quotes: [
        sent({
          content: null,
          templateId: null,
          template: null,
          terms: 'Net 14',
          htmlStorageKey: null,
        }),
      ],
    });
    const detail = await h.service.get(h.who, 'q1');
    expect(detail.document).toBeNull();
    expect(detail.terms).toBe('Net 14');
  });
});

// --- revise -----------------------------------------------------------------------

describe('QuotationsService.revise copies the document', () => {
  it('copies content (frozen reset), templateId and every image except the logo', async () => {
    const frozen = {
      seller: {
        legalName: 'X',
        addressLines: [],
        trn: null,
        phone: null,
        email: null,
        website: null,
        additionalPhones: [],
      },
      client: { name: 'X', city: null, country: null },
      issuedOn: '2026-12-11',
    };
    const content = draftContent(frozen);
    content.fields = { serviceTitle: 'Kept', contractPeriod: '12 months' };
    const h = build({
      quotes: [
        sent({
          content,
          images: [
            { slot: 'LOGO', brandImageId: LOGO },
            { slot: 'COVER', brandImageId: 'cover-1' },
          ],
        }),
      ],
    });
    const detail = await h.service.revise(h.who, 'q1');
    const copy = h.quotes.get(detail.id) as Q;
    expect(copy.templateId).toBe(TEMPLATE);
    expect((copy.content as QuotationContent).frozen).toBeNull();
    expect((copy.content as QuotationContent).fields).toEqual({
      serviceTitle: 'Kept',
      contractPeriod: '12 months',
    });
    expect(copy.images).toEqual([{ slot: 'COVER', brandImageId: 'cover-1' }]);
    expect(h.templates.snapshotFor).not.toHaveBeenCalled();
    expect((h.quotes.get('q1') as Q).content).toBe(content);
  });

  it('starts a version sent before 19a from the default template with its old terms as text', async () => {
    const h = build({
      quotes: [
        sent({
          content: null,
          templateId: null,
          template: null,
          terms: 'Pay in 14 days.\n\nNo refunds.',
          htmlStorageKey: null,
        }),
      ],
    });
    const detail = await h.service.revise(h.who, 'q1');
    expect((h.templates.snapshotFor.mock.calls[0] as any)[2]).toBeNull();
    const copy = h.quotes.get(detail.id) as Q;
    const terms = (copy.content as QuotationContent).sections.find(
      (x) => x.kind === 'TERMS' && x.enabled,
    );
    expect(terms?.blocks).toEqual([
      { type: 'paragraph', text: 'Pay in 14 days.' },
      { type: 'paragraph', text: 'No refunds.' },
    ]);
    expect(copy.terms).toBeNull();
  });
});

describe('QuotationsService.revise', () => {
  it('creates the next version as a draft with the same number and lines, current rate', async () => {
    const h = build({ quotes: [sent()], vatRate: '7.00' });
    const detail = await h.service.revise(h.who, 'q1');
    expect(detail).toMatchObject({
      number: 'QT-2026-0001',
      version: 2,
      status: 'DRAFT',
      revisedFromId: 'q1',
      vatRate: '7.00',
      attentionName: 'Sara',
      terms: null,
      validUntil: NEXT_MONTH,
    });
    expect(detail.items).toHaveLength(1);
    expect(itemsOf(h, detail.id)[0]?.vatAmount.toFixed(2)).toBe('35.00');
    expect((h.audit.record.mock.calls[0] as any)[2][0]).toMatchObject({
      action: 'quotation.created',
      after: { version: 2, revisedFromId: 'q1' },
    });
  });

  it('leaves the version it was revised from alone (nothing is superseded before the new one is sent)', async () => {
    const h = build({ quotes: [sent()] });
    await h.service.revise(h.who, 'q1');
    const old = h.quotes.get('q1') as Q;
    expect(old.status).toBe('SENT');
    expect(old.supersededAt).toBeNull();
    expect(h.tx.quotation.update).not.toHaveBeenCalled();
  });

  it('moves an expired valid-until date to today plus the default validity', async () => {
    const past = new Date(`${addLocalDays(TODAY, -3)}T00:00:00.000Z`);
    const h = build({
      quotes: [
        sent({ status: 'EXPIRED', validUntil: past, expiredAt: new Date() }),
      ],
    });
    const detail = await h.service.revise(h.who, 'q1');
    expect(detail.validUntil).toBe(addLocalDays(TODAY, 30));
  });

  it('can revise a rejected version', async () => {
    const h = build({
      quotes: [
        sent({
          status: 'REJECTED',
          decidedAt: new Date(),
          decidedVia: 'STAFF',
        }),
      ],
    });
    expect((await h.service.revise(h.who, 'q1')).version).toBe(2);
  });

  it('refuses to revise anything but the latest version', async () => {
    const h = build({
      quotes: [
        sent({
          id: 'q1',
          version: 1,
          status: 'SUPERSEDED',
          supersededAt: new Date(),
        }),
        sent({ id: 'q2', version: 2, pdfStorageKey: 'b', revisedFromId: 'q1' }),
      ],
    });
    const error = await refusal(h.service.revise(h.who, 'q1'));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe('Only the latest version can be revised');
  });

  it('refuses an accepted version', async () => {
    const h = build({ quotes: [accepted()] });
    const error = await refusal(h.service.revise(h.who, 'q1'));
    expect(error.message).toBe("An accepted quotation can't be revised");
  });

  it('refuses when the deal already has a draft, naming its version', async () => {
    const h = build({
      quotes: [
        sent({ id: 'q1', version: 1 }),
        quote({ id: 'q2', version: 2, revisedFromId: 'q1' }),
      ],
    });
    const error = await refusal(h.service.revise(h.who, 'q1'));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe('Only the latest version can be revised');
    const draftOnly = build({ quotes: [quote()] });
    const again = await refusal(draftOnly.service.revise(draftOnly.who, 'q1'));
    expect(again.message).toBe('This deal already has a draft (v1)');
  });

  it('refuses a Won or archived deal', async () => {
    const won = build({ quotes: [sent()], deal: { stageType: 'WON' } });
    expect((await refusal(won.service.revise(won.who, 'q1'))).message).toBe(
      'This deal is closed',
    );
    const archived = build({
      quotes: [sent()],
      deal: { archivedAt: new Date() },
    });
    expect(
      (await refusal(archived.service.revise(archived.who, 'q1'))).message,
    ).toBe('Unarchive the deal first');
  });
});

// --- delete -----------------------------------------------------------------------

describe('QuotationsService.remove', () => {
  it('deletes a draft and audits number, version and total only', async () => {
    const h = build({ user: ADMIN });
    expect(await h.service.remove(ADMIN, 'q1')).toEqual({ id: 'q1' });
    expect(h.quotes.has('q1')).toBe(false);
    expect((h.audit.record.mock.calls[0] as any)[2]).toEqual([
      {
        action: 'quotation.deleted',
        entityId: 'q1',
        before: { number: 'QT-2026-0001', version: 1, total: '525.00' },
      },
    ]);
  });

  it.each(['SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'SUPERSEDED'])(
    'refuses to delete a %s quotation',
    async (status) => {
      const h = build({ quotes: [sent({ status })] });
      const error = await refusal(h.service.remove(ADMIN, 'q1'));
      expect(error.getStatus()).toBe(409);
      expect(h.tx.quotation.delete).not.toHaveBeenCalled();
    },
  );

  it('refuses to delete while it is being sent', async () => {
    const h = build({ quotes: [quote({ sendStartedAt: new Date() })] });
    const error = await refusal(h.service.remove(ADMIN, 'q1'));
    expect(error.message).toBe(
      'This quotation is being sent. Try again in a minute',
    );
  });
});

// --- send and mark as sent ---------------------------------------------------------

describe('QuotationsService: send and mark as sent', () => {
  const dto = (extra: Record<string, unknown> = {}) =>
    ({
      contactIds: ['contact-1'],
      subject: 'Quotation',
      message: 'Hello',
      ...extra,
    }) as any;

  it('mark-sent: 428 without If-Match, opening no transaction', async () => {
    const h = build();
    const error = await refusal(h.service.markSent(h.who, 'q1', undefined));
    expect(error.getStatus()).toBe(428);
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('send: 428 without If-Match and 503 when mail is not set up, both before anything is written', async () => {
    const h = build();
    expect(
      (
        await refusal(h.service.send(h.who, 'q1', dto(), undefined))
      ).getStatus(),
    ).toBe(428);
    const off = build({ mailConfigured: false });
    const error = await refusal(
      off.service.send(off.who, 'q1', dto(), stamp(off)),
    );
    expect(error.getStatus()).toBe(503);
    expect(error.message).toBe(
      'Email is not set up. Download the PDF, send it yourself, then use Mark as sent',
    );
    expect(off.prisma.$transaction).not.toHaveBeenCalled();
    expect(off.mail.send).not.toHaveBeenCalled();
  });

  it('send: 412 for a stale If-Match, with no email', async () => {
    const h = build();
    const error = await refusal(
      h.service.send(h.who, 'q1', dto(), '2020-01-01T00:00:00.000Z'),
    );
    expect(error.getStatus()).toBe(412);
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.pdf.renderSalesDocument).not.toHaveBeenCalled();
  });

  it('mark-sent of the newer version supersedes the older sent version', async () => {
    const h = build({
      quotes: [
        sent({ id: 'q1', version: 1 }),
        quote({
          id: 'q2',
          version: 2,
          revisedFromId: 'q1',
          items: [item({ id: 'l2' })],
        }),
      ],
    });
    const detail = await h.service.markSent(h.who, 'q2', stamp(h, 'q2'));
    expect(detail).toMatchObject({
      id: 'q2',
      status: 'SENT',
      sentByEmail: false,
    });
    const v2 = h.quotes.get('q2') as Q;
    expect(v2.status).toBe('SENT');
    expect(v2.sentById).toBe(SALES_ID);
    expect(v2.sentByEmail).toBe(false);
    expect(v2.sendStartedAt).toBeNull();
    expect(v2.pdfStorageKey).toMatch(
      new RegExp(`^documents/${COMPANY}/quotation/q2/[0-9a-f-]{36}\\.pdf$`),
    );
    const v1 = h.quotes.get('q1') as Q;
    expect(v1.status).toBe('SUPERSEDED');
    expect(v1.supersededAt).toBeInstanceOf(Date);
    const actions = h.calls.audit.flatMap((call) =>
      (call[2] as any[]).map((e) => `${e.action}:${e.entityId}`),
    );
    expect(actions).toEqual(['quotation.superseded:q1', 'quotation.sent:q2']);
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.activities.addWithin).not.toHaveBeenCalled();
  });

  it('stores the PDF behind a clean-up row before the content, and settles it with the status change', async () => {
    const h = build();
    await h.service.markSent(h.who, 'q1', stamp(h));
    const key = (h.cleanup.expect.mock.calls[0] as any)[0];
    const htmlKey = (h.cleanup.expect.mock.calls[1] as any)[0];
    // Both clean-up rows exist before either file is written.
    expect(h.calls.order).toEqual(['expect', 'expect', 'save', 'save']);
    expect(h.storage.save).toHaveBeenCalledWith(
      key,
      expect.any(Buffer),
      'application/pdf',
    );
    expect(h.storage.save).toHaveBeenCalledWith(
      htmlKey,
      expect.any(Buffer),
      'text/html',
    );
    expect(key).toMatch(/\.pdf$/);
    expect(htmlKey).toBe(key.replace(/\.pdf$/, '.html'));
    expect(h.cleanup.settleWithin).toHaveBeenCalledWith(h.tx, key);
    expect(h.cleanup.settleWithin).toHaveBeenCalledWith(h.tx, htmlKey);
    expect(h.quotes.get('q1')?.pdfStorageKey).toBe(key);
    expect(h.quotes.get('q1')?.htmlStorageKey).toBe(htmlKey);
  });

  it('prices the draft again at the current rate and freezes that rate on send', async () => {
    const h = build({ vatRate: '10.00' });
    await h.service.markSent(h.who, 'q1', stamp(h));
    const q = h.quotes.get('q1') as Q;
    expect(q.vatRate.toFixed(2)).toBe('10.00');
    expect(q.vatAmount.toFixed(2)).toBe('50.00');
    expect(q.total.toFixed(2)).toBe('550.00');
  });

  it('a missing logo never fails a send: the document has no logo and the LOGO row is not written', async () => {
    const h = build();
    await h.service.markSent(h.who, 'q1', stamp(h));
    expect(
      (h.pdf.renderSalesDocument.mock.calls[0] as any)[0].images.logo,
    ).toBeNull();
    expect(h.quotes.get('q1')?.images).toEqual([]);
    expect(h.quotes.get('q1')?.status).toBe('SENT');
  });

  it('send step A freezes seller, client and date, and records the current logo; the send render prints them without a DRAFT mark', async () => {
    const h = build({ logoId: LOGO });
    await h.service.markSent(h.who, 'q1', stamp(h));
    const q = h.quotes.get('q1') as Q;
    const frozen = (q.content as QuotationContent).frozen;
    expect(frozen).toEqual({
      seller: expect.objectContaining({
        legalName: 'Vista LLC',
        additionalPhones: [],
      }),
      client: { name: 'Client LLC', city: 'Dubai', country: 'AE' },
      issuedOn: TODAY,
    });
    expect(q.images).toEqual([{ slot: 'LOGO', brandImageId: LOGO }]);
    const view = (h.pdf.renderSalesDocument.mock.calls[0] as any)[0];
    expect(view.images.logo).toBe(LOGO);
    expect(view.watermark).toBeNull();
    expect(view.issuedOn).toBe(TODAY);
    expect(h.branding.assetsFor).toHaveBeenCalledWith(
      COMPANY,
      expect.arrayContaining([LOGO]),
    );
  });

  it('renders nothing inside a transaction: the render and both writes happen between step A and step B', async () => {
    const h = build();
    const seen: number[] = [];
    h.pdf.renderSalesDocument.mockImplementationOnce(() => {
      seen.push(h.calls.transactions);
      return Promise.resolve({
        pdf: Buffer.from('%PDF-1.7 x'),
        html: '<p>x</p>',
      });
    });
    await h.service.markSent(h.who, 'q1', stamp(h));
    expect(seen).toEqual([1]);
    expect(h.calls.transactions).toBe(2);
  });

  it('refuses a PDF over 15 MB with 422, stores nothing and clears the lease and the frozen copy', async () => {
    const h = build({ logoId: LOGO });
    h.pdf.renderSalesDocument.mockResolvedValueOnce({
      pdf: Buffer.alloc(15 * 1024 * 1024 + 1),
      html: '<p>x</p>',
    });
    const error = await refusal(h.service.markSent(h.who, 'q1', stamp(h)));
    expect(error.getStatus()).toBe(422);
    expect(error.message).toBe(
      'The PDF is larger than 15 MB. Use smaller images in the template',
    );
    const q = h.quotes.get('q1') as Q;
    expect(q.status).toBe('DRAFT');
    expect(q.sendStartedAt).toBeNull();
    expect((q.content as QuotationContent).frozen).toBeNull();
    expect(q.images).toEqual([]);
    expect(h.storage.save).not.toHaveBeenCalled();
  });

  it('gives the renderer 503 as it is and leaves the draft untouched, no email', async () => {
    const h = build();
    h.pdf.renderSalesDocument.mockRejectedValueOnce(
      new HttpException(
        'The PDF could not be made right now. Nothing was changed. Try again in a minute',
        503,
      ),
    );
    const error = await refusal(h.service.send(h.who, 'q1', dto(), stamp(h)));
    expect(error.getStatus()).toBe(503);
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.storage.save).not.toHaveBeenCalled();
    const q = h.quotes.get('q1') as Q;
    expect(q.status).toBe('DRAFT');
    expect(q.sendStartedAt).toBeNull();
    expect((q.content as QuotationContent).frozen).toBeNull();
  });

  it('attaches a file named with dashes, never slashes', async () => {
    const h = build({ quotes: [quote({ number: 'VAT/2026/12/204' })] });
    await h.service.send(h.who, 'q1', dto(), stamp(h));
    const message = (h.mail.send.mock.calls[0] as any)[0];
    expect(message.attachments[0].filename).toBe('VAT-2026-12-204-v1.pdf');
  });

  it('send passes allowPayment to the link and offers "pay" in the email only when payment is on, allowed and possible', async () => {
    const on = build();
    on.payments.mode = 'TEST';
    on.payments.canPay.mockReturnValue(true);
    await on.service.send(on.who, 'q1', dto({ allowPayment: true }), stamp(on));
    expect(on.links.ensureWithin).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'q1',
      true,
    );
    expect((on.mail.send.mock.calls[0] as any)[0].html).toContain(
      'View, accept and pay',
    );

    const off = build();
    off.payments.mode = 'TEST';
    off.payments.canPay.mockReturnValue(true);
    off.links.allowsPaymentWithin.mockResolvedValue(false);
    await off.service.send(
      off.who,
      'q1',
      dto({ allowPayment: false }),
      stamp(off),
    );
    expect(off.links.ensureWithin).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'q1',
      false,
    );
    const html = (off.mail.send.mock.calls[0] as any)[0].html as string;
    expect(html).toContain('View and accept');
    expect(html).not.toContain('accept and pay');

    // Gateway off: the plain label, and an omitted flag leaves the switch alone.
    const none = build();
    await none.service.send(none.who, 'q1', dto(), stamp(none));
    expect(none.links.ensureWithin).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'q1',
      undefined,
    );
    expect((none.mail.send.mock.calls[0] as any)[0].html).not.toContain(
      'accept and pay',
    );
  });

  it('send emails the PDF to the chosen contacts, replies to the sender, bcc on copyMe, after the content is stored', async () => {
    const h = build();
    await h.service.send(h.who, 'q1', dto({ copyMe: true }), stamp(h));
    expect(h.calls.order).toEqual(['expect', 'expect', 'save', 'save', 'mail']);
    const message = (h.mail.send.mock.calls[0] as any)[0];
    expect(message).toMatchObject({
      to: 'sara@client.test',
      replyTo: h.who.email,
      bcc: h.who.email,
      attachments: [
        { filename: 'QT-2026-0001-v1.pdf', contentType: 'application/pdf' },
      ],
    });
    expect(message.attachments[0].content).toBeInstanceOf(Buffer);
    const q = h.quotes.get('q1') as Q;
    expect(q.status).toBe('SENT');
    expect(q.sentByEmail).toBe(true);
    const sentAudit = h.calls.audit
      .flatMap((c) => c[2] as any[])
      .find((e) => e.action === 'quotation.sent');
    expect(sentAudit.after).toEqual({
      byEmail: true,
      contactIds: ['contact-1'],
      resend: false,
      total: '525.00',
      vatRate: '5.00',
    });
    expect(JSON.stringify(sentAudit)).not.toContain('sara@client.test');
  });

  it('send does not bcc without copyMe', async () => {
    const h = build();
    await h.service.send(h.who, 'q1', dto(), stamp(h));
    expect((h.mail.send.mock.calls[0] as any)[0]).not.toHaveProperty('bcc');
  });

  it('logs an EMAIL activity on the deal only for a sender who may add one', async () => {
    const yes = build();
    await yes.service.send(yes.who, 'q1', dto(), stamp(yes));
    expect(yes.activities.addWithin).toHaveBeenCalledTimes(1);
    expect((yes.activities.addWithin.mock.calls[0] as any)[3]).toMatchObject({
      type: 'EMAIL',
      subject: 'Quotation QT-2026-0001 v1 sent',
    });
    const no = build({ user: MANAGER });
    await no.service.send(MANAGER, 'q1', dto(), stamp(no));
    expect(no.activities.addWithin).not.toHaveBeenCalled();
    expect(no.quotes.get('q1')?.status).toBe('SENT');
  });

  it('refuses a recipient that is not among the send options, before anything is stored or sent', async () => {
    const h = build();
    const error = await refusal(
      h.service.send(h.who, 'q1', dto({ contactIds: ['stranger'] }), stamp(h)),
    );
    expect(error.getStatus()).toBe(400);
    expect(error.message).toBe(
      "One of these contacts can't receive this quotation",
    );
    expect((error.getResponse() as any).fieldErrors).toHaveProperty(
      'contactIds',
    );
    expect(h.storage.save).not.toHaveBeenCalled();
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.quotes.get('q1')?.sendStartedAt).toBeNull();
  });

  it('on a refused email: 502, stays DRAFT, lease cleared, content claimed and removed, nothing audited as sent', async () => {
    const h = build({ mailFails: true });
    const error = await refusal(h.service.send(h.who, 'q1', dto(), stamp(h)));
    expect(error.getStatus()).toBe(502);
    expect(error.message).toBe(
      'The email could not be sent. Nothing was changed. Try again',
    );
    const q = h.quotes.get('q1') as Q;
    expect(q.status).toBe('DRAFT');
    expect(q.sendStartedAt).toBeNull();
    expect(q.pdfStorageKey).toBeNull();
    expect(q.sentAt).toBeNull();
    const key = (h.cleanup.expect.mock.calls[0] as any)[0];
    const htmlKey = (h.cleanup.expect.mock.calls[1] as any)[0];
    expect(h.cleanup.claim).toHaveBeenCalledWith(key);
    expect(h.cleanup.claim).toHaveBeenCalledWith(htmlKey);
    expect(h.cleanup.remove).toHaveBeenCalledWith(key);
    expect(h.cleanup.remove).toHaveBeenCalledWith(htmlKey);
    expect(
      h.calls.audit.flatMap((c) => c[2] as any[]).map((e) => e.action),
    ).not.toContain('quotation.sent');
    expect(h.activities.addWithin).not.toHaveBeenCalled();
  });

  it('on a failed storage write: 500, no email, lease cleared', async () => {
    const h = build({ storageSaveFails: true });
    const error = await refusal(h.service.send(h.who, 'q1', dto(), stamp(h)));
    expect(error.getStatus()).toBe(500);
    expect(h.mail.send).not.toHaveBeenCalled();
    expect(h.quotes.get('q1')?.sendStartedAt).toBeNull();
    expect(h.quotes.get('q1')?.status).toBe('DRAFT');
  });

  it('refuses a second send while the lease is held', async () => {
    const h = build({ quotes: [quote({ sendStartedAt: new Date() })] });
    const error = await refusal(h.service.send(h.who, 'q1', dto(), stamp(h)));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe(
      'This quotation is being sent. Try again in a minute',
    );
    expect(h.mail.send).not.toHaveBeenCalled();
  });

  it('refuses to send past valid-until, on a closed deal, or when another version is accepted', async () => {
    const past = new Date(`${addLocalDays(TODAY, -1)}T00:00:00.000Z`);
    const expired = build({ quotes: [quote({ validUntil: past })] });
    expect(
      (
        await refusal(
          expired.service.markSent(expired.who, 'q1', stamp(expired)),
        )
      ).message,
    ).toBe('This quotation has expired. Revise it to send a new version');
    const won = build({ deal: { stageType: 'WON' } });
    expect(
      (await refusal(won.service.markSent(won.who, 'q1', stamp(won)))).message,
    ).toBe('This deal is closed');
    const taken = build({
      quotes: [
        accepted({ id: 'q1', version: 1 }),
        quote({ id: 'q2', version: 2, revisedFromId: 'q1' }),
      ],
    });
    expect(
      (
        await refusal(
          taken.service.markSent(taken.who, 'q2', stamp(taken, 'q2')),
        )
      ).message,
    ).toBe('Another version of this quotation is accepted');
  });

  it('mark-sent of an already sent quotation is refused as frozen', async () => {
    const h = build({ quotes: [sent()] });
    const error = await refusal(h.service.markSent(h.who, 'q1', stamp(h)));
    expect(error.getStatus()).toBe(409);
    expect(error.message).toBe(
      "Sent quotations can't be changed. Revise it instead",
    );
  });

  it('sending again keeps the stored PDF, the sent time and the status, and only audits a resend', async () => {
    const h = build({ quotes: [sent()] });
    h.storage.open.mockResolvedValueOnce(storedStream('%PDF-stored') as never);
    const before = h.quotes.get('q1') as Q;
    const sentAt = before.sentAt;
    await h.service.send(h.who, 'q1', dto(), ifMatch(before));
    expect(h.pdf.renderSalesDocument).not.toHaveBeenCalled();
    expect(h.storage.save).not.toHaveBeenCalled();
    expect(h.cleanup.expect).not.toHaveBeenCalled();
    expect(
      (h.mail.send.mock.calls[0] as any)[0].attachments[0].content.toString(),
    ).toBe('%PDF-stored');
    const q = h.quotes.get('q1') as Q;
    expect(q.status).toBe('SENT');
    expect(q.sentAt).toBe(sentAt);
    expect(q.sendStartedAt).toBeNull();
    const audit = h.calls.audit.flatMap((c) => c[2] as any[]);
    expect(audit.map((e) => e.action)).toEqual(['quotation.sent']);
    expect(audit[0].after.resend).toBe(true);
  });

  it('answers 500 "The PDF could not be found" when the stored PDF of a resend is gone', async () => {
    const h = build({ quotes: [sent()] });
    const error = await refusal(h.service.send(h.who, 'q1', dto(), stamp(h)));
    expect(error.getStatus()).toBe(500);
    expect(error.message).toBe('The PDF could not be found');
    expect(h.mail.send).not.toHaveBeenCalled();
  });
});

// --- pdf download -----------------------------------------------------------------

describe('QuotationsService.pdfOf', () => {
  it('renders a draft on the fly marked DRAFT and stores nothing', async () => {
    const h = build();
    const pdf = await h.service.pdfOf(h.who, 'q1');
    expect(pdf.filename).toBe('QT-2026-0001-v1.pdf');
    expect((h.pdf.renderSalesDocument.mock.calls[0] as any)[0].watermark).toBe(
      'DRAFT',
    );
    expect(h.storage.save).not.toHaveBeenCalled();
  });

  it('a draft download shows the current logo and details even if a failed send left a frozen copy', async () => {
    const stale = draftContent({
      seller: {
        legalName: 'Old Name',
        addressLines: [],
        trn: null,
        phone: null,
        email: null,
        website: null,
        additionalPhones: [],
      },
      client: { name: 'Old Client', city: null, country: null },
      issuedOn: '2020-01-01',
    });
    const h = build({ quotes: [quote({ content: stale })], logoId: LOGO });
    await h.service.pdfOf(h.who, 'q1');
    const view = (h.pdf.renderSalesDocument.mock.calls[0] as any)[0];
    expect(view.seller.legalName).toBe('Vista LLC');
    expect(view.client.name).toBe('Client LLC');
    expect(view.issuedOn).toBe(TODAY);
    expect(view.images.logo).toBe(LOGO);
  });

  it('names the file with dashes for a slash number', async () => {
    const h = build({ quotes: [quote({ number: 'VAT/2026/12/204' })] });
    const pdf = await h.service.pdfOf(h.who, 'q1');
    expect(pdf.filename).toBe('VAT-2026-12-204-v1.pdf');
  });

  it('gives the renderer 503 as it is on a draft download', async () => {
    const h = build();
    h.pdf.renderSalesDocument.mockRejectedValueOnce(
      new HttpException('PDFs are busy right now. Try again in a minute', 503),
    );
    const error = await refusal(h.service.pdfOf(h.who, 'q1'));
    expect(error.getStatus()).toBe(503);
    expect(error.message).toBe(
      'PDFs are busy right now. Try again in a minute',
    );
  });

  it('streams the stored file of a sent version and never re-renders it', async () => {
    const h = build({ quotes: [sent()] });
    h.storage.open.mockResolvedValueOnce(storedStream('%PDF-stored') as never);
    const pdf = await h.service.pdfOf(h.who, 'q1');
    expect(pdf.content.toString()).toBe('%PDF-stored');
    expect(h.pdf.renderSalesDocument).not.toHaveBeenCalled();
  });

  it('answers 500 when the stored PDF is missing', async () => {
    const h = build({ quotes: [sent()] });
    const error = await refusal(h.service.pdfOf(h.who, 'q1'));
    expect(error.getStatus()).toBe(500);
    expect(error.message).toBe('The PDF could not be found');
  });
});

// --- detail actions ---------------------------------------------------------------

describe('QuotationsService.get: actions follow the role', () => {
  it('gives Admin delete on a draft, Sales and Manager not', async () => {
    const h = build();
    expect((await h.service.get(ADMIN, 'q1')).actions.delete).toBe(true);
    expect((await h.service.get(SALES, 'q1')).actions.delete).toBe(false);
    expect((await h.service.get(MANAGER, 'q1')).actions.delete).toBe(false);
    expect((await h.service.get(SALES, 'q1')).actions).toMatchObject({
      edit: true,
      send: true,
      markSent: true,
      accept: false,
      reject: false,
      revise: false,
      download: true,
    });
  });

  it('offers accept, reject and revise on a sent latest version', async () => {
    const h = build({ quotes: [sent()] });
    expect((await h.service.get(SALES, 'q1')).actions).toMatchObject({
      edit: false,
      delete: false,
      accept: true,
      reject: true,
      revise: true,
      markSent: false,
    });
  });

  it('shows money as strings and never the storage key', async () => {
    const h = build({ quotes: [sent()] });
    const detail = await h.service.get(SALES, 'q1');
    expect(typeof detail.total).toBe('string');
    expect(typeof detail.items[0]?.unitPrice).toBe('string');
    expect(JSON.stringify(detail)).not.toContain('documents/c/quotation');
  });
});
