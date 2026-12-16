import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';
import { USER_NAME_MAX_LENGTH } from '../../common/constants';
import { collapseSpaces, normalizeEmail } from '../../common/transforms';

export class CreateUserDto {
  @Transform(collapseSpaces)
  @IsString()
  @Length(2, USER_NAME_MAX_LENGTH)
  name!: string;

  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsUUID('4')
  companyRoleId!: string;

  @IsOptional()
  @IsUUID('4')
  teamId?: string;

  @IsOptional()
  @IsUUID('4')
  reportingManagerId?: string;
}
