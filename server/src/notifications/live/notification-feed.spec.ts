import { NotificationFeedService } from './notification-feed.service';
import type { FeedRow } from '../notifications.types';

const NOW = new Date('2027-01-10T10:00:00.000Z');

function row(id: string, userId: string, secondsAgo: number): FeedRow {
  return {
    id,
    companyId: 'c1',
    userId,
    kind: 'LEAD_ASSIGNED',
    link: '/leads/1',
    createdAt: new Date(NOW.getTime() - secondsAgo * 1000),
  };
}

function build(options: { live?: (sessionOf: string) => boolean } = {}) {
  let feed: FeedRow[] = [];
  const emitted: { userId: string; ids: string[] }[] = [];
  const notifications = {
    dbNow: jest.fn(() => Promise.resolve(NOW)),
    feedSince: jest.fn(
      (
        since: Date,
        limit: number,
        after?: { createdAt: Date; id: string | null },
      ): Promise<FeedRow[]> =>
        Promise.resolve(
          feed
            .filter((r) =>
              after === undefined
                ? r.createdAt > since
                : r.createdAt > after.createdAt ||
                  (r.createdAt.getTime() === after.createdAt.getTime() &&
                    (after.id === null || r.id > after.id)),
            )
            .sort(
              (a, b) =>
                a.createdAt.getTime() - b.createdAt.getTime() ||
                a.id.localeCompare(b.id),
            )
            .slice(0, limit),
        ),
    ),
    itemsOf: jest.fn((_c: string, _u: string, ids: readonly string[]) =>
      Promise.resolve(ids.map((id) => ({ id }))),
    ),
    unreadTotal: jest.fn(() => Promise.resolve(3)),
  };
  const gateway = {
    hasConnections: jest.fn(() => true),
    hasSockets: jest.fn(() => true),
    emitToUser: jest.fn(
      (
        userId: string,
        _c: string,
        events: readonly { payload: { item: { id: string } } }[],
      ) => {
        if (options.live?.(userId) === false) return Promise.resolve(0);
        emitted.push({
          userId,
          ids: events.map((e) => e.payload.item.id),
        });
        return Promise.resolve(1);
      },
    ),
  };
  const push = {
    enabled: false,
    enqueue: jest.fn((): void => undefined),
  };
  const service = new NotificationFeedService(
    notifications as never,
    gateway as never,
    push as never,
  );
  return {
    service,
    emitted,
    gateway,
    push,
    notifications,
    setFeed: (rows: FeedRow[]) => {
      feed = rows;
    },
    addRow: (r: FeedRow) => {
      feed = [...feed, r];
    },
  };
}

describe('NotificationFeedService', () => {
  it('sends nothing that existed before the first run', async () => {
    const t = build();
    t.setFeed([row('old', 'u1', 30)]);
    await t.service.tick();
    expect(t.emitted).toEqual([]);
    expect(t.push.enqueue).not.toHaveBeenCalled();
  });

  it('never passes an empty or non-row id as the keyset position', async () => {
    const t = build();
    await t.service.tick();
    t.addRow(row('n1', 'u1', 0));
    await t.service.tick();
    for (const call of t.notifications.feedSince.mock.calls) {
      const after = call[2];
      if (after !== undefined) expect(after.id).not.toBe('');
    }
    expect(t.notifications.feedSince.mock.calls[0]?.[2]).toBeUndefined();
  });

  it('emits a new row once even though the overlap re-reads it', async () => {
    const t = build();
    await t.service.tick();
    t.addRow(row('n1', 'u1', 0));
    await t.service.tick();
    await t.service.tick();
    await t.service.tick();
    expect(t.emitted).toEqual([{ userId: 'u1', ids: ['n1'] }]);
  });

  it('emits a row that commits late (a long transaction) once', async () => {
    const t = build();
    await t.service.tick();
    t.addRow(row('fresh', 'u1', 0));
    await t.service.tick();
    // Created 60 s ago (transaction start), committed only now.
    t.addRow(row('late', 'u1', 60));
    await t.service.tick();
    await t.service.tick();
    expect(t.emitted.flatMap((e) => e.ids)).toEqual(['fresh', 'late']);
  });

  it('skips a person whose sockets are gone and still hands rows to push', async () => {
    const t = build();
    t.gateway.hasSockets.mockReturnValue(false);
    await t.service.tick();
    t.addRow(row('n1', 'u1', 0));
    await t.service.tick();
    expect(t.emitted).toEqual([]);
    expect(t.push.enqueue).toHaveBeenCalledTimes(1);
  });

  it('does not send to a session that is not live', async () => {
    const t = build({ live: (userId) => userId !== 'u1' });
    await t.service.tick();
    t.addRow(row('a', 'u1', 0));
    t.addRow(row('b', 'u2', 0));
    await t.service.tick();
    expect(t.emitted).toEqual([{ userId: 'u2', ids: ['b'] }]);
  });

  it('an error on one person does not stop the others', async () => {
    const t = build();
    t.notifications.itemsOf.mockImplementationOnce(() =>
      Promise.reject(new Error('boom')),
    );
    await t.service.tick();
    t.addRow(row('a', 'u1', 0));
    t.addRow(row('b', 'u2', 0));
    await t.service.tick();
    expect(t.emitted).toEqual([{ userId: 'u2', ids: ['b'] }]);
    expect(t.push.enqueue).toHaveBeenCalledTimes(1);
  });

  it('does nothing and forgets its place while nobody is connected and push is off', async () => {
    const t = build();
    t.gateway.hasConnections.mockReturnValue(false);
    t.addRow(row('n1', 'u1', 0));
    await t.service.tick();
    expect(t.notifications.feedSince).not.toHaveBeenCalled();
  });

  it('still reads new rows when more than a page of rows sit in the overlap window', async () => {
    const t = build();
    await t.service.tick();
    // 6,000 rows already handled, all inside the 150 s window.
    const many: FeedRow[] = Array.from({ length: 6_000 }, (_v, i) =>
      row('old' + String(i).padStart(5, '0'), 'u9', 100 - i / 100),
    );
    t.setFeed(many);
    for (let i = 0; i < 5; i += 1) await t.service.tick();
    t.addRow(row('fresh', 'u1', 0));
    await t.service.tick();
    await t.service.tick();
    const ids = t.emitted.flatMap((e) => e.ids);
    expect(ids.filter((id) => id === 'fresh')).toEqual(['fresh']);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('does not wait for push', async () => {
    const t = build();
    await t.service.tick();
    t.addRow(row('n1', 'u1', 0));
    await t.service.tick();
    expect(t.push.enqueue).toHaveBeenCalledTimes(1);
  });
});
