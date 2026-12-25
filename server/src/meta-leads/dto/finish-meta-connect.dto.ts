import { IsString, Length, Matches } from 'class-validator';

export class FinishMetaConnectDto {
  @IsString({ message: 'Facebook did not accept the sign-in. Start again.' })
  @Length(1, 2048, {
    message: 'Facebook did not accept the sign-in. Start again.',
  })
  code!: string;

  /** 32 random bytes, base64url. */
  @IsString({
    message: 'This sign-in link has expired or was already used. Start again.',
  })
  @Matches(/^[A-Za-z0-9_-]{43}$/, {
    message: 'This sign-in link has expired or was already used. Start again.',
  })
  state!: string;
}
