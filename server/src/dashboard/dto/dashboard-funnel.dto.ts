import { IsIn, IsOptional } from 'class-validator';
import {
  DASHBOARD_FUNNEL_PERIODS,
  type DashboardFunnelPeriod,
} from '../../common/constants';

export class DashboardFunnelDto {
  /** Left out: this month. The server works out the dates from company today. */
  @IsOptional()
  @IsIn(DASHBOARD_FUNNEL_PERIODS, { message: 'Choose a valid period' })
  period: DashboardFunnelPeriod = 'THIS_MONTH';
}
