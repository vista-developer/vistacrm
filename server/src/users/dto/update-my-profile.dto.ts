import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import {
  EMAIL_SIGNATURE_MAX_LENGTH,
  EMAIL_SIGNATURE_MAX_LINES,
} from '../../common/constants';
import { normalizeSignature } from '../../common/transforms';
import { IsSignatureLines } from '../../common/validators/is-signature-lines.decorator';

/**
 * Own profile fields (plan 28d, 4.2). The name stays admin-only (Q1), so it is
 * not a field here and `forbidNonWhitelisted` answers 400 for it.
 */
export class UpdateMyProfileDto {
  /** Plain text; an empty one clears the signature. */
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
