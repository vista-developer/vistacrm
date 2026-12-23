import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  CONTACT_JOB_TITLE_MAX_LENGTH,
  CONTACT_NAME_PART_MAX_LENGTH,
  CONTACT_TAGS_MAX,
  TAG_NAME_MAX_LENGTH,
} from '../../common/constants';
import {
  collapseEach,
  collapseSpaces,
  collapseToNull,
  emptyToNull,
  tagIdentity,
} from '../../common/transforms';

const EMAIL_MESSAGE = 'Enter a valid email address';

/**
 * Create body. `ownerId`, `companyId`, `normalized*` and `archivedAt` are
 * deliberately absent: forbidNonWhitelisted rejects them.
 */
export class CreateContactDto {
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty()
  @MaxLength(CONTACT_NAME_PART_MAX_LENGTH)
  firstName!: string;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(CONTACT_NAME_PART_MAX_LENGTH)
  lastName?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(CONTACT_JOB_TITLE_MAX_LENGTH)
  jobTitle?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsEmail({ allow_utf8_local_part: false }, { message: EMAIL_MESSAGE })
  @MaxLength(254)
  email?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @IsOptional()
  @IsUUID('4')
  accountId?: string | null;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @IsOptional()
  @IsBoolean()
  isBillingContact?: boolean;

  @IsOptional()
  @IsBoolean()
  isDocumentsContact?: boolean;

  @IsOptional()
  @Transform(collapseEach)
  @IsArray()
  @ArrayMaxSize(CONTACT_TAGS_MAX)
  @ArrayUnique(tagIdentity)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(TAG_NAME_MAX_LENGTH, { each: true })
  tagNames?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CONTACT_TAGS_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds?: string[];
}

/**
 * Same fields, all optional. `undefined` = unchanged, `null` = clear.
 * firstName, tagNames, isPrimary and isBillingContact cannot be null.
 */
export class UpdateContactDto {
  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty()
  @MaxLength(CONTACT_NAME_PART_MAX_LENGTH)
  firstName?: string;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(CONTACT_NAME_PART_MAX_LENGTH)
  lastName?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(CONTACT_JOB_TITLE_MAX_LENGTH)
  jobTitle?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsEmail({ allow_utf8_local_part: false }, { message: EMAIL_MESSAGE })
  @MaxLength(254)
  email?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @IsOptional()
  @IsUUID('4')
  accountId?: string | null;

  @ValidateIf((_o, value) => value !== undefined)
  @IsBoolean()
  isPrimary?: boolean;

  @ValidateIf((_o, value) => value !== undefined)
  @IsBoolean()
  isBillingContact?: boolean;

  @ValidateIf((_o, value) => value !== undefined)
  @IsBoolean()
  isDocumentsContact?: boolean;

  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseEach)
  @IsArray()
  @ArrayMaxSize(CONTACT_TAGS_MAX)
  @ArrayUnique(tagIdentity)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(TAG_NAME_MAX_LENGTH, { each: true })
  tagNames?: string[];

  @ValidateIf((_o, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(CONTACT_TAGS_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds?: string[];
}
