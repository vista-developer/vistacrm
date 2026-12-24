import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  SEARCH_DEFAULT_LIMIT,
  SEARCH_GROUP_MAX_LIMIT,
  SEARCH_MAX_LENGTH,
  SEARCH_MIN_LENGTH,
} from '../../common/constants';
import { trimString } from '../../common/transforms';

export class SearchQueryDto {
  @Transform(trimString)
  @IsString({ message: 'Type at least 2 characters' })
  @MinLength(SEARCH_MIN_LENGTH, { message: 'Type at least 2 characters' })
  @MaxLength(SEARCH_MAX_LENGTH, {
    message: 'Search text is too long',
  })
  q!: string;

  /** Items per group. */
  @Type(() => Number)
  @IsInt({ message: 'Choose a valid limit' })
  @Min(1, { message: 'Choose a valid limit' })
  @Max(SEARCH_GROUP_MAX_LIMIT, { message: 'Choose a valid limit' })
  limit: number = SEARCH_DEFAULT_LIMIT;
}
