import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DashboardRangeDto } from './dashboard-range.dto';

const errors = (fields: object): number =>
  validateSync(plainToInstance(DashboardRangeDto, fields)).length;

describe('DashboardRangeDto', () => {
  it('accepts no dates or two dates', () => {
    expect(errors({})).toBe(0);
    expect(errors({ from: '2026-12-01', to: '2026-12-24' })).toBe(0);
  });

  it('refuses a malformed date with a plain message', () => {
    const [error] = validateSync(
      plainToInstance(DashboardRangeDto, { from: '24/12/2026' }),
    );
    expect(Object.values(error?.constraints ?? {})).toEqual([
      'Enter a valid date',
    ]);
    expect(errors({ to: 'today' })).toBe(1);
  });
});
