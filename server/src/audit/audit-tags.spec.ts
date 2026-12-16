import { diffTagsById } from './audit-diff';
import { buildAuditRows } from './audit.service';

const actor = { id: 'actor', companyId: 'tenant' };

describe('diffTagsById', () => {
  it('gives no change when the ids are the same, even after a rename', () => {
    expect(
      diffTagsById(
        [{ id: 'a', name: 'VAT' }],
        [{ id: 'a', name: 'VAT filings' }],
      ),
    ).toBeNull();
    expect(diffTagsById([], [])).toBeNull();
  });

  it('uses the current name for a tag on both sides', () => {
    expect(
      diffTagsById(
        [
          { id: 'a', name: 'VAT' },
          { id: 'b', name: 'Audit' },
        ],
        [
          { id: 'a', name: 'VAT filings' },
          { id: 'c', name: 'Payroll' },
        ],
      ),
    ).toEqual({
      before: ['Audit', 'VAT filings'],
      after: ['Payroll', 'VAT filings'],
    });
  });

  it('reports added and removed tags', () => {
    expect(diffTagsById([], [{ id: 'a', name: 'VAT' }])).toEqual({
      before: [],
      after: ['VAT'],
    });
    expect(diffTagsById([{ id: 'a', name: 'VAT' }], [])).toEqual({
      before: ['VAT'],
      after: [],
    });
  });
});

describe('buildAuditRows for lead sources and tags', () => {
  it('writes no row for an update with nothing left after the allow-list', () => {
    expect(
      buildAuditRows(actor, [
        {
          action: 'tag.updated',
          entityId: 't',
          before: { unknown: 'x' },
          after: { unknown: 'y' },
        },
        {
          action: 'leadsource.updated',
          entityId: 's',
          before: {},
          after: {},
        },
      ]),
    ).toEqual([]);
  });

  it('drops unknown keys and keeps allowed ones', () => {
    const [row] = buildAuditRows(actor, [
      {
        action: 'leadsource.updated',
        entityId: 's',
        before: { name: 'Old', isActive: true, extra: 'x' },
        after: { name: 'New', isActive: false, extra: 'y' },
      },
    ]);
    expect(row).toMatchObject({
      action: 'leadsource.updated',
      entity: 'LEAD_SOURCE',
      before: { name: 'Old', isActive: true },
      after: { name: 'New', isActive: false },
    });
  });

  it('maps tag actions to the TAG entity and keeps merge payloads whole', () => {
    const rows = buildAuditRows(actor, [
      {
        action: 'tag.merged',
        entityId: 't',
        before: { name: 'VAT', color: null },
        after: {
          intoId: 'u',
          intoName: 'VAT filings',
          companies: 2,
          contacts: 1,
          leads: 3,
          deals: 4,
        },
      },
      { action: 'leadsource.deleted', entityId: 's', before: { name: 'X' } },
    ]);
    expect(rows[0]).toMatchObject({
      entity: 'TAG',
      after: { intoId: 'u', companies: 2, contacts: 1, leads: 3, deals: 4 },
    });
    expect(rows[1]).toMatchObject({ entity: 'LEAD_SOURCE' });
  });
});
