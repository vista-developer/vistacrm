import { rankSources } from './lead-source-rank';

const names = new Map([
  ['s1', 'Website'],
  ['s2', 'Meta ads'],
  ['s3', 'Referral'],
]);

describe('rankSources', () => {
  it('ranks by count then name and keeps no source as its own row', () => {
    const result = rankSources(
      [
        { sourceId: 's1', count: 3 },
        { sourceId: null, count: 5 },
        { sourceId: 's2', count: 3 },
      ],
      names,
    );
    expect(result.rows).toEqual([
      { source: null, count: 5 },
      { source: { id: 's2', name: 'Meta ads' }, count: 3 },
      { source: { id: 's1', name: 'Website' }, count: 3 },
    ]);
    expect(result.total).toBe(11);
    expect(result.others).toBe(0);
  });

  it('caps the rows, puts the rest in others and keeps the full total', () => {
    const result = rankSources(
      [
        { sourceId: 's1', count: 5 },
        { sourceId: 's2', count: 4 },
        { sourceId: 's3', count: 3 },
      ],
      names,
      2,
    );
    expect(result.rows.map((r) => r.count)).toEqual([5, 4]);
    expect(result.others).toBe(3);
    expect(result.total).toBe(12);
  });

  it('counts a source with no name in the total and in others, not as a row', () => {
    const result = rankSources(
      [
        { sourceId: 'gone', count: 2 },
        { sourceId: 's1', count: 1 },
      ],
      names,
    );
    expect(result.rows).toHaveLength(1);
    expect(result.others).toBe(2);
    expect(result.total).toBe(3);
  });

  it('is empty for an empty cohort', () => {
    expect(rankSources([], names)).toEqual({ rows: [], others: 0, total: 0 });
  });
});
