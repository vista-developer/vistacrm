import { BadRequestException } from '@nestjs/common';
import { createdAtRange } from './created-range';

describe('createdAtRange', () => {
  it('turns company days into instants, to inclusive, in Dubai', () => {
    const range = createdAtRange(
      { createdFrom: '2027-01-01', createdTo: '2027-01-31' },
      'Asia/Dubai',
    );
    expect(range?.createdAt.gte?.toISOString()).toBe(
      '2026-12-31T20:00:00.000Z',
    );
    expect(range?.createdAt.lt?.toISOString()).toBe('2027-01-31T20:00:00.000Z');
  });

  it('is null with no dates and takes one end alone', () => {
    expect(createdAtRange({}, 'UTC')).toBeNull();
    const open = createdAtRange({ createdFrom: '2026-12-01' }, 'UTC');
    expect(open?.createdAt.lt).toBeUndefined();
  });

  it('refuses a range that ends before it starts, or a date that is not real', () => {
    expect(() =>
      createdAtRange(
        { createdFrom: '2026-12-10', createdTo: '2026-12-09' },
        'UTC',
      ),
    ).toThrow(BadRequestException);
    expect(() => createdAtRange({ createdTo: '2026-02-30' }, 'UTC')).toThrow(
      BadRequestException,
    );
  });
});
