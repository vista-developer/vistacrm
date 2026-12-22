import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  PROFORMA_NOTE_MAX,
  PROFORMA_PAID_REFERENCE_MAX,
  QUOTATION_ATTENTION_MAX,
  QUOTATION_EMAIL_MESSAGE_MAX,
  QUOTATION_EMAIL_SUBJECT_MAX,
  QUOTATION_ITEMS_MAX,
  QUOTATION_SEND_TO_MAX,
} from '../../common/constants';
import {
  collapseSpaces,
  collapseToNull,
  emptyToNull,
  lowerCaseIds,
} from '../../common/transforms';
import { PaymentMethod, ProformaPurpose } from '../../generated/prisma/client';
import { QuotationLineDto } from '../../quotations/dto/quotation-fields.dto';

const DATE_MESSAGE = 'Enter a valid date';
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Create from a deal. Nothing else is accepted: the source quotation, the
 * currency, the billing interval, the lines and every amount come from the
 * server.
 */
export class CreateProformaDto {
  @IsEnum(ProformaPurpose)
  purpose!: ProformaPurpose;

  /** Required for LATER_PERIOD, refused for FIRST_PAYMENT (checked in the service). */
  @ValidateIf((_object, value) => value !== undefined)
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  periodStart?: string;
}

/** A draft's fields; at least one. */
export class UpdateProformaDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  periodStart?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  dueOn?: string;

  /** Null clears. */
  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(QUOTATION_ATTENTION_MAX)
  attentionName?: string | null;

  /** Null clears. */
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(PROFORMA_NOTE_MAX)
  note?: string | null;

  /** When sent, replaces every line; array order is the line order. */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(QUOTATION_ITEMS_MAX)
  @ValidateNested({ each: true })
  @Type(() => QuotationLineDto)
  items?: QuotationLineDto[];
}

export class SendProformaDto {
  @Transform(lowerCaseIds)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(QUOTATION_SEND_TO_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  contactIds!: string[];

  @Transform(collapseSpaces)
  @IsString()
  @Length(1, QUOTATION_EMAIL_SUBJECT_MAX)
  subject!: string;

  /** Plain text; the template escapes it. */
  @IsString()
  @IsNotEmpty()
  @Length(1, QUOTATION_EMAIL_MESSAGE_MAX)
  message!: string;

  @IsOptional()
  @IsBoolean()
  copyMe?: boolean;

  /** Put the online link in the email. Default true. */
  @IsOptional()
  @IsBoolean()
  includeLink?: boolean;

  /** Let the client pay online. Unchanged when omitted. */
  @IsOptional()
  @IsBoolean()
  allowPayment?: boolean;
}

/** The staff switch of the active link. */
export class UpdateProformaLinkDto {
  @IsBoolean()
  allowPayment!: boolean;
}

export class MarkProformaPaidDto {
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  paidOn!: string;

  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  /** Null or empty: none. */
  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(PROFORMA_PAID_REFERENCE_MAX)
  reference?: string | null;
}
