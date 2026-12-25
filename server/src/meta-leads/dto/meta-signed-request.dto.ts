import { IsString, Length } from 'class-validator';

/** Form-urlencoded body of the deauthorize and data deletion callbacks. */
export class MetaSignedRequestDto {
  @IsString()
  @Length(10, 8192)
  signed_request!: string;
}
