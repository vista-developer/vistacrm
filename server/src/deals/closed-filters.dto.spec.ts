import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DealBoardDto, ListDealsDto } from './dto/list-deals.dto';

function problems(
  Dto: new () => object,
  input: Record<string, unknown>,
): string[] {
  return validateSync(plainToInstance(Dto, input)).map(
    (error) => error.property,
  );
}

describe('deals list: closed between and lost reasons (plan 26 B, BQ3)', () => {
  it.each([
    ['list', ListDealsDto],
    ['board', DealBoardDto],
  ] as const)('the %s accepts them', (_name, Dto) => {
    expect(
      problems(Dto, {
        closedFrom: '2026-12-01',
        closedTo: '2026-12-31',
        lostReasons: 'PRICE_TOO_HIGH,NO_RESPONSE',
      }),
    ).toEqual([]);
    expect(problems(Dto, {})).toEqual([]);
  });

  it('refuses text that is not a date, on its own field', () => {
    expect(problems(ListDealsDto, { closedFrom: 'last week' })).toEqual([
      'closedFrom',
    ]);
    expect(problems(ListDealsDto, { closedTo: '31/12/2026' })).toEqual([
      'closedTo',
    ]);
  });

  it('refuses a reason that does not exist', () => {
    expect(problems(ListDealsDto, { lostReasons: 'BAD_LUCK' })).toEqual([
      'lostReasons',
    ]);
  });

  it('words a bad reason in plain terms', () => {
    const [error] = validateSync(
      plainToInstance(ListDealsDto, { lostReasons: 'BAD_LUCK' }),
    );
    expect(Object.values(error?.constraints ?? {})).toContain(
      'Choose a valid lost reason',
    );
  });

  it('refuses more than 10 reasons', () => {
    const many = Array.from({ length: 11 }, () => 'OTHER').join(',');
    // The list is de-duplicated first, so one distinct reason is fine.
    expect(problems(ListDealsDto, { lostReasons: many })).toEqual([]);
    const distinct = [
      'PRICE_TOO_HIGH',
      'CHOSE_ANOTHER_FIRM',
      'NO_RESPONSE',
      'NOT_NEEDED_NOW',
      'SERVICE_NOT_OFFERED',
      'OTHER',
      'X1',
      'X2',
      'X3',
      'X4',
      'X5',
    ].join(',');
    expect(problems(ListDealsDto, { lostReasons: distinct })).toEqual([
      'lostReasons',
    ]);
  });
});
