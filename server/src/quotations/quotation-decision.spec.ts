/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { acceptWithin, type DecisionPorts } from './quotation-decision';

const ROW = { id: 'q1', companyId: 'c1', dealId: 'd1' };
const NOW = new Date('2026-12-21T10:00:00.000Z');
const FIGURES = {
  billingInterval: 'MONTHLY',
  currency: 'AED',
  vatRate: '5.00',
  vatAmount: '50.00',
  total: '1050.00',
};

function setup(count = 1) {
  const calls: string[] = [];
  const tx = {
    quotation: {
      updateMany: jest.fn(() => {
        calls.push('update');
        return Promise.resolve({ count });
      }),
      findFirst: jest.fn(() => Promise.resolve(FIGURES)),
    },
    quotationSignature: {
      create: jest.fn(() => {
        calls.push('signature');
        return Promise.resolve({ id: 's1' });
      }),
    },
  };
  const ports = {
    deals: {
      moveToAwaitingPayment: jest.fn(() => {
        calls.push('move');
        return Promise.resolve();
      }),
      followAcceptedQuotation: jest.fn(() => Promise.resolve()),
    },
    audit: {
      record: jest.fn(() => {
        calls.push('audit');
        return Promise.resolve();
      }),
    },
    notifications: {
      create: jest.fn(() => {
        calls.push('notify');
        return Promise.resolve(true);
      }),
    },
  };
  return { tx, ports, calls };
}

const SIGNATURE = {
  linkId: 'l1',
  signerName: 'Sara Khan',
  signerJobTitle: null,
  strokes: [[1, 2, 50, 60]],
  statement: 'I accept',
  ipAddress: '203.0.113.7',
  userAgent: 'agent',
  pdfSha256: 'a'.repeat(64),
  htmlSha256: 'b'.repeat(64),
};

const asTx = (tx: unknown): never => tx as never;
const asPorts = (ports: unknown): DecisionPorts => ports as DecisionPorts;

describe('acceptWithin', () => {
  it('writes a staff acceptance with the staff columns and the staff as actor', async () => {
    const { tx, ports } = setup();
    const done = await acceptWithin(asTx(tx), asPorts(ports), {
      row: ROW,
      now: NOW,
      by: { via: 'STAFF', actor: { companyId: 'c1', id: 'u1' }, note: 'ok' },
    });
    expect(done).toBe(true);
    expect(tx.quotation.updateMany).toHaveBeenCalledWith({
      where: { id: 'q1', companyId: 'c1', status: 'SENT' },
      data: {
        status: 'ACCEPTED',
        decidedAt: NOW,
        decidedVia: 'STAFF',
        decidedById: 'u1',
        decisionNote: 'ok',
      },
    });
    expect(tx.quotationSignature.create).not.toHaveBeenCalled();
    expect(ports.deals.moveToAwaitingPayment).toHaveBeenCalledWith(
      tx,
      'c1',
      'u1',
      'd1',
    );
    // The deal's billing follows the accepted quotation (plan 22, 5.13).
    expect(ports.deals.followAcceptedQuotation).toHaveBeenCalledWith(
      tx,
      'c1',
      'u1',
      'd1',
      FIGURES,
    );
    expect(ports.audit.record).toHaveBeenCalledWith(
      tx,
      { companyId: 'c1', id: 'u1' },
      [
        {
          action: 'quotation.accepted',
          entityId: 'q1',
          after: { note: 'ok', via: 'STAFF' },
        },
      ],
    );
    expect(ports.notifications.create).not.toHaveBeenCalled();
  });

  it('writes an online acceptance with no user, a signature and the notices', async () => {
    const { tx, ports, calls } = setup();
    const done = await acceptWithin(asTx(tx), asPorts(ports), {
      row: ROW,
      now: NOW,
      by: {
        via: 'ONLINE',
        signature: SIGNATURE,
        notices: [
          {
            userId: 'owner',
            title: 'QT-1 v1 was accepted online',
            body: 'Deal, AED 100.00',
            link: '/quotations/q1',
            dedupeKey: 'quotation-accepted:q1',
          },
        ],
      },
    });
    expect(done).toBe(true);
    expect(tx.quotation.updateMany).toHaveBeenCalledWith({
      where: { id: 'q1', companyId: 'c1', status: 'SENT' },
      data: {
        status: 'ACCEPTED',
        decidedAt: NOW,
        decidedVia: 'ONLINE',
        decidedById: null,
        decisionNote: null,
      },
    });
    expect(tx.quotationSignature.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId: 'c1',
        quotationId: 'q1',
        linkId: 'l1',
        signerName: 'Sara Khan',
        signedAt: NOW,
        pdfSha256: 'a'.repeat(64),
      }),
      select: { id: true },
    });
    // The client moved the deal: no user is named.
    expect(ports.deals.moveToAwaitingPayment).toHaveBeenCalledWith(
      tx,
      'c1',
      null,
      'd1',
    );
    expect(ports.audit.record).toHaveBeenCalledWith(
      tx,
      { companyId: 'c1', id: null },
      [
        {
          action: 'quotation.accepted',
          entityId: 'q1',
          after: { note: null, via: 'ONLINE' },
        },
      ],
    );
    expect(ports.notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 'c1',
        userId: 'owner',
        kind: 'QUOTATION_ACCEPTED',
        dedupeKey: 'quotation-accepted:q1',
      }),
      tx,
    );
    expect(calls).toEqual(['update', 'signature', 'move', 'audit', 'notify']);
  });

  it('writes nothing more when the row was no longer SENT', async () => {
    const { tx, ports } = setup(0);
    const done = await acceptWithin(asTx(tx), asPorts(ports), {
      row: ROW,
      now: NOW,
      by: { via: 'ONLINE', signature: SIGNATURE, notices: [] },
    });
    expect(done).toBe(false);
    expect(tx.quotationSignature.create).not.toHaveBeenCalled();
    expect(ports.deals.moveToAwaitingPayment).not.toHaveBeenCalled();
    expect(ports.audit.record).not.toHaveBeenCalled();
  });
});
