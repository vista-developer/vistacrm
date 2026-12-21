import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PROFORMA_LIST_MAX_LIMIT } from '../../common/constants';
import {
  MAX_LIST_FILTER_ITEMS,
  lowerCaseIds,
  toList,
  trimString,
} from '../../common/transforms';
import { PROFORMA_STATES, type ProformaState } from '../proforma-status';

export const PROFORMA_SORTS = [
  'number',
  '-number',
  'createdAt',
  '-createdAt',
  'dueOn',
  '-dueOn',
  'sentAt',
  '-sentAt',
] as const;
export type ProformaSort = (typeof PROFORMA_SORTS)[number];

function toLowerList(params: { value: unknown }): unknown {
  return lowerCaseIds({ value: toList(params) });
}

/** No sort by total: it would mix currencies. */
export class ListProformasDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PROFORMA_LIST_MAX_LIMIT)
  limit: number = 25;

  /** Number, deal title or company name. */
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(PROFORMA_STATES.length)
  @IsIn(PROFORMA_STATES, { each: true })
  states?: ProformaState[];

  /** The deal owner. */
  @IsOptional()
  @Transform(toLowerList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsUUID('4', { each: true })
  ownerIds?: string[];

  @IsOptional()
  @IsIn(PROFORMA_SORTS)
  sort: ProformaSort = '-createdAt';
}
