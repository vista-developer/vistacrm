/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return */
import { Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { OnlinePaymentReconcileService } from './online-payment-reconcile.service';
import type { PaymentRow } from './online-payments.types';

beforeAll(() => Logger.overrideLogger(false));

const DAY = 86_400_000;

function row(extra: Partial<PaymentRow> = {}): PaymentRow {
  return {
    id: 'p1',
    companyId: 'c1',
    quotationId: null,
    proformaId: 'p1',
    status: 'PROCESSING',
    livemode: false,
    amount: new Prisma.Decimal('100.00'),
    currency: 'AED',
    expiresAt: new Date(),
    providerSessionId: 'cs_1',
    providerPaymentId: null,
    receivedAmount: null,
    receivedCurrency: null,
    paidAt: null,
    issue: null,
    createdAt: new Date(Date.now() - 20 * DAY),
    ...extra,
  };
}

function build(rows: PaymentRow[], reconcile: jest.Mock) {
  const updateMany = jest.fn<Promise<{ count: number }>, [any]>(() =>
    Promise.resolve({ count: 1 }),
  );
  const prisma = {
    onlinePayment: {
      findMany: jest.fn(() => Promise.resolve(rows)),
      updateMany,
    },
  };
  const service = new OnlinePaymentReconcileService(
    prisma as any,
    { reconcileRow: reconcile } as any,
    { mode: 'TEST' } as any,
  );
  return { service, updateMany };
}

const gaveUp = (updateMany: jest.Mock): boolean =>
  updateMany.mock.calls.some(([arg]: any[]) => arg?.data?.status === 'FAILED');

describe('OnlinePaymentReconcileService give-up rule', () => {
  it('asks the provider first, then gives up a PROCESSING row older than 14 days that is still PROCESSING', async () => {
    const order: string[] = [];
    const reconcile = jest.fn(() => {
      order.push('ask');
      return Promise.resolve();
    });
    const h = build([row()], reconcile);
    h.updateMany.mockImplementation((arg: any) => {
      if (arg?.data?.status === 'FAILED') order.push('give up');
      return Promise.resolve({ count: 1 });
    });
    await h.service.tick();
    expect(order).toEqual(['ask', 'give up']);
  });

  it('does not give up on a tick where asking failed', async () => {
    const reconcile = jest.fn(() => Promise.reject(new Error('timeout')));
    const h = build([row()], reconcile);
    await h.service.tick();
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(gaveUp(h.updateMany)).toBe(false);
  });

  it('does not give up a young PROCESSING row', async () => {
    const h = build(
      [row({ createdAt: new Date(Date.now() - DAY) })],
      jest.fn(() => Promise.resolve()),
    );
    await h.service.tick();
    expect(gaveUp(h.updateMany)).toBe(false);
  });

  it('never gives up an OPEN row, old or not', async () => {
    const h = build(
      [row({ status: 'OPEN' })],
      jest.fn(() => Promise.resolve()),
    );
    await h.service.tick();
    expect(gaveUp(h.updateMany)).toBe(false);
  });
});
