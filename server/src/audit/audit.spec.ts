import { diffFields, diffRole, snapshotPermission } from './audit-diff';
import { collectHistoryRefs, toHistoryItems } from './audit-history';
import { buildAuditRows } from './audit.service';
import {
  ACTION_ENTITY,
  AUDIT_FIELD_ALLOW_LIST,
  RECORD_HISTORY_ACTIONS,
  type AuditAction,
} from './audit.types';

describe('audit values', () => {
  it('ignores equivalent tags and unlisted fields, and records removals', () => {
    const previous = {
      tags: ['Finance', 'VAT'],
      phone: '+97145550101',
      normalizedName: 'one',
    };
    const next = {
      tags: ['VAT', 'Finance'],
      phone: null,
      normalizedName: 'two',
    };
    expect(
      diffFields(
        AUDIT_FIELD_ALLOW_LIST['account.updated'] ?? [],
        previous,
        next,
      ),
    ).toEqual({
      before: { phone: '+97145550101' },
      after: { phone: null },
    });
    expect(
      diffFields(
        AUDIT_FIELD_ALLOW_LIST['contact.updated'] ?? [],
        { email: null },
        { email: '', passwordHash: 'discard' },
      ),
    ).toBeNull();
  });

  it('records only changed role permission modules', () => {
    const base = {
      scope: 'OWN',
      view: true,
      create: false,
      edit: false,
      delete: false,
      assign: false,
      import: false,
      export: false,
      send: false,
      configure: false,
    };
    const accounts = snapshotPermission({ ...base, module: 'ACCOUNTS' });
    const contacts = snapshotPermission({ ...base, module: 'CONTACTS' });
    const changed = { ...contacts, edit: true };
    const previous = {
      name: 'Staff',
      description: null,
      permissions: [accounts, contacts],
    };
    expect(
      diffRole(previous, { ...previous, permissions: [contacts, accounts] }),
    ).toBeNull();
    expect(
      diffRole(previous, { ...previous, permissions: [accounts, changed] }),
    ).toEqual({
      before: { permissions: [contacts] },
      after: { permissions: [changed] },
    });
  });

  it('maps all actions to their entity and drops disallowed payload keys', () => {
    const actions = Object.keys(ACTION_ENTITY) as AuditAction[];
    for (const action of actions) {
      const prefix = action.split('.')[0].toUpperCase();
      const entity =
        prefix === 'LEADSOURCE'
          ? 'LEAD_SOURCE'
          : prefix === 'PIPELINESTAGE'
            ? 'PIPELINE_STAGE'
            : prefix;
      expect(ACTION_ENTITY[action]).toBe(entity);
    }
    expect(
      buildAuditRows({ id: 'actor', companyId: 'tenant' }, [
        {
          action: 'user.updated',
          entityId: 'user',
          before: { name: 'Old', passwordHash: 'discard' },
          after: { name: 'New', passwordHash: 'discard' },
        },
      ]),
    ).toEqual([
      {
        actorId: 'actor',
        companyId: 'tenant',
        entity: 'USER',
        entityId: 'user',
        action: 'user.updated',
        before: { name: 'Old' },
        after: { name: 'New' },
      },
    ]);
  });

  it('drops forbidden keys for actions without an allow-list too', () => {
    const entry = {
      action: 'tag.created',
      entityId: 'tag',
      after: { name: 'VAT', color: null, resetToken: 'discard' },
    } as unknown as Parameters<typeof buildAuditRows>[1][number];
    expect(
      buildAuditRows({ id: 'actor', companyId: 'tenant' }, [entry]),
    ).toEqual([
      {
        actorId: 'actor',
        companyId: 'tenant',
        entity: 'TAG',
        entityId: 'tag',
        action: 'tag.created',
        after: { name: 'VAT', color: null },
      },
    ]);
  });

  it('resolves lead sources in history without exposing their ids', () => {
    const [item] = toHistoryItems(
      [
        {
          id: 'log',
          action: 'lead.updated',
          createdAt: new Date(0),
          actorId: null,
          before: { sourceId: 'old' },
          after: { sourceId: 'active' },
        },
      ],
      new Map(),
      new Map(),
      new Map([['active', 'Meta Ads']]),
    );
    expect(item.changes).toEqual([
      { field: 'sourceId', from: 'Deleted source', to: 'Meta Ads' },
    ]);
  });

  it('returns neither the name nor the ID of a hidden company in record history', () => {
    const [item] = toHistoryItems(
      [
        {
          id: 'log',
          action: 'contact.updated',
          createdAt: new Date(0),
          actorId: null,
          before: { accountId: 'hidden' },
          after: { accountId: 'seen', unknown: 'ignored' },
        },
      ],
      new Map(),
      new Map([['seen', 'Visible Company']]),
    );
    expect(item.changes).toEqual([
      {
        field: 'accountId',
        from: null,
        to: 'Visible Company',
        fromHidden: true,
      },
    ]);
  });

  it('keeps amount, period, currency and date of a deal in a history entry', () => {
    const fields = AUDIT_FIELD_ALLOW_LIST['deal.updated'] ?? [];
    expect(
      diffFields(
        fields,
        {
          amount: '1000.00',
          currency: 'AED',
          billingInterval: 'ONE_TIME',
          expectedCloseDate: '2027-01-31',
          stage: 'Proposal',
          title: 'Audit',
        },
        {
          amount: '1000.50',
          currency: 'USD',
          billingInterval: 'MONTHLY',
          expectedCloseDate: null,
          stage: 'Negotiation',
          title: 'Audit',
          closedAt: '2027-01-01',
        },
      ),
    ).toEqual({
      before: {
        amount: '1000.00',
        currency: 'AED',
        billingInterval: 'ONE_TIME',
        expectedCloseDate: '2027-01-31',
        stage: 'Proposal',
      },
      after: {
        amount: '1000.50',
        currency: 'USD',
        billingInterval: 'MONTHLY',
        expectedCloseDate: null,
        stage: 'Negotiation',
      },
    });
    // A number or a Decimal would be lost, so callers convert first.
    expect(diffFields(fields, { amount: '1.00' }, { amount: 1 })).toEqual({
      before: { amount: '1.00' },
      after: { amount: null },
    });
  });

  it('returns neither the name nor the ID of a hidden contact in deal history', () => {
    const [item] = toHistoryItems(
      [
        {
          id: 'log',
          action: 'deal.updated',
          createdAt: new Date(0),
          actorId: null,
          before: { primaryContactId: 'hidden' },
          after: { primaryContactId: 'seen', stage: 'Negotiation' },
        },
      ],
      new Map(),
      new Map(),
      new Map(),
      new Map([['seen', 'Visible Person']]),
    );
    expect(item.changes).toEqual([
      {
        field: 'primaryContactId',
        from: null,
        to: 'Visible Person',
        fromHidden: true,
      },
      { field: 'stage', from: null, to: 'Negotiation' },
    ]);
  });

  it('collects contact ids of deal history for resolving', () => {
    const refs = collectHistoryRefs([
      {
        id: 'log',
        action: 'deal.updated',
        createdAt: new Date(0),
        actorId: 'actor',
        before: { primaryContactId: 'a', accountId: 'x' },
        after: { primaryContactId: 'b' },
      },
    ]);
    expect(refs).toMatchObject({
      contactIds: ['a', 'b'],
      accountIds: ['x'],
      userIds: ['actor'],
    });
  });

  it('writes deal and setting actions under their entity and keeps only listed setting fields', () => {
    expect(ACTION_ENTITY['deal.updated']).toBe('DEAL');
    expect(ACTION_ENTITY['setting.updated']).toBe('SETTING');
    expect(
      buildAuditRows({ id: 'actor', companyId: 'tenant' }, [
        {
          action: 'setting.updated',
          entityId: 's',
          before: { defaultCurrency: 'AED', activeCurrencies: ['AED'] },
          after: {
            defaultCurrency: 'USD',
            activeCurrencies: ['AED', 'USD'],
            other: 'dropped',
          },
        },
      ]),
    ).toEqual([
      {
        actorId: 'actor',
        companyId: 'tenant',
        entity: 'SETTING',
        entityId: 's',
        action: 'setting.updated',
        before: { defaultCurrency: 'AED', activeCurrencies: ['AED'] },
        after: { defaultCurrency: 'USD', activeCurrencies: ['AED', 'USD'] },
      },
    ]);
  });
});

