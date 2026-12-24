import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
} from '@nestjs/common';
import { MSG_ROW_FAILED, isRowFailure, rowMessage, sum } from './import-batch';
import type { EvaluatedRow } from './import-evaluate';

describe('isRowFailure', () => {
  it('counts form errors and unique key races as a failed row', () => {
    expect(isRowFailure(new BadRequestException('x'))).toBe(true);
    expect(isRowFailure(new ForbiddenException())).toBe(true);
    expect(isRowFailure({ code: 'P2002' })).toBe(true);
    expect(isRowFailure({ code: 'P2003' })).toBe(true);
  });

  it('does not count a broken system as a failed row', () => {
    expect(isRowFailure(new InternalServerErrorException())).toBe(false);
    expect(isRowFailure(new Error('connection lost'))).toBe(false);
    expect(isRowFailure({ code: 'P1001' })).toBe(false);
  });
});

describe('rowMessage', () => {
  it('uses the form message for a planned error and a plain one otherwise', () => {
    expect(
      rowMessage(new BadRequestException('Enter a valid phone number')),
    ).toBe('Enter a valid phone number');
    expect(rowMessage({ code: 'P2002', message: 'secret@example.com' })).toBe(
      MSG_ROW_FAILED,
    );
    expect(rowMessage(new Error('secret@example.com'))).toBe(MSG_ROW_FAILED);
  });
});

describe('sum', () => {
  const ready: EvaluatedRow = {
    row: 1,
    kind: 'READY',
    parsed: { row: 1, problems: [], payload: {}, ownerId: null, keys: [] },
    errors: [],
  };
  const duplicate: EvaluatedRow = {
    row: 2,
    kind: 'DUPLICATE',
    parsed: null,
    errors: [],
  };
  const error: EvaluatedRow = {
    row: 3,
    kind: 'ERROR',
    parsed: null,
    errors: [],
  };

  it('counts added, skipped and failed rows; the cursor moves by their sum', () => {
    expect(sum([ready, duplicate, error, ready])).toEqual({
      inserted: 2,
      skipped: 1,
      failed: 1,
    });
    expect(sum([])).toEqual({ inserted: 0, skipped: 0, failed: 0 });
  });
});
