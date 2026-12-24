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

  it('due is open plus done; zero where an assignee has none', () => {
    const { rows, totals } = assigneeRows(
      counts([['a', 4]]),
      counts([
        ['a', 1],
        ['b', 3],
      ]),
      counts([['a', 2]]),
      people,
    );
    expect(rows).toEqual([
      {
        assignee: { id: 'a', name: 'Zed', active: true },
        due: 5,
        done: 1,
        open: 4,
        late: 2,
      },
      {
        assignee: { id: 'b', name: 'Amy', active: true },
        due: 3,
        done: 3,
        open: 0,
        late: 0,
      },
    ]);
    expect(totals).toEqual({ due: 8, done: 4, open: 4, late: 2 });
  });

  it('counts an unnamed assignee in the totals only', () => {
    const none = assigneeRows(
      counts([['x', 1]]),
      counts([]),
      counts([]),
      people,
    );
    expect(none.rows).toEqual([]);
    expect(none.totals).toEqual({ due: 1, done: 0, open: 1, late: 0 });
  });

  it('keeps at most max rows but totals everyone', () => {
    const many = new Map(
      ['a', 'b', 'c'].map((id) => person(id, id.toUpperCase())),
    );
    const result = assigneeRows(
      counts([
        ['a', 1],
        ['b', 1],
        ['c', 1],
      ]),
      counts([]),
      counts([]),
      many,
      2,
    );
    expect(result.rows).toHaveLength(2);
    expect(result.totals.open).toBe(3);
  });
});
