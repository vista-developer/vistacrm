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
import { TEAM_NAME_MAX_LENGTH } from '../../common/constants';
import { trimString } from '../../common/transforms';

export const TEAM_SORTS = ['name', '-name'] as const;
export type TeamSort = (typeof TEAM_SORTS)[number];

export class ListTeamsDto {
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
  @MaxLength(TEAM_NAME_MAX_LENGTH)
  search?: string;

  @IsOptional()
  @IsIn(TEAM_SORTS)
  sort: TeamSort = 'name';
}
