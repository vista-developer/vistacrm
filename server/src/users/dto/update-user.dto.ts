import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import {
  EMAIL_SIGNATURE_MAX_LENGTH,
  EMAIL_SIGNATURE_MAX_LINES,
  USER_NAME_MAX_LENGTH,
} from '../../common/constants';
import {
  collapseSpaces,
  normalizeEmail,
  normalizeSignature,
} from '../../common/transforms';
import { IsSignatureLines } from '../../common/validators/is-signature-lines.decorator';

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

  /** Plain text; an empty one clears the signature (plan 28d). */
  @IsOptional()
  @Transform(normalizeSignature)
  @IsString()
  @MaxLength(EMAIL_SIGNATURE_MAX_LENGTH, {
    message: 'Keep the signature to 500 characters',
  })
  @IsSignatureLines(EMAIL_SIGNATURE_MAX_LINES, {
    message: 'Keep the signature to 8 lines',
  })
  emailSignature?: string | null;
}
