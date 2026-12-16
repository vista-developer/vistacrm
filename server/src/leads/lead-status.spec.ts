import {
  MSG_NEEDS_NOTE,
  MSG_NEEDS_REASON,
  MSG_REASON_ONLY_UNQUALIFIED,
  resolveStatus,
  type StoredStatus,
} from './lead-status';

const active: StoredStatus = {
  status: 'NEW',
  unqualifiedReason: null,
  unqualifiedNote: null,
};
const excluded: StoredStatus = {
  status: 'UNQUALIFIED',
  unqualifiedReason: 'OTHER',
  unqualifiedNote: 'Existing context',
};

describe('resolveStatus', () => {
  it('allows transitions between active statuses and skips unrelated fields', () => {
    expect(resolveStatus(active, {})).toEqual({});
    expect(resolveStatus(active, { status: 'QUALIFIED' })).toEqual({
      status: 'QUALIFIED',
    });
    expect(
      resolveStatus({ ...active, status: 'QUALIFIED' }, { status: 'NEW' }),
    ).toEqual({ status: 'NEW' });
  });

  it('requires a reason on entry and a note for Other', () => {
    expect(() => resolveStatus(active, { status: 'UNQUALIFIED' })).toThrow(
      MSG_NEEDS_REASON,
    );
    expect(() =>
      resolveStatus(active, {
        status: 'UNQUALIFIED',
        unqualifiedReason: 'OTHER',
      }),
    ).toThrow(MSG_NEEDS_NOTE);
    expect(() => resolveStatus(excluded, { unqualifiedNote: null })).toThrow(
      MSG_NEEDS_NOTE,
    );
    expect(
      resolveStatus(active, {
        status: 'UNQUALIFIED',
        unqualifiedReason: 'NO_BUDGET',
      }),
    ).toEqual({
      status: 'UNQUALIFIED',
      unqualifiedReason: 'NO_BUDGET',
      unqualifiedNote: null,
    });
  });

  it('keeps a stored note until explicitly changed and clears both fields on reopening', () => {
    expect(resolveStatus(excluded, { unqualifiedReason: 'NO_BUDGET' })).toEqual(
      {
        unqualifiedReason: 'NO_BUDGET',
        unqualifiedNote: 'Existing context',
      },
    );
    expect(
      resolveStatus(excluded, { unqualifiedNote: 'Revised context' }),
    ).toEqual({
      unqualifiedReason: 'OTHER',
      unqualifiedNote: 'Revised context',
    });
    expect(resolveStatus(excluded, { status: 'CONTACTED' })).toEqual({
      status: 'CONTACTED',
      unqualifiedReason: null,
      unqualifiedNote: null,
    });
  });

  it('rejects a reason or note supplied for another status', () => {
    expect(() =>
      resolveStatus(active, { unqualifiedReason: 'NO_BUDGET' }),
    ).toThrow(MSG_REASON_ONLY_UNQUALIFIED);
    expect(() => resolveStatus(active, { unqualifiedNote: null })).toThrow(
      MSG_REASON_ONLY_UNQUALIFIED,
    );
  });
});
