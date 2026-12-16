import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ACCOUNT_NAME_MAX_LENGTH } from '../../common/constants';
import { trimString } from '../../common/transforms';

export class CheckLeadDuplicatesDto {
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
  @MaxLength(ACCOUNT_NAME_MAX_LENGTH)
  companyName?: string;

  /** A lead being edited, so it does not match itself. */
  @IsOptional()
  @IsUUID('4')
  excludeId?: string;
}
