import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { trimString } from '../../common/transforms';

export class CheckAccountDuplicatesDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(255)
  website?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(30)
  trn?: string;

  @IsOptional()
  @IsUUID('4')
  excludeId?: string;
}
