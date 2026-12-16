import { IsString, Matches } from 'class-validator';
import { MeetsPasswordPolicy } from '../../common/validators/meets-password-policy.decorator';
import { INVALID_RESET_LINK } from '../auth.types';

export class ResetPasswordDto {
  @IsString({ message: INVALID_RESET_LINK })
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: INVALID_RESET_LINK })
  token!: string;

  @IsString()
  @MeetsPasswordPolicy()
  newPassword!: string;
}
