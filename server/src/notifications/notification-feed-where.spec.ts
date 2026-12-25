import { feedWhere } from './notifications.service';

const T = new Date('2027-01-10T10:00:00.000Z');
const UUID = '0b8f3c1e-5d2a-4f6b-9a7c-1e2d3f4a5b6c';

describe('feedWhere', () => {
  it('uses createdAt only for the first-run position (no id)', () => {
    const where = feedWhere(T, { createdAt: T, id: null });
    expect(where).toEqual({ createdAt: { gte: T } });
    expect(JSON.stringify(where)).not.toContain('"id"');
  });

  it('uses createdAt only with no position', () => {
    expect(feedWhere(T)).toEqual({ createdAt: { gt: T } });
  });

  it('breaks ties by id once a real row id is known', () => {
    expect(feedWhere(T, { createdAt: T, id: UUID })).toEqual({
      OR: [{ createdAt: { gt: T } }, { createdAt: T, id: { gt: UUID } }],
    });
  });
});