describe('undone conversion in audit', () => {
  it('shows in lead History with kinds only, never names or ids', () => {
    const items = toHistoryItems(
      [
        {
          id: 'log',
          action: 'lead.conversion_undone',
          createdAt: new Date(0),
          actorId: null,
          before: { accountId: 'a1', contactId: 'c1', dealId: 'd1' },
          after: { deleted: ['DEAL', 'ACCOUNT', 'OTHER'] },
        },
        {
          id: 'log2',
          action: 'lead.converted',
          createdAt: new Date(0),
          actorId: null,
          before: null,
          after: { accountId: 'a1', contactId: 'c1' },
        },
      ],
      new Map(),
      new Map(),
    );
    expect(items[0]).toMatchObject({
      action: 'CONVERSION_UNDONE',
      deletedKinds: ['DEAL', 'ACCOUNT'],
      changes: [],
    });
    expect(JSON.stringify(items[0])).not.toMatch(/a1|c1|d1/);
    expect(items[1]).toMatchObject({ action: 'CONVERTED', deletedKinds: [] });
    expect(RECORD_HISTORY_ACTIONS.LEAD).toContain('lead.conversion_undone');
  });

  it('keeps deletions out of record History and maps them to their entity', () => {
    for (const action of [
      'account.deleted',
      'contact.deleted',
      'deal.deleted',
    ] as const) {
      for (const entity of ['ACCOUNT', 'CONTACT', 'DEAL', 'LEAD'] as const) {
        expect(RECORD_HISTORY_ACTIONS[entity]).not.toContain(action);
      }
    }
    expect(ACTION_ENTITY['lead.conversion_undone']).toBe('LEAD');
    expect(ACTION_ENTITY['contact.deleted']).toBe('CONTACT');
  });

  it('writes a contact.deleted row with a name and no email or phone', () => {
    const [row] = buildAuditRows({ companyId: 'c', id: 'u' }, [
      {
        action: 'contact.deleted',
        entityId: 'contact',
        before: { name: 'Asha Shah', ownerId: 'o', leadId: 'l' },
      },
    ]);
    expect(row).toMatchObject({
      action: 'contact.deleted',
      entity: 'CONTACT',
      entityId: 'contact',
      before: { name: 'Asha Shah', ownerId: 'o', leadId: 'l' },
    });
    expect(JSON.stringify(row)).not.toMatch(/email|phone/i);
  });
});
