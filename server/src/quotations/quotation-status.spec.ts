import { ConflictException } from '@nestjs/common';
import {
  assertCanCreate,
  assertCanDecide,
  assertCanEdit,
  assertCanRevise,
  assertCanSend,
  quotationActions,
  type QuotationFacts,
} from './quotation-status';
import { leaseActive } from '../sales-documents/lease';

const TODAY = '2026-12-19';
const ALL = { create: true, edit: true, delete: true, send: true };

function facts(extra: Partial<QuotationFacts> = {}): QuotationFacts {
  return {
    status: 'DRAFT',
    version: 1,
    latestVersion: 1,
    validUntil: '2027-01-18',
    sending: false,
    itemCount: 1,
    deal: { archived: false, stageType: 'OPEN' },
    acceptedVersion: null,
    draftVersion: 1,
    hasHtml: true,
    decidedVia: null,
    ...extra,
  };
}

function refused(action: () => void): string | null {
  try {
    action();
  } catch (error) {
    if (error instanceof ConflictException) return error.message;
    throw error;
  }
  return null;
}

describe('quotation state rules', () => {
  it('lets a draft be edited, sent and deleted', () => {
    expect(refused(() => assertCanEdit(facts()))).toBeNull();
    expect(refused(() => assertCanSend(facts(), TODAY))).toBeNull();
    const actions = quotationActions(facts(), ALL, TODAY);
    expect(actions).toMatchObject({ edit: true, delete: true, send: true });
    expect(actions.markSent).toBe(true);
    expect(actions.revise).toBe(false);
  });

  it('freezes a sent quotation', () => {
    const sent = facts({ status: 'SENT', draftVersion: null });
    expect(refused(() => assertCanEdit(sent))).not.toBeNull();
    expect(quotationActions(sent, ALL, TODAY)).toMatchObject({
      edit: false,
      delete: false,
      markSent: false,
      accept: true,
      reject: true,
      revise: true,
    });
  });

  it('refuses edits while a send is in progress', () => {
    expect(
      refused(() => assertCanEdit(facts({ sending: true }))),
    ).not.toBeNull();
    expect(quotationActions(facts({ sending: true }), ALL, TODAY).send).toBe(
      false,
    );
  });

  it('refuses send and accept after the valid-until day', () => {
    const late = facts({ status: 'SENT', validUntil: '2026-12-18' });
    expect(refused(() => assertCanSend(late, TODAY))).not.toBeNull();
    expect(
      refused(() => assertCanDecide(late, 'ACCEPTED', TODAY)),
    ).not.toBeNull();
    expect(refused(() => assertCanDecide(late, 'REJECTED', TODAY))).toBeNull();
  });

  it('allows the valid-until day itself', () => {
    expect(
      refused(() => assertCanSend(facts({ validUntil: TODAY }), TODAY)),
    ).toBeNull();
  });

  it('refuses a second accepted version', () => {
    const other = facts({ status: 'SENT', acceptedVersion: 1 });
    expect(
      refused(() => assertCanDecide(other, 'ACCEPTED', TODAY)),
    ).not.toBeNull();
  });

  it('refuses work on a closed or archived deal', () => {
    const won = facts({ deal: { archived: false, stageType: 'WON' } });
    const archived = facts({ deal: { archived: true, stageType: 'OPEN' } });
    expect(refused(() => assertCanSend(won, TODAY))).not.toBeNull();
    expect(refused(() => assertCanEdit(archived))).not.toBeNull();
    expect(refused(() => assertCanCreate(won.deal, 0))).not.toBeNull();
    expect(refused(() => assertCanCreate(archived.deal, 0))).not.toBeNull();
  });

  it('creates only when the deal has no version yet', () => {
    const open = { archived: false, stageType: 'OPEN' as const };
    expect(refused(() => assertCanCreate(open, 0))).toBeNull();
    expect(refused(() => assertCanCreate(open, 1))).not.toBeNull();
  });

  it('revises only the latest sent, rejected or expired version', () => {
    const sent = facts({ status: 'SENT', draftVersion: null });
    expect(refused(() => assertCanRevise(sent))).toBeNull();
    expect(
      refused(() => assertCanRevise(facts({ status: 'ACCEPTED' }))),
    ).not.toBeNull();
    expect(
      refused(() => assertCanRevise({ ...sent, version: 1, latestVersion: 2 })),
    ).not.toBeNull();
    expect(
      refused(() => assertCanRevise({ ...sent, draftVersion: 2 })),
    ).not.toBeNull();
  });

  it('reads a lease as held for five minutes', () => {
    const now = new Date('2026-12-19T10:00:00Z');
    expect(leaseActive(null, now)).toBe(false);
    expect(leaseActive(new Date('2026-12-19T09:58:00Z'), now)).toBe(true);
    expect(leaseActive(new Date('2026-12-19T09:50:00Z'), now)).toBe(false);
  });

  it('hides write actions without the permission', () => {
    const none = { create: false, edit: false, delete: false, send: false };
    expect(quotationActions(facts(), none, TODAY)).toMatchObject({
      edit: false,
      delete: false,
      send: false,
      download: true,
    });
  });
});

describe('togglePayment (plan 19b part B)', () => {
  const sentFacts = facts({ status: 'SENT', hasHtml: true });

  it('needs the link action, an active link and the gateway on', () => {
    expect(
      quotationActions(sentFacts, ALL, TODAY, {
        gateway: 'TEST',
        hasLink: true,
      }).togglePayment,
    ).toBe(true);
    expect(
      quotationActions(sentFacts, ALL, TODAY, {
        gateway: 'OFF',
        hasLink: true,
      }).togglePayment,
    ).toBe(false);
    expect(
      quotationActions(sentFacts, ALL, TODAY, {
        gateway: 'LIVE',
        hasLink: false,
      }).togglePayment,
    ).toBe(false);
    expect(quotationActions(sentFacts, ALL, TODAY).togglePayment).toBe(false);
  });

  it('is off without the send permission', () => {
    expect(
      quotationActions(sentFacts, { ...ALL, send: false }, TODAY, {
        gateway: 'TEST',
        hasLink: true,
      }).togglePayment,
    ).toBe(false);
  });
});
