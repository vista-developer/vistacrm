import { ConflictException, NotFoundException } from '@nestjs/common';
import { classifySkipped, noRecordsMoved } from './ownership.types';

describe('ownership results', () => {
  it('classifies invisible, changed and already assigned records', () => {
    const records = [
      { id: 'hidden', ownerId: 'old' },
      { id: 'changed', ownerId: 'old' },
      { id: 'same', ownerId: 'new' },
      { id: 'changed-to-target', ownerId: 'old' },
    ];
    const visible = [
      { id: 'changed', ownerId: 'other' },
      { id: 'same', ownerId: 'new' },
      { id: 'changed-to-target', ownerId: 'new' },
    ];
    expect(classifySkipped(records, visible, 'new')).toEqual([
      { id: 'hidden', reason: 'NOT_FOUND' },
      { id: 'changed', reason: 'OWNER_CHANGED' },
      { id: 'same', reason: 'SAME_OWNER' },
      { id: 'changed-to-target', reason: 'OWNER_CHANGED' },
    ]);
  });

  it('names leads in missing-record errors', () => {
    const missing = { id: 'missing', reason: 'NOT_FOUND' } as const;
    expect(noRecordsMoved('LEADS', [missing]).message).toBe('Lead not found');
    expect(
      noRecordsMoved('LEADS', [missing, { ...missing, id: 'second' }]).message,
    ).toBe('Leads not found');
  });

  it('names deals in missing-record errors', () => {
    const missing = { id: 'missing', reason: 'NOT_FOUND' } as const;
    expect(noRecordsMoved('DEALS', [missing]).message).toBe('Deal not found');
    expect(
      noRecordsMoved('DEALS', [missing, { ...missing, id: 'second' }]).message,
    ).toBe('Deals not found');
  });

  it('returns a generic 404 for all invisible records and a specific 409 for conflicts', () => {
    const invisible = { id: 'hidden', reason: 'NOT_FOUND' } as const;
    const unchanged = { id: 'same', reason: 'SAME_OWNER' } as const;
    const changed = { id: 'stale', reason: 'OWNER_CHANGED' } as const;
    expect(noRecordsMoved('ACCOUNTS', [invisible])).toBeInstanceOf(
      NotFoundException,
    );
    expect(noRecordsMoved('CONTACTS', [invisible, unchanged])).toEqual(
      new ConflictException(
        'The selected records are already assigned to this person.',
      ),
    );
    expect(noRecordsMoved('CONTACTS', [invisible, unchanged, changed])).toEqual(
      new ConflictException(
        'Someone just changed the assignment. Reload and try again.',
      ),
    );
  });
});
