import { Prisma } from '../generated/prisma/client';
import {
  toEngagementDetail,
  type EngagementRow,
  type EngagementViewInput,
} from './engagement-views';

const D = (value: string): Prisma.Decimal => new Prisma.Decimal(value);

const row = {
  id: 'e1',
  status: 'PENDING',
  billingInterval: 'MONTHLY',
  startDate: new Date('2027-01-01T00:00:00.000Z'),
  endDate: null,
  currency: 'AED',
  vatRate: D('5'),
  netAmount: D('1000'),
  vatAmount: D('50'),
  amount: D('1050'),
  activatedAt: null,
  createdAt: new Date('2026-12-22T10:00:00.000Z'),
  updatedAt: new Date('2026-12-22T10:00:00.000Z'),
  quotation: { id: 'q1', number: 'QT-1', version: 2 },
  createdBy: { id: 'u1', name: 'Admin' },
  deal: {
    id: 'd1',
    title: 'Deal',
    ownerId: 'u2',
    owner: { id: 'u2', name: 'Owner' },
    account: { id: 'a1', name: 'Acme' },
  },
  cycles: [
    {
      id: 'c1',
      sequence: 1,
      periodStart: new Date('2027-01-01T00:00:00.000Z'),
      periodEnd: new Date('2027-01-31T00:00:00.000Z'),
      dueDate: new Date('2027-01-01T00:00:00.000Z'),
      amount: D('1050'),
      paidAmount: D('0'),
      status: 'UNPAID',
    },
  ],
} as EngagementRow;

function input(over: Partial<EngagementViewInput> = {}): EngagementViewInput {
  return {
    row,
    services: [],
    contacts: {
      contacts: [
        {
          id: 'k1',
          name: 'Bill',
          email: 'b@x.test',
          isPrimary: true,
          isBillingContact: true,
        },
        {
          id: 'k2',
          name: 'Other',
          email: null,
          isPrimary: false,
          isBillingContact: false,
        },
      ],
      hiddenBilling: 2,
    },
    proforma: { id: 'p1', number: 'PI-1', state: 'DUE' },
    received: { arrived: false, on: null },
    differs: null,
    reader: { canViewQuotation: true, canEdit: true, canDelete: true },
    ...over,
  };
}

describe('toEngagementDetail', () => {
  it('shows the quotation only to a reader who may see it', () => {
    expect(toEngagementDetail(input()).quotation).toEqual({
      id: 'q1',
      number: 'QT-1',
      version: 2,
    });
    expect(
      toEngagementDetail(
        input({
          reader: { canViewQuotation: false, canEdit: true, canDelete: true },
        }),
      ).quotation,
    ).toBeNull();
  });

  it('keeps the proforma number when its id is hidden', () => {
    const detail = toEngagementDetail(
      input({ proforma: { id: null, number: 'PI-1', state: 'DUE' } }),
    );
    expect(detail.firstCycle.proforma).toEqual({
      id: null,
      number: 'PI-1',
      state: 'DUE',
    });
  });

  it('names visible billing contacts and only counts the hidden ones', () => {
    const detail = toEngagementDetail(input());
    expect(detail.billingContacts).toEqual([
      { id: 'k1', name: 'Bill', email: 'b@x.test' },
    ]);
    expect(detail.hiddenBillingContacts).toBe(2);
  });

  it('works out the actions from capability and status', () => {
    expect(toEngagementDetail(input()).actions).toEqual({
      edit: true,
      cancel: true,
    });
    expect(
      toEngagementDetail(
        input({
          reader: { canViewQuotation: true, canEdit: false, canDelete: false },
        }),
      ).actions,
    ).toEqual({ edit: false, cancel: false });
    expect(
      toEngagementDetail(
        input({ received: { arrived: true, on: '2027-01-02' } }),
      ),
    ).toMatchObject({
      actions: { edit: true, cancel: false },
      firstPaymentReceived: { on: '2027-01-02' },
    });
    expect(
      toEngagementDetail(input({ row: { ...row, status: 'ACTIVE' } })).actions,
    ).toEqual({ edit: false, cancel: false });
  });

  it('formats dates and money', () => {
    const detail = toEngagementDetail(input());
    expect(detail.startDate).toBe('2027-01-01');
    expect(detail.amount).toBe('1050.00');
    expect(detail.firstCycle.periodEnd).toBe('2027-01-31');
    expect(detail.firstCycle.dueDate).toBe('2027-01-01');
  });
});
