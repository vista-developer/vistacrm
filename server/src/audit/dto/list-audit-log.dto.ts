import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { AUDIT_LOG_MAX_LIMIT } from '../../common/constants';
import { MAX_LIST_FILTER_ITEMS, toList } from '../../common/transforms';
import { AuditEntity } from '../../generated/prisma/client';
import { AUDIT_KINDS, type AuditKind } from '../audit-kinds';

const PAGE_MESSAGE = 'Choose a valid page';
const LIMIT_MESSAGE = `Show at most ${AUDIT_LOG_MAX_LIMIT} rows per page`;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ACTOR_PATTERN =
  /^(?:system|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;
const ENTITIES: readonly AuditEntity[] = Object.values(AuditEntity);

export class ListAuditLogDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: PAGE_MESSAGE })
  @Min(1, { message: PAGE_MESSAGE })
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: LIMIT_MESSAGE })
  @Min(1, { message: LIMIT_MESSAGE })
  @Max(AUDIT_LOG_MAX_LIMIT, { message: LIMIT_MESSAGE })
  limit: number = 50;

  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Enter a valid date' })
  from?: string;

  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Enter a valid date' })
  to?: string;

  /** User ids, or the word `system` for rows nobody signed in made. */
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @Matches(ACTOR_PATTERN, { each: true, message: 'Choose a valid person' })
  actorIds?: string[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(ENTITIES, { each: true, message: 'Choose a valid record type' })
  entities?: AuditEntity[];

  @IsOptional()
  @Transform(toList)
  @IsArray()
  @ArrayMaxSize(MAX_LIST_FILTER_ITEMS)
  @IsIn(AUDIT_KINDS, { each: true, message: 'Choose a valid kind of change' })
  kinds?: AuditKind[];

  @IsOptional()
  @IsUUID('4')
  entityId?: string;
}
