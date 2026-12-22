import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { VOID_REASON_MAX } from '../../common/constants';
import { trimString } from '../../common/transforms';

/** Why a payment or a tax invoice is removed; it stays on record, crossed out. */
export class VoidDto {
  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(VOID_REASON_MAX)
  reason!: string;
}
