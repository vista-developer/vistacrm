import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DashboardRankDto } from './dashboard-rank.dto';

describe('DashboardRankDto', () => {
  it('defaults to this quarter', () => {
    expect(plainToInstance(DashboardRankDto, {}).period).toBe('THIS_QUARTER');
  });

  it.each(['THIS_QUARTER', 'THIS_YEAR'])('accepts %s', (period) => {
    expect(validateSync(plainToInstance(DashboardRankDto, { period }))).toEqual(
      [],
    );
  });

  it('refuses another period with a plain message', () => {
    const [error] = validateSync(
      plainToInstance(DashboardRankDto, { period: 'TODAY' }),
    );
    expect(Object.values(error?.constraints ?? {})).toEqual([
      'Choose a valid period',
    ]);
  });
});
