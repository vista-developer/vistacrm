import {
  clientBlock,
  laterDay,
  phaseOf,
  staffLine,
  staffTitle,
} from './payment-reminder-text';

const base = {
  phase: 'BEFORE' as const,
  proformaNumber: 'PF-1',
  period: '1 Jan to 31 Jan 2027',
  dueDay: '2027-01-12',
  outstanding: '100.00',
  total: '100.00',
  paidAmount: '0.00',
  currency: 'AED',
  link: 'https://x.example/p/t',
  canPay: false,
  bank: null,
};

describe('payment reminder text', () => {
  it('titles due, overdue and mixed groups', () => {
    expect(staffTitle(['TODAY', 'TODAY'])).toBe('2 payments due today');
    expect(staffTitle(['OVERDUE'])).toBe('1 payment overdue');
    expect(staffTitle(['TODAY', 'OVERDUE', 'OVERDUE'])).toBe(
      '3 payments: 1 due today, 2 overdue',
    );
  });

  it('names the owner only for managers and admins and counts late days', () => {
    const input = {
      company: 'Acme',
      period: 'One-time',
      outstanding: '50.00',
      currency: 'AED',
      dueDay: '2027-01-12',
      daysLate: 1,
    };
    expect(staffLine({ ...input, ownerName: 'Sam' })).toMatch(
      /^Sam: Acme .*\(1 day late\)$/,
    );
    expect(staffLine({ ...input, ownerName: null, daysLate: 0 })).toMatch(
      /^Acme /,
    );
  });

  it('uses the later of the cycle and proforma due dates', () => {
    expect(laterDay('2027-01-10', '2027-01-15')).toBe('2027-01-15');
    expect(laterDay('2027-01-10', null)).toBe('2027-01-10');
    expect(laterDay('2027-01-10', '2027-01-05')).toBe('2027-01-10');
  });

  it('finds the phase', () => {
    expect(phaseOf('2027-01-12', '2027-01-11')).toBe('BEFORE');
    expect(phaseOf('2027-01-12', '2027-01-12')).toBe('TODAY');
    expect(phaseOf('2027-01-12', '2027-01-13')).toBe('OVERDUE');
  });

  it('builds client blocks for due, overdue and part paid, with or without bank', () => {
    expect(clientBlock(base).kind).toBe('DUE');
    expect(clientBlock(base).total).toBeNull();
    expect(clientBlock(base).bank).toBeNull();
    expect(clientBlock({ ...base, phase: 'OVERDUE' }).kind).toBe('OVERDUE');
    const part = clientBlock({
      ...base,
      outstanding: '40.00',
      paidAmount: '60.00',
    });
    expect(part.amount).toContain('40');
    expect(part.total).toContain('100');
  });
});
