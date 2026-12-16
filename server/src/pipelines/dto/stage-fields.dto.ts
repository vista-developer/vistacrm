import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  PIPELINE_STAGES_MAX,
  STAGE_NAME_MAX_LENGTH,
} from '../../common/constants';
import { collapseSpaces, lowerCaseIds } from '../../common/transforms';

export class CreateStageDto {
  @Transform(collapseSpaces)
  @IsString()
  @Length(2, STAGE_NAME_MAX_LENGTH)
  name!: string;

  @IsInt()
  @Min(0)
  @Max(100)
  probability!: number;
}

/** Neither field can be null. At least one is required (checked in the service). */
export class UpdateStageDto {
  @ValidateIf((_o, value) => value !== undefined)
  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty()
  @Length(2, STAGE_NAME_MAX_LENGTH)
  name?: string;

  @ValidateIf((_o, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(100)
  probability?: number;
}

/** The movable stages only, in the new order. */
export class OrderStagesDto {
  @Transform(lowerCaseIds)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(PIPELINE_STAGES_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  ids!: string[];
}
