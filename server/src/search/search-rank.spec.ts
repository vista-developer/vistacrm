import type { SearchCandidate } from '../common/types/search';
import { rankCandidates } from './search-rank';

function lead(
  id: string,
  matchText: string[],
  updatedAt = '2026-12-01T00:00:00Z',
): SearchCandidate {
  return {
    hit: {
      kind: 'LEAD',
      id,
      title: id,
      subtitle: null,
      detail: null,
      status: 'NEW',
      archived: false,
    },
    matchText,
    updatedAt: new Date(updatedAt),
  };
}

const ids = (items: { id: string }[]): string[] => items.map((i) => i.id);

describe('rankCandidates', () => {
  it('puts exact before starts-with before contains', () => {
    const { items } = rankCandidates(
      'acme',
      [
        lead('contains', ['big acmecorp ltd'.replace('acmecorp', 'xacme')]),
        lead('prefix', ['acme trading']),
        lead('exact', ['acme']),
      ],
      5,
    );
    expect(ids(items)).toEqual(['exact', 'prefix', 'contains']);
  });

  it('counts a word inside the text as starts-with', () => {
    const { items } = rankCandidates(
      'trad',
      [lead('inside', ['xacme']), lead('word', ['acme trading'])],
      5,
    );
    expect(ids(items)).toEqual(['word', 'inside']);
  });

  it('ignores case and surrounding spaces in the query', () => {
    const { items } = rankCandidates(
      '  ACME ',
      [lead('b', ['acme corp']), lead('a', ['acme'])],
      5,
    );
    expect(ids(items)).toEqual(['a', 'b']);
  });

  it('treats equal phone digits as exact', () => {
    const { items } = rankCandidates(
      '+971 50 123 4567',
      [lead('other', ['+971501234999']), lead('same', ['+971501234567'])],
      5,
    );
    expect(ids(items)[0]).toBe('same');
  });

  it('breaks ties by most recently updated, then id', () => {
    const { items } = rankCandidates(
      'ali',
      [
        lead('b', ['ali one'], '2026-12-02T00:00:00Z'),
        lead('c', ['ali two'], '2026-12-03T00:00:00Z'),
        lead('a', ['ali three'], '2026-12-02T00:00:00Z'),
      ],
      5,
    );
    expect(ids(items)).toEqual(['c', 'a', 'b']);
  });

  it('cuts to take and says when more remained', () => {
    const candidates = [
      lead('a', ['xa']),
      lead('b', ['xb']),
      lead('c', ['xc']),
    ];
    expect(rankCandidates('x', candidates, 2)).toMatchObject({ more: true });
    expect(rankCandidates('x', candidates, 3)).toMatchObject({ more: false });
    expect(rankCandidates('x', candidates, 2).items).toHaveLength(2);
  });

  it('returns nothing for no candidates', () => {
    expect(rankCandidates('x', [], 5)).toEqual({ items: [], more: false });
  });
});

describe('rankCandidates with a local phone number', () => {
  it('scores a stored international number exact for the local form', () => {
    const { items } = rankCandidates(
      '050 123 4567',
      [lead('other', ['+971501234999']), lead('same', ['+971501234567'])],
      5,
    );
    expect(ids(items)[0]).toBe('same');
  });

  it('needs 9 digits for the ends-with rule', () => {
    const { items } = rankCandidates(
      '234 567',
      [
        lead('older', ['+971501234567'], '2026-11-01T00:00:00Z'),
        lead('newer', ['+971509999999'], '2026-12-05T00:00:00Z'),
      ],
      5,
    );
    // Neither is exact, so the newer one comes first.
    expect(ids(items)[0]).toBe('newer');
  });
});
