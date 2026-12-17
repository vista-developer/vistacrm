import type {
  AccountUndoFacts,
  ContactUndoFacts,
  DealUndoFacts,
} from '../common/undo';
import { planUndo, type UndoPlanFacts, type UndoWanted } from './undo-plan';

const all: UndoWanted = { account: true, contact: true, deal: true };

function facts(
  over: {
    deal?: Partial<DealUndoFacts> | null;
    contact?: Partial<ContactUndoFacts>;
    account?: Partial<AccountUndoFacts>;
    created?: Partial<UndoPlanFacts['created']>;
    canDelete?: Partial<UndoPlanFacts['canDelete']>;
  } = {},
): UndoPlanFacts {
  const base = { visible: true, archived: false, changed: false };
  return {
    deal:
      over.deal === null
        ? null
        : {
            ...base,
            id: 'deal',
            name: 'Bookkeeping',
            otherRecords: false,
            accountId: 'account',
            contactId: 'contact',
            stage: 'OPEN',
            otherLeads: false,
            ...over.deal,
          },
    contact: {
      ...base,
      id: 'contact',
      name: 'Asha Shah',
      otherRecords: false,
      accountId: 'account',
      otherDeals: false,
      otherLeads: false,
      ...over.contact,
    },
    account: {
      ...base,
      id: 'account',
      name: 'Acme',
      otherRecords: false,
      isProspect: true,
      otherContacts: false,
      otherDeals: false,
      otherLeads: false,
      childCompanies: false,
      ...over.account,
    },
    created: { account: true, contact: true, ...over.created },
    canDelete: {
      ACCOUNT: true,
      CONTACT: true,
      DEAL: true,
      ...over.canDelete,
    },
  };
}

