import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsString,
  IsUUID,
  Length,
  ValidateIf,
} from 'class-validator';
import {
  LEAD_SOURCE_NAME_MAX_LENGTH,
  LEAD_SOURCES_MAX,
} from '../../common/constants';
import { collapseSpaces, lowerCaseIds } from '../../common/transforms';

export class CreateLeadSourceDto {
  @Transform(collapseSpaces)
  @IsString()
  @Length(2, LEAD_SOURCE_NAME_MAX_LENGTH)
  name!: string;
}

/** Neither field can be null. At least one is required (checked in the service). */
export class UpdateLeadSourceDto {
  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty()
  @Length(2, LEAD_SOURCE_NAME_MAX_LENGTH)
  name?: string;

  @ValidateIf((_o, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export class OrderLeadSourcesDto {
  @Transform(lowerCaseIds)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(LEAD_SOURCES_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  ids!: string[];
}
