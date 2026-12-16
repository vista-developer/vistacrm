import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { CONTACT_NAME_PART_MAX_LENGTH } from '../../common/constants';
import { trimString } from '../../common/transforms';

export class CheckContactDuplicatesDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(CONTACT_NAME_PART_MAX_LENGTH)
  firstName?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(CONTACT_NAME_PART_MAX_LENGTH)
  lastName?: string;

  @IsOptional()
  @IsUUID('4')
  accountId?: string;

  @IsOptional()
  @IsUUID('4')
  excludeId?: string;
}
