import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsIn,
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
  CATALOG_PACKAGES_MAX,
  CATALOG_PRICES_MAX,
  CATALOG_SERVICES_MAX,
  PACKAGE_LINE_NOTE_MAX_LENGTH,
  PACKAGE_NAME_MAX_LENGTH,
  PACKAGE_SERVICES_MAX,
  PACKAGE_TAGLINE_MAX_LENGTH,
  SERVICE_DESCRIPTION_MAX_LENGTH,
  SERVICE_DUE_DAYS_MAX,
  SERVICE_DUE_MONTHS_MAX,
  SERVICE_NAME_MAX_LENGTH,
} from '../../common/constants';
import { AMOUNT_PATTERN } from '../../common/money';
import {
  collapseSpaces,
  collapseToNull,
  emptyToNullUpper,
  lowerCaseId,
  lowerCaseIds,
  toBool,
} from '../../common/transforms';
import { BillingInterval, VatMode } from '../../generated/prisma/client';
import { SUPPORTED_CURRENCIES } from '../../settings/currencies';

const SUPPORTED_CODES: readonly string[] = Object.keys(SUPPORTED_CURRENCIES);
const AMOUNT_MESSAGE = 'Enter an amount like 1500 or 1500.50';
const CODE_MESSAGE = 'Use up to 20 letters, digits or dashes';
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{0,19}$/;
const CURRENCY_MESSAGE = 'Choose one of the active currencies';

export class ListCatalogDto {
  /** True: archived items only. */
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  archived: boolean = false;
}

export class PriceDto {
  @IsEnum(BillingInterval)
  interval!: BillingInterval;

  @IsString()
  @Matches(AMOUNT_PATTERN, { message: AMOUNT_MESSAGE })
  amount!: string;

  /** Left out: ADDED. Null is rejected. */
  @ValidateIf((_o, value) => value !== undefined)
  @IsEnum(VatMode)
  vatMode?: VatMode;
}

export class CreateServiceDto {
  @Transform(collapseSpaces)
  @IsString()
  @Length(2, SERVICE_NAME_MAX_LENGTH)
  name!: string;

  @IsOptional()
  @Transform(emptyToNullUpper)
  @Matches(CODE_PATTERN, { message: CODE_MESSAGE })
  code?: string | null;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(SERVICE_DESCRIPTION_MAX_LENGTH)
  description?: string | null;

  @IsEnum(BillingInterval)
  defaultFrequency!: BillingInterval;

  /** Work is due this many months after its period ends (plan 24). Left out: 0. */
  @ValidateIf((_o, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(SERVICE_DUE_MONTHS_MAX)
  dueMonthsAfter?: number;

  /** And this many days more. Left out: 0. */
  @ValidateIf((_o, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(SERVICE_DUE_DAYS_MAX)
  dueDaysAfter?: number;

  /** Left out: the default currency. */
  @ValidateIf((_o, value) => value !== undefined)
  @IsIn(SUPPORTED_CODES, { message: CURRENCY_MESSAGE })
  currency?: string;

  @ValidateIf((_o, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(CATALOG_PRICES_MAX)
  @ValidateNested({ each: true })
  @Type(() => PriceDto)
  prices?: PriceDto[];
}

/** All optional; `code` and `description` accept null to clear. `prices`, when sent, replaces all of them. */
export class UpdateServiceDto {
  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseSpaces)
  @IsString()
  @Length(2, SERVICE_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @Transform(emptyToNullUpper)
  @Matches(CODE_PATTERN, { message: CODE_MESSAGE })
  code?: string | null;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(SERVICE_DESCRIPTION_MAX_LENGTH)
  description?: string | null;

  @ValidateIf((_o, value) => value !== undefined)
  @IsEnum(BillingInterval)
  defaultFrequency?: BillingInterval;

  @ValidateIf((_o, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(SERVICE_DUE_MONTHS_MAX)
  dueMonthsAfter?: number;

  @ValidateIf((_o, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(SERVICE_DUE_DAYS_MAX)
  dueDaysAfter?: number;

  @ValidateIf((_o, value) => value !== undefined)
  @IsIn(SUPPORTED_CODES, { message: CURRENCY_MESSAGE })
  currency?: string;

  @ValidateIf((_o, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(CATALOG_PRICES_MAX)
  @ValidateNested({ each: true })
  @Type(() => PriceDto)
  prices?: PriceDto[];

  @IsInt()
  @Min(1)
  version!: number;
}

export class PackageLineDto {
  @Transform(lowerCaseId)
  @IsUUID('4')
  serviceId!: string;

  @IsBoolean()
  included!: boolean;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(PACKAGE_LINE_NOTE_MAX_LENGTH)
  note?: string | null;
}

export class CreatePackageDto {
  @Transform(collapseSpaces)
  @IsString()
  @Length(2, PACKAGE_NAME_MAX_LENGTH)
  name!: string;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(PACKAGE_TAGLINE_MAX_LENGTH)
  tagline?: string | null;

  @ValidateIf((_o, value) => value !== undefined)
  @IsIn(SUPPORTED_CODES, { message: CURRENCY_MESSAGE })
  currency?: string;

  @ValidateIf((_o, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(CATALOG_PRICES_MAX)
  @ValidateNested({ each: true })
  @Type(() => PriceDto)
  prices?: PriceDto[];

  /** Array order is the display order. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(PACKAGE_SERVICES_MAX)
  @ValidateNested({ each: true })
  @Type(() => PackageLineDto)
  services!: PackageLineDto[];
}

/** All optional; `services`, when sent, replaces the lines. */
export class UpdatePackageDto {
  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseSpaces)
  @IsString()
  @Length(2, PACKAGE_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(PACKAGE_TAGLINE_MAX_LENGTH)
  tagline?: string | null;

  @ValidateIf((_o, value) => value !== undefined)
  @IsIn(SUPPORTED_CODES, { message: CURRENCY_MESSAGE })
  currency?: string;

  @ValidateIf((_o, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(CATALOG_PRICES_MAX)
  @ValidateNested({ each: true })
  @Type(() => PriceDto)
  prices?: PriceDto[];

  @ValidateIf((_o, value) => value !== undefined)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(PACKAGE_SERVICES_MAX)
  @ValidateNested({ each: true })
  @Type(() => PackageLineDto)
  services?: PackageLineDto[];

  @IsInt()
  @Min(1)
  version!: number;
}

export class OrderServicesDto {
  @Transform(lowerCaseIds)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CATALOG_SERVICES_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  ids!: string[];
}

export class OrderPackagesDto {
  @Transform(lowerCaseIds)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CATALOG_PACKAGES_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  ids!: string[];
}

export class VatSplitLineDto {
  @IsString()
  @Matches(AMOUNT_PATTERN, { message: AMOUNT_MESSAGE })
  amount!: string;

  @IsEnum(VatMode)
  vatMode!: VatMode;
}

export class CatalogVatSplitDto {
  /** Any supported code: a turned-off stored currency still previews. */
  @IsIn(SUPPORTED_CODES, { message: 'Choose a supported currency' })
  currency!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CATALOG_PRICES_MAX)
  @ValidateNested({ each: true })
  @Type(() => VatSplitLineDto)
  lines!: VatSplitLineDto[];
}
