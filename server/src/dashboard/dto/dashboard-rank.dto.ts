import { IsIn, IsOptional } from 'class-validator';
import {
  DASHBOARD_RANK_PERIODS,
  type DashboardRankPeriod,
} from '../../common/constants';

export class DashboardRankDto {
  /** Left out: this quarter. The server works out the dates from company today. */
  @IsOptional()
  @IsIn(DASHBOARD_RANK_PERIODS, { message: 'Choose a valid period' })
  period: DashboardRankPeriod = 'THIS_QUARTER';
}
