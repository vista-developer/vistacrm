import { Prisma } from '../generated/prisma/client';
import {
  amountsFromSource,
  endDateProblem,
  engagementActions,
  firstPeriodOf,
  onboardingBlocker,
  proformaJoins,
  startDateProblem,
  startDateRange,
} from './engagement-rules';

describe('firstPeriodOf', () => {
  it.each([
    ['2027-01-01', 'MONTHLY', '2027-01-31'],
    ['2027-01-31', 'MONTHLY', '2027-02-27'],
    ['2027-01-01', 'QUARTERLY', '2027-03-31'],
    ['2027-01-01', 'YEARLY', '2027-12-31'],
  ] as const)(
    '%s %s ends %s and is due on the first day',
    (start, interval, end) => {
      expect(firstPeriodOf(start, interval)).toEqual({
        periodStart: start,
        periodEnd: end,
        dueDate: start,
      });
    },
  );

  it('has no end for one-time work', () => {
    expect(firstPeriodOf('2027-01-01', 'ONE_TIME').periodEnd).toBeNull();
  });
});

describe('start date range', () => {
  it('accepts both edges and refuses one day beyond', () => {
    const range = startDateRange('2027-06-15');
    expect(range).toEqual({ min: '2026-06-15', max: '2028-06-14' });
    expect(startDateProblem(range.min, '2027-06-15')).toBeNull();
    expect(startDateProblem(range.max, '2027-06-15')).toBeNull();
    expect(startDateProblem('2026-06-14', '2027-06-15')).toBe(
      'Choose a date within a year of today',
    );
    expect(startDateProblem('2028-06-15', '2027-06-15')).toBe(
      'Choose a date within a year of today',
    );
  });
});

describe('endDateProblem', () => {
  it('refuses an end date on one-time work', () => {
    expect(endDateProblem('2027-12-31', '2027-01-01', 'ONE_TIME')).toBe(
      'One-time work has no end date',
    );
    expect(endDateProblem(null, '2027-01-01', 'ONE_TIME')).toBeNull();
  });

  it('refuses an end before the first period ends and accepts the same day', () => {
    expect(endDateProblem('2027-01-30', '2027-01-01', 'MONTHLY')).toBe(
      'The end date must be after the first period ends',
    );
    expect(endDateProblem('2027-01-31', '2027-01-01', 'MONTHLY')).toBeNull();
    expect(endDateProblem('2028-01-01', '2027-01-01', 'MONTHLY')).toBeNull();
    expect(endDateProblem(null, '2027-01-01', 'MONTHLY')).toBeNull();
  });
});

describe('amountsFromSource', () => {
  it('takes net as total less VAT with no rounding drift', () => {
    const amounts = amountsFromSource({
      vatRate: '5.00',
      vatAmount: '0.15',
      total: '3.15',
    });
    expect(amounts.netAmount.toFixed(2)).toBe('3.00');
    expect(
      amounts.netAmount.plus(amounts.vatAmount).equals(amounts.amount),
    ).toBe(true);
    expect(amounts.vatRate).toBeInstanceOf(Prisma.Decimal);
  });

  it('keeps large figures exact', () => {
    const amounts = amountsFromSource({
      vatRate: '5.00',
      vatAmount: '49999999999.95',
      total: '1049999999998.95',
    });
    expect(amounts.netAmount.toFixed(2)).toBe('999999999999.00');
    expect(amounts.netAmount.plus(amounts.vatAmount).toFixed(2)).toBe(
      '1049999999998.95',
    );
  });
});

describe('proformaJoins', () => {
  const period = { currency: 'AED', amount: new Prisma.Decimal('1050.00') };
  const proforma = (
    over: Partial<{ status: string; currency: string; total: string }> = {},
  ) => ({
    status: over.status ?? 'SENT',
    currency: over.currency ?? 'AED',
    total: new Prisma.Decimal(over.total ?? '1050'),
  });

  it('joins a draft or sent proforma with the same figures', () => {
    expect(proformaJoins(proforma(), period)).toBe(true);
    expect(proformaJoins(proforma({ status: 'DRAFT' }), period)).toBe(true);
  });

  it('does not join another currency, another total, a cancelled one or none', () => {
    expect(proformaJoins(proforma({ currency: 'USD' }), period)).toBe(false);
    expect(proformaJoins(proforma({ total: '1000.00' }), period)).toBe(false);
    expect(proformaJoins(proforma({ status: 'CANCELLED' }), period)).toBe(
      false,
    );
    expect(proformaJoins(null, period)).toBe(false);
  });
});

describe('onboardingBlocker', () => {
  const open = {
    alreadySetUp: false,
    dealArchived: false,
    stageType: 'OPEN' as const,
    companyArchived: false,
    hasAcceptedQuotation: true,
    canViewContacts: true,
  };

  it('has no blocker when everything is in order', () => {
    expect(onboardingBlocker(open)).toBeNull();
  });

  it('names the reason, first match wins', () => {
    expect(onboardingBlocker({ ...open, alreadySetUp: true })).toBe(
      'ALREADY_SET_UP',
    );
    expect(onboardingBlocker({ ...open, dealArchived: true })).toBe(
      'DEAL_ARCHIVED',
    );
    expect(onboardingBlocker({ ...open, stageType: 'LOST' })).toBe('DEAL_LOST');
    expect(onboardingBlocker({ ...open, companyArchived: true })).toBe(
      'COMPANY_ARCHIVED',
    );
    expect(onboardingBlocker({ ...open, hasAcceptedQuotation: false })).toBe(
      'NO_ACCEPTED_QUOTATION',
    );
    expect(onboardingBlocker({ ...open, canViewContacts: false })).toBe(
      'NO_CONTACT_ACCESS',
    );
  });
});

describe('engagementActions', () => {
  const can = { edit: true, delete: true };

  it('allows change and cancel while waiting for the first payment', () => {
    expect(engagementActions(can, 'PENDING', false)).toEqual({
      edit: true,
      cancel: true,
    });
  });

  it('keeps change but not cancel once money has arrived', () => {
    expect(engagementActions(can, 'PENDING', true)).toEqual({
      edit: true,
      cancel: false,
    });
  });

  it('allows nothing after the setup left pending or without capability', () => {
    expect(engagementActions(can, 'ACTIVE', false)).toEqual({
      edit: false,
      cancel: false,
    });
    expect(
      engagementActions({ edit: false, delete: false }, 'PENDING', false),
    ).toEqual({ edit: false, cancel: false });
  });
});
