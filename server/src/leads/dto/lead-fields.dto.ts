import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  ACCOUNT_NAME_MAX_LENGTH,
  CONTACT_JOB_TITLE_MAX_LENGTH,
  LEAD_NAME_MAX_LENGTH,
  LEAD_REQUIREMENT_MAX_LENGTH,
  LEAD_TAGS_MAX,
  LEAD_UNQUALIFIED_NOTE_MAX_LENGTH,
  TAG_NAME_MAX_LENGTH,
} from '../../common/constants';
import {
  collapseEach,
  collapseSpaces,
  collapseToNull,
  emptyToNull,
  tagIdentity,
} from '../../common/transforms';
import {
  LeadUnqualifiedReason,
  type LeadStatus,
} from '../../generated/prisma/client';

const EMAIL_MESSAGE = 'Enter a valid email address';

/** Statuses a client may set; CONVERTED belongs to the conversion flow. */
export const SETTABLE_LEAD_STATUSES = [
  'NEW',
  'ATC',
  'CONTACTED',
  'QUALIFIED',
  'UNQUALIFIED',
  'JUNK',
] as const satisfies readonly LeadStatus[];

function lowerCaseId({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.toLowerCase() : value;
}

/**
 * Create body. `status`, `companyId`, `createdById`, `intakeKey`,
 * `intakeAnswers` and `normalized*` are deliberately absent:
 * forbidNonWhitelisted rejects them. A new lead is always New.
 */
export class CreateLeadDto {
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty()
  @MaxLength(LEAD_NAME_MAX_LENGTH)
  name!: string;

  @Transform(lowerCaseId)
  @IsUUID('4')
  sourceId!: string;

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
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(ACCOUNT_NAME_MAX_LENGTH)
  companyName?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(CONTACT_JOB_TITLE_MAX_LENGTH)
  jobTitle?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(LEAD_REQUIREMENT_MAX_LENGTH)
  requirement?: string | null;

  @IsOptional()
  @Transform(lowerCaseId)
  @IsUUID('4')
  ownerId?: string;

  @IsOptional()
  @Transform(collapseEach)
  @IsArray()
  @ArrayMaxSize(LEAD_TAGS_MAX)
  @ArrayUnique(tagIdentity)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(TAG_NAME_MAX_LENGTH, { each: true })
  tagNames?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(LEAD_TAGS_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds?: string[];
}

/**
 * Same fields, all optional, and no ownerId: ownership changes go through the
 * reassign flow. `undefined` = unchanged, `null` = clear. name, sourceId and
 * the tag lists cannot be null.
 */
export class UpdateLeadDto {
  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty()
  @MaxLength(LEAD_NAME_MAX_LENGTH)
  name?: string;

  @ValidateIf((_o, value) => value !== undefined)
  @Transform(lowerCaseId)
  @IsUUID('4')
  sourceId?: string;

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
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(ACCOUNT_NAME_MAX_LENGTH)
  companyName?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(CONTACT_JOB_TITLE_MAX_LENGTH)
  jobTitle?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(LEAD_REQUIREMENT_MAX_LENGTH)
  requirement?: string | null;

  @ValidateIf((_o, value) => value !== undefined)
  @IsIn(SETTABLE_LEAD_STATUSES)
  status?: Exclude<LeadStatus, 'CONVERTED'>;

  @ValidateIf((_o, value) => value !== undefined)
  @IsEnum(LeadUnqualifiedReason)
  unqualifiedReason?: LeadUnqualifiedReason;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(LEAD_UNQUALIFIED_NOTE_MAX_LENGTH)
  unqualifiedNote?: string | null;

  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseEach)
  @IsArray()
  @ArrayMaxSize(LEAD_TAGS_MAX)
  @ArrayUnique(tagIdentity)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(TAG_NAME_MAX_LENGTH, { each: true })
  tagNames?: string[];

  @ValidateIf((_o, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(LEAD_TAGS_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  tagIds?: string[];
}
