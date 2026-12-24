import { IsIn, IsOptional } from 'class-validator';
import {
  DASHBOARD_LEADS_BY_OWNER_PERIODS,
  type DashboardLeadsByOwnerPeriod,
} from '../../common/constants';

export class DashboardLeadsByOwnerDto {
  /** Left out: today. The server works out the dates from company today. */
  @IsOptional()
  @IsIn(DASHBOARD_LEADS_BY_OWNER_PERIODS, { message: 'Choose a valid period' })
  period: DashboardLeadsByOwnerPeriod = 'TODAY';
}
