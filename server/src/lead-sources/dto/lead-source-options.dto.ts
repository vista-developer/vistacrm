import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { toBool } from '../../common/transforms';

export class LeadSourceOptionsDto {
  /** Filters and old leads need inactive sources too; pickers do not. */
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  includeInactive: boolean = false;
}
