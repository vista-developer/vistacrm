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
            : prefix === 'FOLLOWUP'
              ? 'FOLLOW_UP'
              : prefix === 'REMINDERRULE'
                ? 'REMINDER_RULE'
                : prefix === 'SERVICEPACKAGE'
                  ? 'SERVICE_PACKAGE'
                  : prefix === 'QUOTATIONTEMPLATE'
                    ? 'QUOTATION_TEMPLATE'
                    : prefix === 'BRANDIMAGE'
                      ? 'BRAND_IMAGE'
                      : prefix === 'CLIENTSERVICE'
                        ? 'CLIENT_SERVICE'
                        : prefix === 'SERVICECYCLE'
                          ? 'SERVICE_CYCLE'
                          : prefix === 'TAXINVOICE'
                            ? 'TAX_INVOICE'
                            : prefix === 'DATAEXPORT'
                              ? 'DATA_EXPORT'
                              : prefix === 'IMPORTJOB'
                                ? 'IMPORT_JOB'
                                : prefix === 'METACONNECTION'
                                  ? 'META_CONNECTION'
                                  : prefix === 'METAPAGE'
                                    ? 'META_PAGE'
                                    : prefix === 'METAFORM'
                                      ? 'META_FORM'
                                      : prefix === 'METALEADEVENT'
                                        ? 'META_LEAD_EVENT'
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

