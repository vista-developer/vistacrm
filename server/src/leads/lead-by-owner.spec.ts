import {
  foldOwnerCounts,
  ownerRows,
  type OwnerRef,
  type OwnerStatusGroup,
} from './lead-by-owner';

const g = (
  ownerId: string,
  status: OwnerStatusGroup['status'],
  count: number,
): OwnerStatusGroup => ({ ownerId, status, count });

const owner = (id: string, name: string): [string, OwnerRef] => [
  id,
  { id, name, active: true },
];

describe('foldOwnerCounts', () => {
  it('folds each status into its column and sums received', () => {
    const folded = foldOwnerCounts([
      g('a', 'NEW', 1),
      g('a', 'ATC', 2),
      g('a', 'CONTACTED', 3),
      g('a', 'QUALIFIED', 4),
      g('a', 'CONVERTED', 5),
      g('a', 'UNQUALIFIED', 6),
      g('a', 'JUNK', 7),
    ]);
    expect(folded.get('a')).toEqual({
      received: 28,
      new: 1,
      atc: 2,
      contacted: 3,
      qualified: 4,
      converted: 5,
      closed: 13,
    });
  });

  it('keeps owners apart', () => {
    const folded = foldOwnerCounts([g('a', 'NEW', 1), g('b', 'NEW', 4)]);
    expect(folded.get('a')?.received).toBe(1);
    expect(folded.get('b')?.received).toBe(4);
  });
});

describe('ownerRows', () => {
  const owners = new Map([
    owner('a', 'Zed'),
    owner('b', 'Amy'),
    owner('c', 'Bob'),
  ]);

  it('orders by received desc then name', () => {
    const counts = foldOwnerCounts([
      g('a', 'NEW', 2),
      g('b', 'NEW', 2),
      g('c', 'NEW', 5),
    ]);
    expect(ownerRows(counts, owners).rows.map((r) => r.owner.name)).toEqual([
      'Bob',
      'Amy',
      'Zed',
    ]);
  });

  it('totals every column over all owners', () => {
    const counts = foldOwnerCounts([
      g('a', 'NEW', 2),
      g('b', 'CONVERTED', 1),
      g('b', 'JUNK', 3),
    ]);
    expect(ownerRows(counts, owners).totals).toEqual({
      received: 6,
      new: 2,
      atc: 0,
      contacted: 0,
      qualified: 0,
      converted: 1,
      closed: 3,
    });
  });

  it('caps the rows but not the totals', () => {
    const many = new Map<string, OwnerRef>();
    const groups: OwnerStatusGroup[] = [];
    for (let n = 0; n < 60; n += 1) {
      const id = `u${String(n).padStart(2, '0')}`;
      many.set(id, { id, name: `User ${id}`, active: true });
      groups.push(g(id, 'NEW', 1));
    }
    const result = ownerRows(foldOwnerCounts(groups), many);
    expect(result.rows).toHaveLength(50);
    expect(result.totals.received).toBe(60);
  });

  it('is empty with zero totals when nobody received a lead', () => {
    const result = ownerRows(new Map(), owners);
    expect(result.rows).toEqual([]);
    expect(result.totals.received).toBe(0);
  });
});
