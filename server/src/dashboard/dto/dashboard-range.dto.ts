import { IsOptional, Matches } from 'class-validator';
import { REPORT_DATE_PATTERN } from '../../reports/dto/report.dto';

const MSG_DATE = 'Enter a valid date';

/**
 * The dates of a desk table (plan 26 A2.12): both or neither (left out: company
 * today). The shape is checked here; real dates, order and the one-year limit
 * by `deskRange`, which names the field that is wrong.
 */
export class DashboardRangeDto {
  @IsOptional()
  @Matches(REPORT_DATE_PATTERN, { message: MSG_DATE })
  from?: string;

  @IsOptional()
  @Matches(REPORT_DATE_PATTERN, { message: MSG_DATE })
  to?: string;
}
