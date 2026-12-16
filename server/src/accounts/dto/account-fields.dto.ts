import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsISO31661Alpha2,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  ACCOUNT_INDUSTRIES,
  ACCOUNT_NAME_MAX_LENGTH,
  ACCOUNT_SIZES,
  ACCOUNT_TAGS_MAX,
  TAG_NAME_MAX_LENGTH,
} from '../../common/constants';
import {
  collapseEach,
  collapseSpaces,
  emptyToNull,
  tagIdentity,
} from '../../common/transforms';
import { stripTrn, upperOrNull } from './account-transforms';

/**
 * Create body. `ownerId`, `status` and `companyId` are deliberately absent:
 * forbidNonWhitelisted rejects them.
 */
export class CreateAccountDto {
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty()
  @MaxLength(ACCOUNT_NAME_MAX_LENGTH)
  name!: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(255)
  website?: string | null;

  @IsOptional()
  @Transform(stripTrn)
  @IsString()
  @Matches(/^\d{15}$/, { message: 'TRN must be 15 digits' })
  trn?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(50)
  tradeLicenseNumber?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsIn(ACCOUNT_INDUSTRIES)
  industry?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsIn(ACCOUNT_SIZES)
  size?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(200)
  addressLine1?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(200)
  addressLine2?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(80)
  city?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(80)
  region?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(20)
  postalCode?: string | null;

  @IsOptional()
  @Transform(upperOrNull)
  @IsISO31661Alpha2({ message: 'Choose a valid country' })
  country?: string | null;

  @IsOptional()
  @IsUUID('4')
  parentAccountId?: string | null;

  @IsOptional()
  @Transform(collapseEach)
  @IsArray()
  @ArrayMaxSize(ACCOUNT_TAGS_MAX)
  @ArrayUnique(tagIdentity)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(TAG_NAME_MAX_LENGTH, { each: true })
  tagNames?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ACCOUNT_TAGS_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds?: string[];
}

/** Same fields, all optional. `undefined` = unchanged, `null` = clear (name and tagNames cannot be null). */
export class UpdateAccountDto {
  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty()
  @MaxLength(ACCOUNT_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(255)
  website?: string | null;

  @IsOptional()
  @Transform(stripTrn)
  @IsString()
  @Matches(/^\d{15}$/, { message: 'TRN must be 15 digits' })
  trn?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(50)
  tradeLicenseNumber?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsIn(ACCOUNT_INDUSTRIES)
  industry?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsIn(ACCOUNT_SIZES)
  size?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(200)
  addressLine1?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(200)
  addressLine2?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(80)
  city?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(80)
  region?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(20)
  postalCode?: string | null;

  @IsOptional()
  @Transform(upperOrNull)
  @IsISO31661Alpha2({ message: 'Choose a valid country' })
  country?: string | null;

  @IsOptional()
  @IsUUID('4')
  parentAccountId?: string | null;

  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseEach)
  @IsArray()
  @ArrayMaxSize(ACCOUNT_TAGS_MAX)
  @ArrayUnique(tagIdentity)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(TAG_NAME_MAX_LENGTH, { each: true })
  tagNames?: string[];

  @ValidateIf((_o, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(ACCOUNT_TAGS_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds?: string[];
}
