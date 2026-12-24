import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DashboardLeadsByOwnerDto } from './dashboard-leads-by-owner.dto';

describe('DashboardLeadsByOwnerDto', () => {
  it('defaults to today', () => {
    expect(plainToInstance(DashboardLeadsByOwnerDto, {}).period).toBe('TODAY');
  });

  it.each(['TODAY', 'THIS_MONTH', 'LAST_MONTH'])('accepts %s', (period) => {
    expect(
      validateSync(plainToInstance(DashboardLeadsByOwnerDto, { period })),
    ).toEqual([]);
  });

  it('refuses another period with a plain message', () => {
    const [error] = validateSync(
      plainToInstance(DashboardLeadsByOwnerDto, { period: 'LAST_3_MONTHS' }),
    );
    expect(Object.values(error?.constraints ?? {})).toEqual([
      'Choose a valid period',
    ]);
  });
});
