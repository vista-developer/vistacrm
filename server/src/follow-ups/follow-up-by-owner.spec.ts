import { assigneeRows, type AssigneeRef } from './follow-up-by-owner';

const person = (id: string, name: string): [string, AssigneeRef] => [
  id,
  { id, name, active: true },
];
const people = new Map([
  person('a', 'Zed'),
  person('b', 'Amy'),
  person('c', 'Bob'),
]);
const counts = (entries: [string, number][]): Map<string, number> =>
  new Map(entries);

describe('assigneeRows', () => {
  it('orders by late, then open, then name', () => {
    const { rows } = assigneeRows(
      counts([
        ['a', 5],
        ['b', 5],
        ['c', 9],
      ]),
      counts([]),
      counts([
        ['a', 2],
        ['b', 2],
      ]),
      people,
    );
    expect(rows.map((r) => r.assignee.name)).toEqual(['Amy', 'Zed', 'Bob']);
  });

  it('joins the three counts, with zero where an assignee has none', () => {
    const { rows, totals } = assigneeRows(
      counts([['a', 4]]),
      counts([['a', 1]]),
      counts([['a', 2]]),
      people,
    );
    expect(rows).toEqual([
      {
        assignee: { id: 'a', name: 'Zed', active: true },
        open: 4,
        today: 1,
        late: 2,
      },
    ]);
    expect(totals).toEqual({ open: 4, today: 1, late: 2 });
    const none = assigneeRows(
      counts([['b', 1]]),
      counts([]),
      counts([]),
      people,
    );
    expect(none.rows[0]).toMatchObject({ today: 0, late: 0 });
  });

  it('caps the rows but not the totals', () => {
    const many = new Map<string, AssigneeRef>();
    const open = new Map<string, number>();
    for (let n = 0; n < 60; n += 1) {
      const id = `u${String(n).padStart(2, '0')}`;
      many.set(id, { id, name: id, active: true });
      open.set(id, 1);
    }
    const result = assigneeRows(open, new Map(), new Map(), many);
    expect(result.rows).toHaveLength(50);
    expect(result.totals.open).toBe(60);
  });
});
