import { IsString } from 'class-validator';
import { MeetsPasswordPolicy } from '../../common/validators/meets-password-policy.decorator';

/** Plan 28e, 4.2. The confirm field is a client check and never sent. */
export class SetUserPasswordDto {
  @IsString()
  @MeetsPasswordPolicy()
  newPassword!: string;
}
