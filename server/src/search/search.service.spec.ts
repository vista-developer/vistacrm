import { Logger } from '@nestjs/common';
import type { AuthUser } from '../common/types/auth-user';
import type { SearchCandidate, SearchKind } from '../common/types/search';
import { SearchService, buildGroups } from './search.service';

function candidate(kind: 'LEAD' | 'ACCOUNT', id: string): SearchCandidate {
  return {
    hit:
      kind === 'LEAD'
        ? {
            kind,
            id,
            title: id,
            subtitle: null,
            detail: null,
            status: 'NEW',
            archived: false,
          }
        : {
            kind,
            id,
            title: id,
            subtitle: null,
            detail: null,
            status: 'PROSPECT',
            archived: false,
          },
    matchText: [id],
    updatedAt: new Date('2026-12-01T00:00:00Z'),
  };
}

type Answers = Partial<Record<SearchKind, SearchCandidate[] | null>>;

function makeService(answers: Answers): SearchService {
  const module = (kind: SearchKind): { searchCandidates: jest.Mock } => ({
    searchCandidates: jest.fn().mockResolvedValue(answers[kind] ?? null),
  });
  return new SearchService(
    module('LEAD') as never,
    module('ACCOUNT') as never,
    module('CONTACT') as never,
    module('DEAL') as never,
    module('QUOTATION') as never,
    module('PROFORMA') as never,
  );
}

const user = { id: 'user-1' } as unknown as AuthUser;

describe('buildGroups', () => {
  it('drops a group whose module answered null', () => {
    const groups = buildGroups('x', 5, [[], null, [], null, null, null]);
    expect(groups.map((g) => g.kind)).toEqual(['LEAD', 'ACCOUNT']);
  });

  it('keeps the fixed order and a group with no hits', () => {
    const groups = buildGroups('x', 5, [[], [], [], [], [], []]);
    expect(groups.map((g) => g.kind)).toEqual([
      'LEAD',
      'CONTACT',
      'ACCOUNT',
      'DEAL',
      'QUOTATION',
      'PROFORMA',
    ]);
    expect(groups.every((g) => g.items.length === 0 && !g.more)).toBe(true);
  });

  it('answers no groups when the reader may view none', () => {
    expect(buildGroups('x', 5, [null, null, null, null, null, null])).toEqual(
      [],
    );
  });
});

describe('SearchService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('returns groups in order with ranked hits', async () => {
    const service = makeService({
      LEAD: [candidate('LEAD', 'xb'), candidate('LEAD', 'b')],
      ACCOUNT: [candidate('ACCOUNT', 'b')],
    });
    const result = await service.search(user, { q: ' b ', limit: 5 });
    expect(result.q).toBe('b');
    expect(result.groups.map((g) => g.kind)).toEqual(['LEAD', 'ACCOUNT']);
    expect(result.groups[0]?.items.map((i) => i.id)).toEqual(['b', 'xb']);
  });

  it('never writes the search text to a log line', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const service = makeService({ LEAD: [candidate('LEAD', 'a')] });
    await service.search(user, { q: 'secret-name@example.com', limit: 5 });
    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]?.[0]);
    expect(line).toContain('[search:search]');
    expect(line).not.toContain('secret-name');
  });

  it('answers a safe message when a module fails, without the text', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const service = makeService({});
    (
      service as unknown as { leads: { searchCandidates: jest.Mock } }
    ).leads.searchCandidates.mockRejectedValue(
      new Error('secret-name@example.com'),
    );
    await expect(
      service.search(user, { q: 'secret-name@example.com', limit: 5 }),
    ).rejects.toThrow('Search failed. Try again.');
    expect(JSON.stringify(error.mock.calls)).not.toContain('secret-name');
  });
});
