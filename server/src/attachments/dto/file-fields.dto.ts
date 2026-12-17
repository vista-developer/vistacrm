import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  ATTACHMENT_FILE_NAME_MAX_LENGTH,
  ATTACHMENT_LIST_DEFAULT_LIMIT,
  ATTACHMENT_LIST_MAX_LIMIT,
} from '../../common/constants';
import { trimString } from '../../common/transforms';

const MSG_NAME = 'Enter a file name';

export class ListFilesDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ATTACHMENT_LIST_MAX_LIMIT)
  limit: number = ATTACHMENT_LIST_DEFAULT_LIMIT;
}

/** The extension cannot be changed; the service keeps the stored one. */
export class RenameFileDto {
  @Transform(trimString)
  @IsString({ message: MSG_NAME })
  @IsNotEmpty({ message: MSG_NAME })
  @MaxLength(ATTACHMENT_FILE_NAME_MAX_LENGTH, {
    message: `Use up to ${ATTACHMENT_FILE_NAME_MAX_LENGTH} characters`,
  })
  fileName!: string;
}
