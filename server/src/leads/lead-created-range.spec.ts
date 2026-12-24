import { createdRangeWhere } from './lead-created-range';

const ZONE = 'Asia/Dubai';

function inRange(
  where: ReturnType<typeof createdRangeWhere>,
  instant: string,
): boolean {
  const filter = (where as { createdAt: { gte?: Date; lt?: Date } } | null)
    ?.createdAt;
  if (filter === undefined) return true;
  const at = new Date(instant).getTime();
  return (
    (filter.gte === undefined || at >= filter.gte.getTime()) &&
    (filter.lt === undefined || at < filter.lt.getTime())
  );
}

function refusal(action: () => unknown): { field: string; message: string } {
  try {
    action();
  } catch (error) {
    const body = (error as { getResponse: () => unknown }).getResponse() as {
      message: string;
      fieldErrors: Record<string, string[]>;
    };
    const field = Object.keys(body.fieldErrors)[0] ?? '';
    return { field, message: body.message };
  }
  throw new Error('Expected a refusal');
}

describe('createdRangeWhere', () => {
  it('has no filter when neither date is given', () => {
    expect(createdRangeWhere({}, ZONE)).toBeNull();
  });

  it('puts a lead added at 20:30 UTC on 31 Dec into 1 Jan in Dubai', () => {
    const january = createdRangeWhere(
      { createdFrom: '2027-01-01', createdTo: '2027-01-31' },
      ZONE,
    );
    const december = createdRangeWhere(
      { createdFrom: '2026-12-01', createdTo: '2026-12-31' },
      ZONE,
    );
    expect(inRange(january, '2026-12-31T20:30:00Z')).toBe(true);
    expect(inRange(december, '2026-12-31T20:30:00Z')).toBe(false);
    // The last minute of 31 Jan in Dubai (19:59 UTC) is in; the next minute is not.
    expect(inRange(january, '2027-01-31T19:59:00Z')).toBe(true);
    expect(inRange(january, '2027-01-31T20:00:00Z')).toBe(false);
  });

  it('treats createdTo as inclusive and a single day as one day', () => {
    const day = createdRangeWhere(
      { createdFrom: '2026-12-23', createdTo: '2026-12-23' },
      ZONE,
    );
    expect(inRange(day, '2026-12-22T20:00:00Z')).toBe(true);
    expect(inRange(day, '2026-12-23T19:59:59Z')).toBe(true);
    expect(inRange(day, '2026-12-23T20:00:00Z')).toBe(false);
  });

  it('accepts one open end', () => {
    const from = createdRangeWhere({ createdFrom: '2026-12-23' }, ZONE);
    const to = createdRangeWhere({ createdTo: '2026-12-23' }, ZONE);
    expect(inRange(from, '2030-01-01T00:00:00Z')).toBe(true);
    expect(inRange(from, '2026-12-22T19:59:59Z')).toBe(false);
    expect(inRange(to, '2000-01-01T00:00:00Z')).toBe(true);
    expect(inRange(to, '2026-12-23T20:00:00Z')).toBe(false);
  });

  it('refuses an impossible date on its own field', () => {
    expect(
      refusal(() => createdRangeWhere({ createdFrom: '2026-02-30' }, ZONE)),
    ).toEqual({ field: 'createdFrom', message: 'Enter a valid date' });
    expect(
      refusal(() => createdRangeWhere({ createdTo: '2026-13-01' }, ZONE)),
    ).toEqual({ field: 'createdTo', message: 'Enter a valid date' });
  });

  it('refuses an end before the start on createdTo', () => {
    expect(
      refusal(() =>
        createdRangeWhere(
          { createdFrom: '2026-12-10', createdTo: '2026-12-09' },
          ZONE,
        ),
      ),
    ).toEqual({
      field: 'createdTo',
      message: 'Choose a date on or after the first date',
    });
  });
});
