import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DashboardFunnelDto } from './dashboard-funnel.dto';

describe('DashboardFunnelDto', () => {
  it('defaults to this month', () => {
    const dto = plainToInstance(DashboardFunnelDto, {});
    expect(dto.period).toBe('THIS_MONTH');
    expect(validateSync(dto)).toEqual([]);
  });

  it.each(['THIS_MONTH', 'LAST_MONTH', 'LAST_3_MONTHS'])(
    'accepts %s',
    (period) => {
      expect(
        validateSync(plainToInstance(DashboardFunnelDto, { period })),
      ).toEqual([]);
    },
  );

  it('refuses any other period with a plain message', () => {
    const [error] = validateSync(
      plainToInstance(DashboardFunnelDto, { period: 'LAST_YEAR' }),
    );
    expect(error?.property).toBe('period');
    expect(Object.values(error?.constraints ?? {})).toEqual([
      'Choose a valid period',
    ]);
  });
});