describe('planUndo', () => {
  it('deletes everything that was created and is unused, deal first', () => {
    const plan = planUndo(facts(), all);
    expect(plan.blocked).toBeNull();
    expect(plan.deleted).toEqual(['DEAL', 'CONTACT', 'ACCOUNT']);
    expect(plan.kept).toEqual([]);
    expect(plan.items.map((i) => [i.kind, i.canDelete, i.reasons])).toEqual([
      ['DEAL', true, []],
      ['CONTACT', true, []],
      ['ACCOUNT', true, []],
    ]);
    expect(plan.items[1].needs).toEqual(['DEAL']);
    expect(plan.items[2].needs).toEqual(['CONTACT', 'DEAL']);
  });

  it('works for a lead without a deal', () => {
    const plan = planUndo(facts({ deal: null }), all);
    expect(plan.items.map((i) => i.kind)).toEqual(['CONTACT', 'ACCOUNT']);
    expect(plan.items[0].needs).toEqual([]);
    expect(plan.deleted).toEqual(['CONTACT', 'ACCOUNT']);
  });

  it.each([
    ['NOT_CREATED', { created: { contact: false } }, 'CONTACT'],
    ['NOT_CREATED', { created: { account: false } }, 'ACCOUNT'],
    ['NO_PERMISSION', { canDelete: { DEAL: false } }, 'DEAL'],
    ['OTHER_LEADS', { deal: { otherLeads: true } }, 'DEAL'],
    ['OTHER_RECORDS', { deal: { otherRecords: true } }, 'DEAL'],
    ['OTHER_DEALS', { contact: { otherDeals: true } }, 'CONTACT'],
    ['OTHER_LEADS', { contact: { otherLeads: true } }, 'CONTACT'],
    ['OTHER_RECORDS', { contact: { otherRecords: true } }, 'CONTACT'],
    ['CLIENT', { account: { isProspect: false } }, 'ACCOUNT'],
    ['OTHER_CONTACTS', { account: { otherContacts: true } }, 'ACCOUNT'],
    ['OTHER_DEALS', { account: { otherDeals: true } }, 'ACCOUNT'],
    ['OTHER_LEADS', { account: { otherLeads: true } }, 'ACCOUNT'],
    ['OTHER_COMPANIES', { account: { childCompanies: true } }, 'ACCOUNT'],
    ['OTHER_RECORDS', { account: { otherRecords: true } }, 'ACCOUNT'],
  ] as const)('gives %s and keeps the record', (reason, over, kind) => {
    const plan = planUndo(facts(over), all);
    const item = plan.items.find((i) => i.kind === kind);
    expect(item?.canDelete).toBe(false);
    expect(item?.reasons).toContain(reason);
    expect(item?.needs).toEqual([]);
    expect(plan.deleted).not.toContain(kind);
    expect(plan.kept).toContain(kind);
  });

  it('shows a hidden item with no name and no id, and never deletes it', () => {
    const plan = planUndo(
      facts({
        contact: { visible: false, name: null },
      }),
      all,
    );
    const item = plan.items.find((i) => i.kind === 'CONTACT');
    expect(item).toEqual({
      kind: 'CONTACT',
      id: null,
      name: null,
      canDelete: false,
      reasons: ['HIDDEN'],
      changed: false,
      archived: false,
      needs: [],
    });
    expect(JSON.stringify(plan.items)).not.toContain('Asha');
    expect(JSON.stringify(plan.items)).not.toContain('"contact"');
    expect(plan.deleted).toEqual(['DEAL']);
  });

  it('keeps the contact and company when the deal is unticked', () => {
    const plan = planUndo(facts(), { ...all, deal: false });
    expect(plan.deleted).toEqual([]);
    expect(plan.kept).toEqual(['CONTACT', 'ACCOUNT']);
  });

  it('keeps the contact and company when the deal itself must stay', () => {
    const plan = planUndo(facts({ deal: { otherLeads: true } }), all);
    expect(plan.deleted).toEqual([]);
    const contact = plan.items.find((i) => i.kind === 'CONTACT');
    const account = plan.items.find((i) => i.kind === 'ACCOUNT');
    expect(contact?.reasons).toEqual(['OTHER_DEALS']);
    expect(account?.reasons).toEqual(['OTHER_CONTACTS', 'OTHER_DEALS']);
  });

  it('keeps the company when only the contact stays', () => {
    const plan = planUndo(facts(), { ...all, contact: false });
    expect(plan.deleted).toEqual(['DEAL']);
    expect(plan.kept).toEqual(['ACCOUNT']);
  });

  it('keeps the company of a contact that was not created', () => {
    const plan = planUndo(facts({ created: { contact: false } }), all);
    expect(plan.deleted).toEqual(['DEAL']);
    expect(plan.items.find((i) => i.kind === 'ACCOUNT')?.reasons).toEqual([
      'OTHER_CONTACTS',
    ]);
  });

  it('does not need a contact that moved to another company, or a deal moved away', () => {
    const plan = planUndo(
      facts({
        contact: { accountId: 'elsewhere' },
        deal: { accountId: 'elsewhere' },
      }),
      { ...all, contact: false, deal: false },
    );
    expect(plan.items.find((i) => i.kind === 'ACCOUNT')?.needs).toEqual([]);
    expect(plan.deleted).toEqual(['ACCOUNT']);
  });

  it('never deletes what was not asked for, and never what was not created', () => {
    const plan = planUndo(
      facts({ created: { account: false, contact: false } }),
      all,
    );
    expect(plan.deleted).toEqual(['DEAL']);
    expect(plan.kept).toEqual(['CONTACT', 'ACCOUNT']);
    expect(
      planUndo(facts(), { account: false, contact: false, deal: false })
        .deleted,
    ).toEqual([]);
  });

  it('keeps changed and archived records deletable and reports them', () => {
    const plan = planUndo(
      facts({
        deal: { changed: true },
        contact: { changed: true, archived: true },
      }),
      all,
    );
    expect(plan.deleted).toEqual(['DEAL', 'CONTACT', 'ACCOUNT']);
    expect(plan.items[0].changed).toBe(true);
    expect(plan.items[1]).toMatchObject({ changed: true, archived: true });
  });

  it.each(['WON', 'LOST'] as const)(
    'blocks everything when the deal is %s, even a hidden one',
    (stage) => {
      for (const deal of [{ stage }, { stage, visible: false, name: null }]) {
        const plan = planUndo(facts({ deal }), all);
        expect(plan).toEqual({
          blocked: stage,
          items: [],
          deleted: [],
          kept: [],
        });
      }
    },
  );

  it('allows the undo again once the deal is reopened', () => {
    expect(planUndo(facts({ deal: { stage: 'LOST' } }), all).blocked).toBe(
      'LOST',
    );
    const reopened = planUndo(facts({ deal: { stage: 'OPEN' } }), all);
    expect(reopened.blocked).toBeNull();
    expect(reopened.deleted).toEqual(['DEAL', 'CONTACT', 'ACCOUNT']);
  });
});
