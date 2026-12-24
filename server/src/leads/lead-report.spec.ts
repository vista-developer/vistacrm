import { foldOwnerCounts, ownerRows, type OwnerRef } from './lead-by-owner';
import { funnelCounts } from './lead-funnel';
import {
  leadReport,
  type LeadReportGroup,
  type LeadWonGroup,
} from './lead-report';
import type { LeadStatus } from './leads.types';

const ann: OwnerRef = { id: 'o1', name: 'Ann', active: true };
const bob: OwnerRef = { id: 'o2', name: 'Bob', active: true };
const owners = new Map([
  [ann.id, ann],
  [bob.id, bob],
]);
const sources = new Map([
  ['s1', 'Website'],
  ['s2', 'Meta'],
]);

function g(
  ownerId: string,
  sourceId: string | null,
  status: LeadStatus,
  count: number,
): LeadReportGroup {
  return { ownerId, sourceId, status, count };
}

const groups: LeadReportGroup[] = [
  g('o1', 's1', 'NEW', 2),
  g('o1', 's1', 'CONVERTED', 3),
  g('o1', 's2', 'CONTACTED', 1),
  g('o2', 's2', 'CONVERTED', 2),
  g('o2', null, 'JUNK', 1),
  g('o2', null, 'QUALIFIED', 4),
];
const won: LeadWonGroup[] = [
  { ownerId: 'o1', sourceId: 's1', count: 2 },
  { ownerId: 'o2', sourceId: 's2', count: 1 },
];

describe('leadReport', () => {
  const report = leadReport(groups, won, owners, sources);

  it('folds the groups into the funnel', () => {
    expect(report.funnel).toEqual({
      added: 13,
      contacted: 10,
      qualified: 9,
      converted: 5,
      won: 3,
    });
    expect(report.alsoCounted).toEqual({
      stillNew: 2,
      attempted: 0,
      unqualified: 0,
      junk: 1,
    });
  });

  it('equals funnelCounts and the A2.10 fold on the same rows', () => {
    const statuses: Partial<Record<LeadStatus, number>> = {};
    for (const group of groups) {
      statuses[group.status] = (statuses[group.status] ?? 0) + group.count;
    }
    expect(report.funnel).toEqual(funnelCounts(statuses, 3).funnel);
    const a210 = ownerRows(
      foldOwnerCounts(
        groups.map((group) => ({
          ownerId: group.ownerId,
          status: group.status,
          count: group.count,
        })),
      ),
      owners,
    );
    expect(report.byOwner.map((row) => ({ ...row, won: undefined }))).toEqual(
      a210.rows.map((row) => ({ ...row, won: undefined })),
    );
    expect({ ...report.ownerTotals, won: undefined }).toEqual({
      ...a210.totals,
      won: undefined,
    });
  });

  it('gives each owner their won count and orders by received', () => {
    expect(
      report.byOwner.map((row) => [row.owner.name, row.received, row.won]),
    ).toEqual([
      ['Bob', 7, 1],
      ['Ann', 6, 2],
    ]);
    expect(report.ownerTotals.won).toBe(3);
  });

  it('owner and source totals add up to the funnel', () => {
    expect(report.ownerTotals.received).toBe(report.funnel.added);
    expect(report.bySource.reduce((sum, row) => sum + row.received, 0)).toBe(
      report.funnel.added,
    );
    expect(report.bySource.reduce((sum, row) => sum + row.converted, 0)).toBe(
      report.funnel.converted,
    );
    expect(report.bySource.reduce((sum, row) => sum + (row.won ?? 0), 0)).toBe(
      report.funnel.won,
    );
  });

  it('has a row for leads with no source, after the named ones that are bigger', () => {
    expect(report.bySource).toEqual([
      { source: null, received: 5, converted: 0, won: 0 },
      {
        source: { id: 's1', name: 'Website' },
        received: 5,
        converted: 3,
        won: 2,
      },
      { source: { id: 's2', name: 'Meta' }, received: 3, converted: 2, won: 1 },
    ]);
  });

  it('gives null won everywhere without Deals view, never zero', () => {
    const blind = leadReport(groups, null, owners, sources);
    expect(blind.funnel.won).toBeNull();
    expect(blind.byOwner.every((row) => row.won === null)).toBe(true);
    expect(blind.ownerTotals.won).toBeNull();
    expect(blind.bySource.every((row) => row.won === null)).toBe(true);
    expect(blind.funnel.added).toBe(13);
  });

  it('counts an owner or source that cannot be named in the totals only', () => {
    const partial = leadReport(
      groups,
      won,
      new Map([[ann.id, ann]]),
      new Map([['s1', 'Website']]),
    );
    expect(partial.byOwner).toHaveLength(1);
    expect(partial.ownerTotals.received).toBe(13);
    expect(partial.bySource.map((row) => row.source?.id ?? null)).toEqual([
      null,
      's1',
    ]);
  });

  it('is empty for no leads', () => {
    const empty = leadReport([], [], owners, sources);
    expect(empty.funnel.added).toBe(0);
    expect(empty.byOwner).toEqual([]);
    expect(empty.bySource).toEqual([]);
  });
});
