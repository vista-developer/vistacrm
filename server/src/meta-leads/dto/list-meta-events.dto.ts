import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { toList } from '../../common/transforms';
import { MetaEventStatus } from '../../generated/prisma/client';

/** Newest first; no `sort` or `search`, like the audit log (plan 28, 4.3). */
export class ListMetaEventsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 25;

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(4)
  @IsEnum(MetaEventStatus, { each: true })
  statuses?: MetaEventStatus[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  formIds?: string[];

  @IsOptional()
  @IsIn(['true'])
  failedOnly?: 'true';
}
