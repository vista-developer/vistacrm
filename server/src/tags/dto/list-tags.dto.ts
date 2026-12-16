import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { TAG_NAME_MAX_LENGTH } from '../../common/constants';
import { trimString } from '../../common/transforms';

export const TAG_SORTS = ['name', '-name'] as const;
export type TagSort = (typeof TAG_SORTS)[number];

export class ListTagsDto {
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
  limit: number = 50;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(TAG_NAME_MAX_LENGTH)
  search?: string;

  @IsOptional()
  @IsIn(TAG_SORTS)
  sort: TagSort = 'name';
}
