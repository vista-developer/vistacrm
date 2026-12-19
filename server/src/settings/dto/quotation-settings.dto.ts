import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  QUOTATION_EMAIL_MESSAGE_MAX,
  QUOTATION_EMAIL_SUBJECT_MAX,
  QUOTATION_TERMS_MAX,
} from '../../common/constants';
import { trimString } from '../../common/transforms';
import {
  QUOTATION_PREFIX_PATTERN,
  QUOTATION_VALIDITY_MAX,
  QUOTATION_VALIDITY_MIN,
} from '../quotation-settings';

/** Empty after trimming means no default terms. */
function trimToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** The whole QUOTATIONS setting, replaced in one save (plan 19, 4.2). */
export class QuotationSettingsDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(QUOTATION_PREFIX_PATTERN, {
    message: 'Use up to 10 letters or digits',
  })
  prefix!: string;

  @Type(() => Number)
  @IsInt()
  @Min(QUOTATION_VALIDITY_MIN)
  @Max(QUOTATION_VALIDITY_MAX)
  validityDays!: number;

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(QUOTATION_TERMS_MAX)
  terms?: string | null;

  @Transform(trimString)
  @IsString()
  @Length(1, QUOTATION_EMAIL_SUBJECT_MAX)
  emailSubject!: string;

  @Transform(trimString)
  @IsString()
  @Length(1, QUOTATION_EMAIL_MESSAGE_MAX)
  emailMessage!: string;

  /** The stamp last read; 409 when another save came first. */
  @IsOptional()
  @IsString()
  updatedAt?: string | null;
}
