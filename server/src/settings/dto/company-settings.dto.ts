import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  collapseEach,
  collapseSpaces,
  emptyToNull,
} from '../../common/transforms';
import {
  COMPANY_ADDRESS_LINE_MAX,
  COMPANY_ADDRESS_LINES_MAX,
  COMPANY_EMAIL_MAX,
  COMPANY_LEGAL_NAME_MAX,
  COMPANY_LEGAL_NAME_MIN,
  COMPANY_WEBSITE_MAX,
} from '../company-profile';

/** Spaces and dashes dropped; empty means none. */
function stripTrn({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const stripped = value.replace(/[\s-]/g, '');
  return stripped === '' ? null : stripped;
}

/** The COMPANY_PROFILE and the VAT rate, saved together (plan 19, 4.2). */
export class CompanySettingsDto {
  @Transform(collapseSpaces)
  @IsString()
  @Length(COMPANY_LEGAL_NAME_MIN, COMPANY_LEGAL_NAME_MAX)
  legalName!: string;

  @Transform(collapseEach)
  @IsArray()
  @ArrayMaxSize(COMPANY_ADDRESS_LINES_MAX)
  @IsString({ each: true })
  @Length(1, COMPANY_ADDRESS_LINE_MAX, { each: true })
  addressLines!: string[];

  @IsOptional()
  @Transform(stripTrn)
  @IsString()
  @Matches(/^\d{15}$/, { message: 'TRN must be 15 digits' })
  trn?: string | null;

  /** Checked and turned into E.164 by the service. */
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  /** Up to two more numbers; each is checked and turned into E.164 by the service. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  additionalPhones?: string[];

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() === ''
      ? null
      : typeof value === 'string'
        ? value.trim().toLowerCase()
        : value,
  )
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(COMPANY_EMAIL_MAX)
  email?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() === ''
      ? null
      : typeof value === 'string'
        ? value.trim().toLowerCase()
        : value,
  )
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(COMPANY_EMAIL_MAX)
  privacyEmail?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(COMPANY_WEBSITE_MAX)
  website?: string | null;

  @Type(() => String)
  @IsString()
  @Matches(/^\d{1,3}(\.\d{1,2})?$/, { message: 'Enter a rate like 5 or 7.5' })
  vatRate!: string;

  /** The stamp last read; 409 when another save came first. */
  @IsOptional()
  @IsString()
  updatedAt?: string | null;
}
