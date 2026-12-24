import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { toList, MAX_LIST_FILTER_ITEMS } from '../../common/transforms';
import { ImportEntity, ImportStatus } from '../../generated/prisma/client';

const ENTITIES: readonly ImportEntity[] = Object.values(ImportEntity);
const STATUSES: readonly ImportStatus[] = Object.values(ImportStatus);

export class ListImportsDto {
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
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(ENTITIES, { each: true, message: 'Choose a valid type' })
  entities?: ImportEntity[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(STATUSES, { each: true, message: 'Choose a valid status' })
  statuses?: ImportStatus[];

  /** Only narrows: people the reader may not see never appear. */
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true, message: 'Choose a valid person' })
  createdByIds?: string[];
}
