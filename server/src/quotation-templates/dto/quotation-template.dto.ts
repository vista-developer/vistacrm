import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  QUOTATION_TEMPLATES_LIST_MAX_LIMIT,
  TEMPLATE_DESCRIPTION_MAX,
  TEMPLATE_NAME_MAX,
} from '../../common/constants';
import {
  collapseSpaces,
  emptyToNull,
  lowerCaseId,
  trimString,
} from '../../common/transforms';
import { QuotationPricingStyle } from '../../generated/prisma/client';

const PREFIX_MESSAGE = 'Use up to 10 letters or digits';
const COLOR_MESSAGE = 'Enter a colour like #1E9E4F';
const upper = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const upperOrNull = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim().toUpperCase();
  return trimmed === '' ? null : trimmed;
};

export const TEMPLATE_SORTS = [
  'name',
  '-name',
  'updatedAt',
  '-updatedAt',
] as const;
export type TemplateSort = (typeof TEMPLATE_SORTS)[number];

export class ListQuotationTemplatesDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(QUOTATION_TEMPLATES_LIST_MAX_LIMIT)
  limit: number = 50;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'ARCHIVED'])
  view: 'ACTIVE' | 'ARCHIVED' = 'ACTIVE';

  /** Default: the default template first, then by name. */
  @IsOptional()
  @IsIn(TEMPLATE_SORTS)
  sort?: TemplateSort;
}

export class CreateQuotationTemplateDto {
  @Transform(collapseSpaces)
  @IsString()
  @Length(1, TEMPLATE_NAME_MAX)
  name!: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(TEMPLATE_DESCRIPTION_MAX)
  description?: string | null;
}

export class DuplicateQuotationTemplateDto {
  @Transform(collapseSpaces)
  @IsString()
  @Length(1, TEMPLATE_NAME_MAX)
  name!: string;
}

/** Each slot: a library image id, or null to clear it. */
export class TemplateImagesDto {
  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  cover?: string | null;

  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  watermark?: string | null;

  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  clientLogos?: string | null;

  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  footerStrip?: string | null;

  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  qrCode?: string | null;
}

export class UpdateQuotationTemplateDto {
  @ValidateIf((_, value) => value !== undefined)
  @Transform(collapseSpaces)
  @IsString()
  @Length(1, TEMPLATE_NAME_MAX)
  name?: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(TEMPLATE_DESCRIPTION_MAX)
  description?: string | null;

  /** Null clears: the Settings > Quotations prefix applies. */
  @IsOptional()
  @Transform(upperOrNull)
  @IsString()
  @Matches(/^[A-Z0-9]{1,10}$/, { message: PREFIX_MESSAGE })
  numberPrefix?: string | null;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(upper)
  @Matches(/^#[0-9A-F]{6}$/, { message: COLOR_MESSAGE })
  primaryColor?: string;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(upper)
  @Matches(/^#[0-9A-F]{6}$/, { message: COLOR_MESSAGE })
  accentColor?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(QuotationPricingStyle)
  pricingStyle?: QuotationPricingStyle;

  /** Checked by `parseTemplateContent` in the service; errors carry their path. */
  @IsOptional()
  @IsObject()
  content?: Record<string, unknown>;

  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateImagesDto)
  images?: TemplateImagesDto;
}

/** The values of the template being edited, saved or not (plan 19a, 4.2). */
export class PreviewQuotationTemplateDto {
  /** The template being edited; used only in the log line. */
  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  templateId?: string;

  @IsOptional()
  @Transform(upperOrNull)
  @IsString()
  @Matches(/^[A-Z0-9]{1,10}$/, { message: PREFIX_MESSAGE })
  numberPrefix?: string | null;

  @Transform(upper)
  @Matches(/^#[0-9A-F]{6}$/, { message: COLOR_MESSAGE })
  primaryColor!: string;

  @Transform(upper)
  @Matches(/^#[0-9A-F]{6}$/, { message: COLOR_MESSAGE })
  accentColor!: string;

  @IsEnum(QuotationPricingStyle)
  pricingStyle!: QuotationPricingStyle;

  @IsObject()
  content!: Record<string, unknown>;

  @ValidateNested()
  @Type(() => TemplateImagesDto)
  images!: TemplateImagesDto;
}
