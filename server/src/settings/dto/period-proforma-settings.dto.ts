import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsISO8601,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { PERIOD_PROFORMA_DAYS_MAX } from '../../common/constants';

/** The whole PERIOD_PROFORMAS setting, replaced in one save (plan 23, 4.2). */
export class SavePeriodProformaSettingsDto {
  @IsBoolean()
  auto!: boolean;

  @Type(() => Number)
  @IsInt({ message: 'Choose 0 to 30 days' })
  @Min(0, { message: 'Choose 0 to 30 days' })
  @Max(PERIOD_PROFORMA_DAYS_MAX, { message: 'Choose 0 to 30 days' })
  daysBefore!: number;

  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'Enter a time like 09:00' })
  sendTime!: string;

  /** The stamp last read; 409 when another save came first. */
  @IsOptional()
  @IsISO8601()
  updatedAt?: string | null;
}
