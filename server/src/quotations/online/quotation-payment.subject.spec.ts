/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
import { Prisma } from '../../generated/prisma/client';
import { QuotationPaymentSubject } from './quotation-payment.subject';

const payment = {
  id: 'p1',
  companyId: 'c1',
  subjectId: 'q1',
  testMode: false,
  amount: new Prisma.Decimal('100.00'),
  currency: 'AED',
  receivedAmount: new Prisma.Decimal('100.00'),
  receivedCurrency: 'AED',
  issue: null,
  paidAt: new Date(),
};

function build(recipientFor: jest.Mock) {
  const tx: any = {
    quotation: {
      findFirst: jest.fn(() =>
        Promise.resolve({
          number: 'QT-1',
          version: 1,
          sentBy: { id: 'u2' },
          deal: { title: 'Deal', ownerId: 'u1' },
        }),
      ),
    },
  };
  const audit = { record: jest.fn(() => Promise.resolve()) };
  const notifications = { create: jest.fn(() => Promise.resolve(true)) };
  const subject = new QuotationPaymentSubject(
    { register: jest.fn() } as any,
    {} as any,
    audit as any,
    notifications as any,
    { recipientFor } as any,
  );
  return { subject, tx, audit, notifications };
}

describe('QuotationPaymentSubject.paid', () => {
  it('reads recipients inside the settling transaction', async () => {
    const recipientFor = jest.fn(() => Promise.resolve(null));
    const h = build(recipientFor);
    await h.subject.paid(h.tx, payment);
    expect(recipientFor).toHaveBeenCalledWith('c1', 'u1', h.tx);
    expect(recipientFor).toHaveBeenCalledWith('c1', 'u2', h.tx);
    expect(h.audit.record).toHaveBeenCalledTimes(1);
  });

  it('a failed lookup fails the transaction, so the payment is retried and no notice is lost', async () => {
    const h = build(jest.fn(() => Promise.reject(new Error('db'))));
    await expect(h.subject.paid(h.tx, payment)).rejects.toThrow('db');
    expect(h.notifications.create).not.toHaveBeenCalled();
  });
});
