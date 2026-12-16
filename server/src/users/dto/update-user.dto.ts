import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { USER_NAME_MAX_LENGTH } from '../../common/constants';
import { collapseSpaces, normalizeEmail } from '../../common/transforms';

export class UpdateUserDto {
  @IsOptional()
  @Transform(collapseSpaces)
  @IsString()
  @Length(2, USER_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(254)
  email?: string;
}
