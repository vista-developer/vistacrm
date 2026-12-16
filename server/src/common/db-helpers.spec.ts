import { hasCode, p2002Targets } from './db-helpers';

describe('p2002Targets', () => {
  it('reads the index name the Prisma 7 pg adapter reports', () => {
    const error = {
      code: 'P2002',
      meta: {
        driverAdapterError: {
          cause: {
            kind: 'UniqueConstraintViolation',
            constraint: { index: 'Contact_companyId_normalizedEmail_key' },
            table: 'Contact',
          },
        },
        table: 'Contact',
      },
    };
    expect(p2002Targets(error)).toEqual([
      'Contact_companyId_normalizedEmail_key',
    ]);
  });

  it('reads the field list when the adapter has no index name', () => {
    const error = {
      code: 'P2002',
      meta: {
        driverAdapterError: {
          cause: {
            kind: 'UniqueConstraintViolation',
            constraint: { fields: ['companyId', 'normalizedEmail'] },
          },
        },
      },
    };
    expect(p2002Targets(error)).toEqual(['companyId', 'normalizedEmail']);
  });

  it('still reads meta.target (array or string)', () => {
    expect(p2002Targets({ meta: { target: ['companyId', 'name'] } })).toEqual([
      'companyId',
      'name',
    ]);
    expect(p2002Targets({ meta: { target: 'User_email_key' } })).toEqual([
      'User_email_key',
    ]);
  });

  it('returns an empty list for an unknown shape', () => {
    expect(p2002Targets(undefined)).toEqual([]);
    expect(p2002Targets(new Error('x'))).toEqual([]);
    expect(p2002Targets({ meta: {} })).toEqual([]);
    expect(
      p2002Targets({ meta: { driverAdapterError: { cause: {} } } }),
    ).toEqual([]);
  });
});

describe('hasCode', () => {
  it('matches the code property only', () => {
    expect(hasCode({ code: 'P2002' }, 'P2002')).toBe(true);
    expect(hasCode({ code: 'P2025' }, 'P2002')).toBe(false);
    expect(hasCode(null, 'P2002')).toBe(false);
  });
});
