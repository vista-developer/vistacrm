import { Type, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsISO8601,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  ACCOUNT_NAME_MAX_LENGTH,
  CONTACT_NAME_PART_MAX_LENGTH,
  CONTACT_JOB_TITLE_MAX_LENGTH,
} from '../common/constants';
import { collapseSpaces, emptyToNull } from '../common/transforms';
import { HistoryQueryDto } from '../audit/dto/history-query.dto';
import { DealFieldsDto } from '../deals/dto/deal-fields.dto';

class ConversionAccountDto {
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
}

class ConversionContactDto {
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty()
  @MaxLength(CONTACT_NAME_PART_MAX_LENGTH)
  firstName!: string;

  @IsOptional()
  @Transform(emptyToNull)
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
  @IsEmail({ allow_utf8_local_part: false })
  @MaxLength(254)
  email?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  phone?: string | null;
}

export class ConvertLeadDto {
  @ValidateIf((_dto, value) => value !== undefined)
  @IsUUID('4')
  accountId?: string;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => ConversionAccountDto)
  newAccount?: ConversionAccountDto;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsUUID('4')
  contactId?: string;

  @ValidateIf((_dto, value) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => ConversionContactDto)
  newContact?: ConversionContactDto;

  /** Every converted lead becomes a deal, in the first stage. */
  @IsObject({ message: 'Enter the deal details' })
  @ValidateNested()
  @Type(() => DealFieldsDto)
  newDeal!: DealFieldsDto;
}

export class ListLeadConversionsDto extends HistoryQueryDto {
  @IsIn(['ACCOUNTS', 'CONTACTS', 'DEALS'])
  entity!: 'ACCOUNTS' | 'CONTACTS' | 'DEALS';

  @IsUUID('4')
  id!: string;
}

export class UndoConversionDto {
  @IsISO8601({ strict: true })
  convertedAt!: string;

  @IsBoolean()
  deleteAccount!: boolean;

  @IsBoolean()
  deleteContact!: boolean;

  @IsBoolean()
  deleteDeal!: boolean;
}
