import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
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
  QUANTITY_PATTERN,
  QUOTATION_ATTENTION_MAX,
  QUOTATION_DECISION_NOTE_MAX,
  QUOTATION_EMAIL_MESSAGE_MAX,
  QUOTATION_EMAIL_SUBJECT_MAX,
  QUOTATION_ITEM_DESCRIPTION_MAX,
  QUOTATION_ITEM_NAME_MAX,
  QUOTATION_ITEMS_MAX,
  QUOTATION_SEND_TO_MAX,
  TEMPLATE_BLOCKS_MAX,
  QUOTATION_FIELD_MAX,
} from '../../common/constants';
import { AMOUNT_PATTERN } from '../../common/money';
import {
  collapseSpaces,
  collapseToNull,
  lowerCaseId,
  lowerCaseIds,
} from '../../common/transforms';
import { BillingInterval, VatMode } from '../../generated/prisma/client';
import { SUPPORTED_CURRENCIES } from '../../settings/currencies';

const SUPPORTED_CODES: readonly string[] = Object.keys(SUPPORTED_CURRENCIES);
const AMOUNT_MESSAGE = 'Enter an amount like 12500 or 12500.50';
const QUANTITY_MESSAGE = 'Enter a quantity like 1 or 2.5';
const CURRENCY_MESSAGE = 'Choose one of the active currencies';

/** Trim; spaces and tabs collapse but line breaks stay; empty becomes null. */
function trimKeepBreaks({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const cleaned = value
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .trim();
  return cleaned === '' ? null : cleaned;
}

/** Trim; empty becomes null. Line breaks stay. */
function trimToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** The money fields every line carries, also used by the totals preview. */
export class QuotationAmountsDto {
  @IsString()
  @Matches(QUANTITY_PATTERN, { message: QUANTITY_MESSAGE })
  quantity!: string;

  @IsString()
  @Matches(AMOUNT_PATTERN, { message: AMOUNT_MESSAGE })
  unitPrice!: string;

  @IsEnum(VatMode)
  vatMode!: VatMode;

  /** Left out: no discount. */
  @IsOptional()
  @IsString()
  @Matches(AMOUNT_PATTERN, { message: AMOUNT_MESSAGE })
  discount?: string;
}

/**
 * One line of a draft. `id` keeps an existing line with its catalog copy;
 * `serviceId` or `packageId` adds a catalog line (name and text come from the
 * catalog); neither adds a custom line. No total, net or VAT is ever sent.
 */
export class QuotationLineDto extends QuotationAmountsDto {
  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  id?: string;

  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  serviceId?: string;

  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  packageId?: string;

  /** Required on a custom line; refused on a catalog line. */
  @IsOptional()
  @Transform(collapseSpaces)
  @IsString()
  @Length(1, QUOTATION_ITEM_NAME_MAX)
  name?: string;

  /** Null clears. Left out on a new catalog line: the catalog's description. */
  @IsOptional()
  @Transform(trimKeepBreaks)
  @IsString()
  @MaxLength(QUOTATION_ITEM_DESCRIPTION_MAX)
  description?: string | null;
}

export class UpdateQuotationDto {
  @ValidateIf((_o, value) => value !== undefined)
  @IsIn(SUPPORTED_CODES, { message: CURRENCY_MESSAGE })
  currency?: string;

  @ValidateIf((_o, value) => value !== undefined)
  @IsEnum(BillingInterval)
  billingInterval?: BillingInterval;

  @ValidateIf((_o, value) => value !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter a valid date' })
  @IsISO8601({ strict: true }, { message: 'Enter a valid date' })
  validUntil?: string;

  /** Null clears. */
  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(QUOTATION_ATTENTION_MAX)
  attentionName?: string | null;

  /** Null clears. */
  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(QUOTATION_FIELD_MAX)
  serviceTitle?: string | null;

  /** Null clears. */
  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(QUOTATION_FIELD_MAX)
  contractPeriod?: string | null;

  /**
   * Blocks of the quotation's own copy of the section. Only the shape is
   * checked here; the service checks every block and answers with the path of
   * each problem (`intro[0].text`).
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TEMPLATE_BLOCKS_MAX)
  intro?: unknown[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TEMPLATE_BLOCKS_MAX)
  scope?: unknown[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TEMPLATE_BLOCKS_MAX)
  terms?: unknown[];

  /** When sent, replaces every line; array order is the line order. */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(QUOTATION_ITEMS_MAX)
  @ValidateNested({ each: true })
  @Type(() => QuotationLineDto)
  items?: QuotationLineDto[];
}

/** The template is optional: absent means the company's default template. */
export class CreateQuotationDto {
  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  templateId?: string;
}

export class ApplyQuotationTemplateDto {
  @Transform(lowerCaseId)
  @IsUUID('4')
  templateId!: string;
}

export class PreviewQuotationTotalsDto {
  @IsIn(SUPPORTED_CODES, { message: CURRENCY_MESSAGE })
  currency!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(QUOTATION_ITEMS_MAX)
  @ValidateNested({ each: true })
  @Type(() => QuotationAmountsDto)
  lines!: QuotationAmountsDto[];
}

export class SendQuotationDto {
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

  /** Put the online link in the email (plan 19b). Default true. */
  @IsOptional()
  @IsBoolean()
  includeLink?: boolean;

  /** Let the client pay online (plan 19b, part B). Unchanged when omitted. */
  @IsOptional()
  @IsBoolean()
  allowPayment?: boolean;
}

/** The staff switch of the active link. */
export class UpdateQuotationLinkDto {
  @IsBoolean()
  allowPayment!: boolean;
}

export class DecideQuotationDto {
  @IsIn(['ACCEPTED', 'REJECTED'])
  status!: 'ACCEPTED' | 'REJECTED';

  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(QUOTATION_DECISION_NOTE_MAX)
  note?: string | null;
}
