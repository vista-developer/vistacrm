import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  ValidateIf,
} from 'class-validator';
import { TAG_COLORS, TAG_NAME_MAX_LENGTH } from '../../common/constants';
import { collapseSpaces } from '../../common/transforms';

export class CreateTagDto {
  @Transform(collapseSpaces)
  @IsString()
  @Length(1, TAG_NAME_MAX_LENGTH)
  name!: string;

  @IsOptional()
  @IsIn(TAG_COLORS)
  color?: (typeof TAG_COLORS)[number];
}

/** `name` cannot be null; `color: null` clears the colour. At least one field. */
export class UpdateTagDto {
  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty()
  @Length(1, TAG_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @IsIn(TAG_COLORS)
  color?: (typeof TAG_COLORS)[number] | null;
}

export class MergeTagDto {
  @IsUUID('4')
  targetId!: string;
}
