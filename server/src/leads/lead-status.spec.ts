import {
  MSG_NEEDS_NOTE,
  MSG_NEEDS_REASON,
  MSG_REASON_NOT_LISTED,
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

  it('junk needs one of its own reasons, replaces an old one, and lets the lead come back', () => {
    expect(() => resolveStatus(active, { status: 'JUNK' })).toThrow(
      MSG_NEEDS_REASON,
    );
    // The reason of an unqualified lead never carries over.
    expect(() => resolveStatus(excluded, { status: 'JUNK' })).toThrow(
      MSG_NEEDS_REASON,
    );
    expect(() =>
      resolveStatus(active, { status: 'JUNK', unqualifiedReason: 'NO_BUDGET' }),
    ).toThrow(MSG_REASON_NOT_LISTED);
    expect(() =>
      resolveStatus(active, {
        status: 'UNQUALIFIED',
        unqualifiedReason: 'COMPETITOR',
      }),
    ).toThrow(MSG_REASON_NOT_LISTED);
    const junk = {
      status: 'JUNK',
      unqualifiedReason: 'JOB_SEEKER',
      unqualifiedNote: null,
    } as const;
    expect(
      resolveStatus(excluded, {
        status: 'JUNK',
        unqualifiedReason: 'JOB_SEEKER',
      }),
    ).toEqual(junk);
    expect(resolveStatus(junk, { status: 'NEW' })).toEqual({
      status: 'NEW',
      unqualifiedReason: null,
      unqualifiedNote: null,
    });
  });

  it('keeps an older unqualified lead with a reason that is now for junk editable', () => {
    const old: StoredStatus = {
      status: 'UNQUALIFIED',
      unqualifiedReason: 'INVALID_DETAILS',
      unqualifiedNote: null,
    };
    expect(resolveStatus(old, { unqualifiedNote: 'Wrong number' })).toEqual({
      unqualifiedReason: 'INVALID_DETAILS',
      unqualifiedNote: 'Wrong number',
    });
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
