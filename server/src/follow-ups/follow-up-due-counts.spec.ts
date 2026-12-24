import type { AuthUser } from '../common/types/auth-user';
import { FollowUpsService } from './follow-ups.service';

const user = {
  id: 'me',
  companyId: 'c1',
  company: { id: 'c1', name: 'Firm', timezone: 'Asia/Dubai' },
  companyRole: { id: 'r', code: 'X', name: 'X', systemRole: 'SUPER_ADMIN' },
  permissions: {},
  teamScopeUserIds: ['me'],
} as unknown as AuthUser;

type Where = { AND: Record<string, unknown>[] };

function build(): { service: FollowUpsService; wheres: Where[] } {
  const wheres: Where[] = [];
  const count = jest.fn((args: { where: Where }) => {
    wheres.push(args.where);
    return Promise.resolve(wheres.length);
  });
  const service = new FollowUpsService(
    { followUp: { count } } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, wheres };
}

function lastClause(where: Where): { dueAt: { gte?: Date; lt: Date } } {
  return where.AND[where.AND.length - 1] as {
    dueAt: { gte?: Date; lt: Date };
  };
}

describe('FollowUpsService.dueCounts', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    // 14:00 in Dubai on 23 December.
    jest.setSystemTime(new Date('2026-12-23T10:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());

  it('splits the DUE view at now: late before it, today up to the end of the company day', async () => {
    const { service, wheres } = build();
    const result = await service.dueCounts(user, {});
    expect(result).toEqual({ late: 1, dueToday: 2 });
    const late = lastClause(wheres[0]);
    const today = lastClause(wheres[1]);
    const now = new Date('2026-12-23T10:00:00Z');
    expect(late.dueAt.lt).toEqual(now);
    expect(today.dueAt.gte).toEqual(now);
    // The company day ends at 20:00 UTC: an all-day follow-up at 23:59 Dubai
    // (19:59 UTC) is today, yesterday's is late, tomorrow's is neither.
    expect(today.dueAt.lt).toEqual(new Date('2026-12-23T20:00:00Z'));
    const allDay = new Date('2026-12-23T19:59:00Z').getTime();
    expect(allDay >= now.getTime() && allDay < today.dueAt.lt.getTime()).toBe(
      true,
    );
    expect(new Date('2026-12-22T19:59:00Z').getTime() < now.getTime()).toBe(
      true,
    );
    expect(new Date('2026-12-24T07:00:00Z').getTime()).toBeGreaterThanOrEqual(
      today.dueAt.lt.getTime(),
    );
  });

  it('counts only open follow-ups in scope on records that are not archived', async () => {
    const { service, wheres } = build();
    await service.dueCounts(user, { assigneeId: 'me' });
    const and = wheres[0].AND;
    expect(and[0]).toMatchObject({ companyId: 'c1' });
    expect(and).toContainEqual({ status: 'OPEN' });
    expect(and).toContainEqual({ assigneeId: 'me' });
    // scope, the not-archived record rule, open, assignee, then the due test
    expect(and).toHaveLength(5);
    expect(JSON.stringify(and[1])).toContain('archivedAt');
  });
});