describe('activity actions in audit', () => {
  const entities = [
    ['lead', 'LEAD'],
    ['account', 'ACCOUNT'],
    ['contact', 'CONTACT'],
    ['deal', 'DEAL'],
  ] as const;

  it('maps the eight actions to their entity and lists them in that record', () => {
    for (const [prefix, entity] of entities) {
      for (const verb of ['activity_edited', 'activity_deleted'] as const) {
        const action = `${prefix}.${verb}` as AuditAction;
        expect(ACTION_ENTITY[action]).toBe(entity);
        expect(RECORD_HISTORY_ACTIONS[entity]).toContain(action);
      }
    }
  });

  it('writes ids and the type only, never text or a subject', () => {
    const [edited, deleted] = buildAuditRows({ companyId: 'c', id: 'u' }, [
      {
        action: 'deal.activity_edited',
        entityId: 'deal',
        after: { activityId: 'a1', authorId: 'u', type: 'CALL' },
      },
      {
        action: 'contact.activity_deleted',
        entityId: 'contact',
        before: { activityId: 'a2', authorId: 'u2', type: 'EMAIL' },
      },
    ]);
    expect(edited).toMatchObject({
      entity: 'DEAL',
      entityId: 'deal',
      after: { activityId: 'a1', authorId: 'u', type: 'CALL' },
    });
    expect(deleted).toMatchObject({
      entity: 'CONTACT',
      before: { activityId: 'a2', authorId: 'u2', type: 'EMAIL' },
    });
    expect(Object.keys(edited?.after ?? {}).sort()).toEqual([
      'activityId',
      'authorId',
      'type',
    ]);
  });

  it('shows the new rows as an edited or deleted activity with its type', () => {
    const items = toHistoryItems(
      [
        {
          id: 'one',
          action: 'deal.activity_edited',
          createdAt: new Date(0),
          actorId: null,
          before: null,
          after: { activityId: 'a1', authorId: 'u', type: 'MEETING' },
        },
        {
          id: 'two',
          action: 'account.activity_deleted',
          createdAt: new Date(0),
          actorId: null,
          before: { activityId: 'a2', authorId: 'u', type: 'EMAIL' },
          after: null,
        },
        {
          id: 'bad',
          action: 'contact.activity_edited',
          createdAt: new Date(0),
          actorId: null,
          before: null,
          after: { type: 'SOMETHING' },
        },
      ],
      new Map(),
      new Map(),
    );
    expect(items[0]).toMatchObject({
      action: 'ACTIVITY_EDITED',
      activityType: 'MEETING',
    });
    expect(items[1]).toMatchObject({
      action: 'ACTIVITY_DELETED',
      activityType: 'EMAIL',
    });
    expect(items[2]).toMatchObject({
      action: 'ACTIVITY_EDITED',
      activityType: null,
    });
    expect(JSON.stringify(items)).not.toMatch(/a1|a2/);
  });

  it('shows stored lead.note_* rows as a note', () => {
    const items = toHistoryItems(
      [
        {
          id: 'old1',
          action: 'lead.note_edited',
          createdAt: new Date(0),
          actorId: null,
          before: null,
          after: { noteId: 'n1', authorId: 'u' },
        },
        {
          id: 'old2',
          action: 'lead.note_deleted',
          createdAt: new Date(0),
          actorId: null,
          before: { noteId: 'n2', authorId: 'u' },
          after: null,
        },
        {
          id: 'created',
          action: 'lead.created',
          createdAt: new Date(0),
          actorId: null,
          before: null,
          after: { ownerId: 'o' },
        },
      ],
      new Map(),
      new Map(),
    );
    expect(items[0]).toMatchObject({
      action: 'ACTIVITY_EDITED',
      activityType: 'NOTE',
    });
    expect(items[1]).toMatchObject({
      action: 'ACTIVITY_DELETED',
      activityType: 'NOTE',
    });
    expect(items[2]).toMatchObject({ action: 'CREATED', activityType: null });
    expect(RECORD_HISTORY_ACTIONS.LEAD).toContain('lead.note_edited');
    expect(RECORD_HISTORY_ACTIONS.LEAD).toContain('lead.note_deleted');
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

describe('follow-up actions in audit (plan 15, 5.8)', () => {
  const actor = { id: 'actor', companyId: 'tenant' };

  it('maps the follow-up actions to FOLLOW_UP and the plan actions to LEAD', () => {
    for (const action of [
      'followup.updated',
      'followup.reassigned',
      'followup.completed',
      'followup.cancelled',
      'followup.reopened',
      'followup.deleted',
    ] as const) {
      expect(ACTION_ENTITY[action]).toBe('FOLLOW_UP');
    }
    expect(ACTION_ENTITY['lead.follow_ups_started']).toBe('LEAD');
    expect(ACTION_ENTITY['lead.follow_ups_stopped']).toBe('LEAD');
  });

  it('keeps the plan actions out of the Activity tab', () => {
    const shown = RECORD_HISTORY_ACTIONS.LEAD;
    expect(shown).not.toContain('lead.follow_ups_started');
    expect(shown).not.toContain('lead.follow_ups_stopped');
  });

  it('records only type, dueAt and allDay of an edit, never a title', () => {
    const [row] = buildAuditRows(actor, [
      {
        action: 'followup.updated',
        entityId: 'f',
        before: { type: 'CALL', dueAt: 'a', title: 'Secret' },
        after: { type: 'EMAIL', dueAt: 'b', title: 'Also secret' },
      },
    ]);
    expect(row?.before).toEqual({ type: 'CALL', dueAt: 'a' });
    expect(row?.after).toEqual({ type: 'EMAIL', dueAt: 'b' });
  });

  it('writes no row when only the title changed', () => {
    expect(
      buildAuditRows(actor, [
        {
          action: 'followup.updated',
          entityId: 'f',
          before: { title: 'a' },
          after: { title: 'b' },
        },
      ]),
    ).toEqual([]);
  });

  it('writes ids and codes for the other actions', () => {
    const rows = buildAuditRows(actor, [
      {
        action: 'followup.reassigned',
        entityId: 'f',
        before: { assigneeId: 'a' },
        after: { assigneeId: 'b', via: 'RECORD' },
      },
      { action: 'followup.completed', entityId: 'f', after: { outcome: null } },
      { action: 'followup.cancelled', entityId: 'f' },
      {
        action: 'followup.deleted',
        entityId: 'f',
        before: {
          type: 'CALL',
          assigneeId: 'a',
          createdById: null,
          status: 'OPEN',
        },
      },
      {
        action: 'lead.follow_ups_started',
        entityId: 'l',
        after: { planId: 'p', steps: 5, reason: 'STATUS' },
      },
      {
        action: 'lead.follow_ups_stopped',
        entityId: 'l',
        before: { planId: 'p', left: 3 },
        after: { reason: 'BACK_TO_NEW' },
      },
    ]);
    expect(rows.map((row) => row.action)).toEqual([
      'followup.reassigned',
      'followup.completed',
      'followup.cancelled',
      'followup.deleted',
      'lead.follow_ups_started',
      'lead.follow_ups_stopped',
    ]);
    expect(rows[2]?.before).toBeUndefined();
    expect(rows[4]?.after).toEqual({ planId: 'p', steps: 5, reason: 'STATUS' });
    expect(JSON.stringify(rows)).not.toMatch(/title/i);
  });

  it('keeps the four new setting fields and drops others', () => {
    const [row] = buildAuditRows(actor, [
      {
        action: 'setting.updated',
        entityId: 's',
        before: { followUpPlanEnabled: true, followUpDaysOff: ['6', '7'] },
        after: {
          followUpPlanEnabled: false,
          followUpStartStatuses: ['ATC'],
          followUpDaysOff: ['7'],
          followUpSteps: ['1:CALL', '2:CALL'],
          followUpTitles: ['dropped'],
        },
      },
    ]);
    expect(row?.after).toEqual({
      followUpPlanEnabled: false,
      followUpStartStatuses: ['ATC'],
      followUpDaysOff: ['7'],
      followUpSteps: ['1:CALL', '2:CALL'],
    });
  });
});

describe('file actions in audit (plan 16, 5.7)', () => {
  const actor = { id: 'actor', companyId: 'tenant' };
  const entities = [
    ['lead', 'LEAD'],
    ['account', 'ACCOUNT'],
    ['contact', 'CONTACT'],
    ['deal', 'DEAL'],
  ] as const;

  it('maps the four actions of every record to its entity', () => {
    for (const [prefix, entity] of entities) {
      for (const verb of ['added', 'renamed', 'deleted', 'opened'] as const) {
        expect(ACTION_ENTITY[`${prefix}.file_${verb}` as AuditAction]).toBe(
          entity,
        );
      }
    }
  });

  it('maps the four actions on service work to its entity, outside the record History', () => {
    for (const verb of ['added', 'renamed', 'deleted', 'opened'] as const) {
      expect(ACTION_ENTITY[`servicecycle.file_${verb}` as AuditAction]).toBe(
        'SERVICE_CYCLE',
      );
    }
  });

  it('shows added, renamed and deleted in History, never opened', () => {
    for (const [prefix, entity] of entities) {
      const shown = RECORD_HISTORY_ACTIONS[entity];
      expect(shown).toContain(`${prefix}.file_added`);
      expect(shown).toContain(`${prefix}.file_renamed`);
      expect(shown).toContain(`${prefix}.file_deleted`);
      expect(shown).not.toContain(`${prefix}.file_opened`);
    }
  });

  it('writes ids and the kind only, whatever else is passed', () => {
    const rows = buildAuditRows(actor, [
      {
        action: 'deal.file_added',
        entityId: 'd',
        after: { attachmentId: 'a1', kind: 'PDF' },
      },
      {
        action: 'account.file_renamed',
        entityId: 'c',
        after: { attachmentId: 'a2', kind: 'IMAGE' },
      },
      {
        action: 'contact.file_deleted',
        entityId: 'p',
        before: { attachmentId: 'a3', kind: 'WORD', uploadedById: 'u' },
      },
      {
        action: 'lead.file_opened',
        entityId: 'l',
        after: { attachmentId: 'a4', kind: 'EXCEL' },
      },
    ]);
    expect(rows.map((row) => row.action)).toEqual([
      'deal.file_added',
      'account.file_renamed',
      'contact.file_deleted',
      'lead.file_opened',
    ]);
    expect(rows.map((row) => row.entity)).toEqual([
      'DEAL',
      'ACCOUNT',
      'CONTACT',
      'LEAD',
    ]);
    expect(rows[2]?.before).toEqual({
      attachmentId: 'a3',
      kind: 'WORD',
      uploadedById: 'u',
    });
    expect(JSON.stringify(rows)).not.toMatch(/fileName|storageKey|\.pdf/i);
  });

  it('shows a new row as a kind and an old lead row by the extension of its name, without the name', () => {
    const items = toHistoryItems(
      [
        {
          id: 'new',
          action: 'deal.file_added',
          createdAt: new Date(0),
          actorId: null,
          before: null,
          after: { attachmentId: 'a1', kind: 'IMAGE' },
        },
        {
          id: 'renamed',
          action: 'lead.file_renamed',
          createdAt: new Date(0),
          actorId: null,
          before: null,
          after: { attachmentId: 'a1', kind: 'WORD' },
        },
        {
          id: 'old-added',
          action: 'lead.file_added',
          createdAt: new Date(0),
          actorId: null,
          before: null,
          after: { attachmentId: 'a2', fileName: 'Passport Ahmed Khan.pdf' },
        },
        {
          id: 'old-deleted',
          action: 'lead.file_deleted',
          createdAt: new Date(0),
          actorId: null,
          before: { attachmentId: 'a3', fileName: 'Salary.XLSX' },
          after: null,
        },
        {
          id: 'unknown',
          action: 'lead.file_added',
          createdAt: new Date(0),
          actorId: null,
          before: null,
          after: { attachmentId: 'a4', fileName: 'readme' },
        },
        {
          id: 'opened',
          action: 'lead.file_opened',
          createdAt: new Date(0),
          actorId: null,
          before: null,
          after: { attachmentId: 'a5', kind: 'PDF' },
        },
      ],
      new Map(),
      new Map(),
    );
    expect(items.map((item) => [item.action, item.fileKind])).toEqual([
      ['FILE_ADDED', 'IMAGE'],
      ['FILE_RENAMED', 'WORD'],
      ['FILE_ADDED', 'PDF'],
      ['FILE_DELETED', 'EXCEL'],
      ['FILE_ADDED', null],
    ]);
    expect(JSON.stringify(items)).not.toMatch(/Passport|Salary|fileName/);
  });
});

describe('reminder rule actions in audit (plan 17, 5.8)', () => {
  const actor = { companyId: 'c1', id: 'u1' };
  const rule = {
    subject: 'FOLLOW_UP_DUE',
    timing: 'DAY_AT_TIME',
    offsetDays: 1,
    sendTime: '08:30',
    minutesBefore: null,
    offsetDaysList: [],
    channels: ['IN_APP', 'EMAIL'],
    recipientRoles: ['ASSIGNEE'],
    grouped: true,
    isActive: true,
  };

  it('belongs to the reminder rule entity, for all three actions', () => {
    for (const action of [
      'reminderrule.created',
      'reminderrule.updated',
      'reminderrule.deleted',
    ] as const) {
      expect(ACTION_ENTITY[action]).toBe('REMINDER_RULE');
      expect(AUDIT_FIELD_ALLOW_LIST[action]).toBeDefined();
    }
  });

  it('writes the rule on create and delete, numbers and codes only', () => {
    const rows = buildAuditRows(actor, [
      { action: 'reminderrule.created', entityId: 'r1', after: rule },
      { action: 'reminderrule.deleted', entityId: 'r1', before: rule },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ entity: 'REMINDER_RULE', after: rule });
    expect(rows[1]).toMatchObject({ entity: 'REMINDER_RULE', before: rule });
  });

  it('writes only the changed fields on update, and nothing when nothing is left', () => {
    const rows = buildAuditRows(actor, [
      {
        action: 'reminderrule.updated',
        entityId: 'r1',
        before: { sendTime: '08:30' },
        after: { sendTime: '09:00' },
      },
    ]);
    expect(rows[0]).toMatchObject({
      before: { sendTime: '08:30' },
      after: { sendTime: '09:00' },
    });
    expect(
      buildAuditRows(actor, [
        {
          action: 'reminderrule.updated',
          entityId: 'r1',
          before: {},
          after: {},
        },
      ]),
    ).toEqual([]);
  });

  it('drops anything that is not a rule field, such as a title, a name or text', () => {
    const rows = buildAuditRows(actor, [
      {
        action: 'reminderrule.created',
        entityId: 'r1',
        after: {
          ...rule,
          title: 'Call Ahmed',
          name: 'Ahmed',
          body: 'text',
        } as typeof rule,
      },
    ]);
    const stored = JSON.stringify(rows[0]?.after);
    expect(stored).not.toContain('Ahmed');
    expect(stored).not.toContain('text');
    expect(Object.keys(rows[0]?.after as object).sort()).toEqual(
      Object.keys(rule).sort(),
    );
  });
});

describe('catalog audit (plan 18)', () => {
  const actor = { companyId: 'c1', id: 'u1' };
  const prices = [
    {
      interval: 'MONTHLY',
      currency: 'AED',
      amount: '1500.00',
      vatMode: 'ADDED',
    },
  ];
  const service = {
    name: 'VAT return filing',
    code: 'VAT-Q',
    description: null,
    defaultFrequency: 'QUARTERLY',
    dueMonthsAfter: 0,
    dueDaysAfter: 28,
    prices,
  };

  it('maps the ten catalog actions to their entity', () => {
    for (const action of [
      'service.created',
      'service.updated',
      'service.archived',
      'service.unarchived',
      'service.deleted',
    ] as const) {
      expect(ACTION_ENTITY[action]).toBe('SERVICE');
    }
    for (const action of [
      'servicepackage.created',
      'servicepackage.updated',
      'servicepackage.archived',
      'servicepackage.unarchived',
      'servicepackage.deleted',
    ] as const) {
      expect(ACTION_ENTITY[action]).toBe('SERVICE_PACKAGE');
    }
  });

  it('keeps allow lists for the value-carrying actions', () => {
    for (const action of [
      'service.created',
      'service.updated',
      'service.deleted',
      'servicepackage.created',
      'servicepackage.updated',
      'servicepackage.deleted',
    ] as const) {
      expect(AUDIT_FIELD_ALLOW_LIST[action]).toBeDefined();
    }
    expect(AUDIT_FIELD_ALLOW_LIST['servicepackage.updated']).toContain('lines');
  });

  it('writes the service on create and only changed fields on update', () => {
    const rows = buildAuditRows(actor, [
      { action: 'service.created', entityId: 's1', after: service },
      {
        action: 'service.updated',
        entityId: 's1',
        before: { name: 'A' },
        after: { name: 'B', extra: 'x' } as { name: string },
      },
    ]);
    expect(rows[0]).toMatchObject({ entity: 'SERVICE', after: service });
    expect(rows[1]).toMatchObject({
      before: { name: 'A' },
      after: { name: 'B' },
    });
  });

  it('adds vatMode and catalogItem to the deal.updated allow list', () => {
    expect(AUDIT_FIELD_ALLOW_LIST['deal.updated']).toEqual(
      expect.arrayContaining(['vatMode', 'catalogItem']),
    );
    const rows = buildAuditRows(actor, [
      {
        action: 'deal.updated',
        entityId: 'd1',
        before: { vatMode: 'ADDED', catalogItem: null, vatRate: '5.00' },
        after: {
          vatMode: 'INCLUDED',
          catalogItem: { kind: 'SERVICE', id: 's1', name: 'Tax filing' },
          vatRate: '6.00',
        },
      },
    ]);
    expect(rows[0]).toMatchObject({
      before: { vatMode: 'ADDED', catalogItem: null },
      after: {
        vatMode: 'INCLUDED',
        catalogItem: { kind: 'SERVICE', id: 's1', name: 'Tax filing' },
      },
    });
    expect(JSON.stringify(rows[0])).not.toContain('vatRate');
  });
});

describe('online quotation actions in audit (plan 19b, 5.8)', () => {
  const actor = { companyId: 'c1', id: null };

  it('keeps every payload key of the new actions through the filter', () => {
    const rows = buildAuditRows(actor, [
      {
        action: 'quotation.accepted',
        entityId: 'q1',
        after: { note: null, via: 'ONLINE' },
      },
      {
        action: 'quotation.signed_copy_added',
        entityId: 'q1',
        after: { kind: 'PDF', replaced: true },
      },
    ]);
    expect(rows[0]).toMatchObject({
      actorId: null,
      entity: 'QUOTATION',
      after: { via: 'ONLINE' },
    });
    expect(rows[1]).toMatchObject({ after: { kind: 'PDF', replaced: true } });
  });

  it('writes the link actions with no payload and an actor', () => {
    const rows = buildAuditRows({ companyId: 'c1', id: 'u1' }, [
      { action: 'quotation.link_created', entityId: 'q1' },
      { action: 'quotation.link_replaced', entityId: 'q1' },
      { action: 'quotation.link_turned_off', entityId: 'q1' },
    ]);
    expect(rows.map((row) => row.action)).toEqual([
      'quotation.link_created',
      'quotation.link_replaced',
      'quotation.link_turned_off',
    ]);
    for (const row of rows) {
      expect(row.entity).toBe('QUOTATION');
      expect(row.after).toBeUndefined();
    }
  });

  it('keeps every payload key of the payment actions and writes the money row with no actor', () => {
    const rows = buildAuditRows(actor, [
      {
        action: 'quotation.payment_received',
        entityId: 'q1',
        after: {
          amount: '2100.00',
          currency: 'AED',
          receivedAmount: '2100.00',
          receivedCurrency: 'AED',
          testMode: true,
          issue: null,
        },
      },
      {
        action: 'quotation.payment_switched',
        entityId: 'q1',
        after: { allowPayment: false },
      },
    ]);
    expect(rows[0]).toMatchObject({
      actorId: null,
      entity: 'QUOTATION',
      after: {
        amount: '2100.00',
        currency: 'AED',
        receivedAmount: '2100.00',
        receivedCurrency: 'AED',
        testMode: true,
        issue: null,
      },
    });
    expect(rows[1]).toMatchObject({ after: { allowPayment: false } });
  });

  it('no payload key of a quotation action contains a word the filter drops', () => {
    const dropped = /pass|hash|token|secret|link|url/i;
    for (const action of [
      'quotation.accepted',
      'quotation.signed_copy_added',
      'quotation.payment_switched',
      'quotation.payment_received',
    ] as const) {
      for (const key of AUDIT_FIELD_ALLOW_LIST[action] ?? []) {
        expect(key).not.toMatch(dropped);
      }
    }
  });
});

describe('quotation actions in audit (plan 19, 5.10)', () => {
  const QUOTATION_ACTIONS = [
    'quotation.created',
    'quotation.updated',
    'quotation.deleted',
    'quotation.sent',
    'quotation.accepted',
    'quotation.rejected',
    'quotation.expired',
    'quotation.superseded',
    'quotation.link_created',
    'quotation.link_replaced',
    'quotation.link_turned_off',
    'quotation.signed_copy_added',
    'quotation.payment_switched',
    'quotation.payment_received',
  ] as const satisfies readonly AuditAction[];

  it('maps every quotation action to the QUOTATION entity', () => {
    for (const action of QUOTATION_ACTIONS) {
      expect(ACTION_ENTITY[action]).toBe('QUOTATION');
      expect(action).toMatch(/^[a-z]+\.[a-z_]+$/);
    }
  });

  it('lists the allowed fields of the actions that carry a payload', () => {
    expect(AUDIT_FIELD_ALLOW_LIST['quotation.sent']).toEqual(
      expect.arrayContaining([
        'byEmail',
        'contactIds',
        'resend',
        'total',
        'vatRate',
      ]),
    );
    expect(AUDIT_FIELD_ALLOW_LIST['quotation.accepted']).toEqual([
      'note',
      'via',
    ]);
    expect(AUDIT_FIELD_ALLOW_LIST['quotation.signed_copy_added']).toEqual([
      'kind',
      'replaced',
    ]);
    expect(AUDIT_FIELD_ALLOW_LIST['quotation.rejected']).toEqual(['note']);
    for (const action of [
      'quotation.created',
      'quotation.updated',
      'quotation.deleted',
    ] as const) {
      expect(AUDIT_FIELD_ALLOW_LIST[action]).toEqual(
        expect.arrayContaining([
          'number',
          'version',
          'currency',
          'billingInterval',
          'validUntil',
          'attentionName',
          'terms',
          'lines',
          'total',
        ]),
      );
    }
  });

  it('never allows addresses, deal titles, message text or storage keys', () => {
    const forbidden = [
      'email',
      'emails',
      'subject',
      'message',
      'dealTitle',
      'storageKey',
      'pdfStorageKey',
      'fileName',
      'name',
    ];
    for (const action of QUOTATION_ACTIONS) {
      const fields = AUDIT_FIELD_ALLOW_LIST[action] ?? [];
      for (const key of forbidden) expect(fields).not.toContain(key);
    }
  });

  it('writes expired and superseded rows with no payload and no actor for expiry', () => {
    const rows = buildAuditRows({ id: null, companyId: 'tenant' }, [
      { action: 'quotation.expired', entityId: 'q1' },
    ]);
    expect(rows).toEqual([
      {
        actorId: null,
        companyId: 'tenant',
        entity: 'QUOTATION',
        entityId: 'q1',
        action: 'quotation.expired',
      },
    ]);
  });

  it('drops unlisted keys from a sent payload (no addresses, no text)', () => {
    const [row] = buildAuditRows({ id: 'u', companyId: 'tenant' }, [
      {
        action: 'quotation.sent',
        entityId: 'q1',
        after: {
          byEmail: true,
          contactIds: ['c1'],
          resend: false,
          total: '525.00',
          vatRate: '5.00',
          to: 'client@example.test',
          message: 'Dear client',
        },
      } as unknown as Parameters<typeof buildAuditRows>[1][number],
    ]);
    expect(row?.after).toEqual({
      byEmail: true,
      contactIds: ['c1'],
      resend: false,
      total: '525.00',
      vatRate: '5.00',
    });
  });

  it('keeps the new setting fields and drops the storage key of a logo', () => {
    const fields = AUDIT_FIELD_ALLOW_LIST['setting.updated'] ?? [];
    for (const key of [
      'prefix',
      'validityDays',
      'terms',
      'emailSubject',
      'emailMessage',
      'legalName',
      'addressLines',
      'trn',
      'phone',
      'email',
      'website',
      'vatRate',
      'logo',
    ]) {
      expect(fields).toContain(key);
    }
    const logo = {
      contentType: 'image/png',
      byteSize: 10,
      width: 1,
      height: 1,
    };
    const [row] = buildAuditRows({ id: 'u', companyId: 'tenant' }, [
      {
        action: 'setting.updated',
        entityId: 's',
        before: { logo: null },
        after: { logo, storageKey: 'branding/x', originalName: 'a.png' },
      } as unknown as Parameters<typeof buildAuditRows>[1][number],
    ]);
    expect(row?.after).toEqual({ logo });
    expect(row?.before).toEqual({ logo: null });
  });
});

describe('export audit rows (plan 27, B2.6)', () => {
  const actor = { id: 'actor', companyId: 'tenant' };

  it('maps the action to the DATA_EXPORT entity', () => {
    expect(ACTION_ENTITY['dataexport.downloaded']).toBe('DATA_EXPORT');
  });

  it('keeps only the allowed keys, so values, search and ids never land in the log', () => {
    const rows = buildAuditRows(actor, [
      {
        action: 'dataexport.downloaded',
        entityId: '3f2b8c1e-5a6d-4e7f-8a9b-0c1d2e3f4a5b',
        after: {
          list: 'LEADS',
          format: 'CSV',
          rows: 3,
          columns: ['name'],
          filters: ['status'],
          selection: 2,
          search: 'secret',
          ids: ['x'],
        } as never,
      },
    ]);
    const after = rows[0]?.after as Record<string, unknown>;
    expect(Object.keys(after).sort()).toEqual(
      ['columns', 'filters', 'format', 'list', 'rows', 'selection'].sort(),
    );
    expect(after.selection).toBe(2);
  });
});
