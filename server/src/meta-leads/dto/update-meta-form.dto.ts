import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  ValidateNested,
} from 'class-validator';
import { INTAKE_ANSWERS_MAX } from '../../common/constants';
import { MetaFieldTarget } from '../../generated/prisma/client';

export class MetaFieldMapItemDto {
  @IsString()
  @Length(1, 200)
  key!: string;

  @IsEnum(MetaFieldTarget, { message: 'Choose where this answer goes' })
  target!: MetaFieldTarget;
}

/** PUT: the whole setting each time (plan 28, 4.3). */
export class UpdateMetaFormDto {
  @IsBoolean({ message: 'Choose on or off' })
  enabled!: boolean;

  /** Null: the built-in Meta source. */
  @IsOptional()
  @IsUUID('4', { message: 'Choose an active lead source' })
  sourceId?: string | null;

  /** Required when `enabled` is true (checked in the service). */
  @IsOptional()
  @Transform(({ value }: { value: unknown }): unknown =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID('4', {
    message: 'Choose who holds new leads until they are assigned',
  })
  holdingOwnerId?: string | null;

  @IsArray()
  @ArrayMaxSize(INTAKE_ANSWERS_MAX)
  @ValidateNested({ each: true })
  @Type(() => MetaFieldMapItemDto)
  fieldMap!: MetaFieldMapItemDto[];
}
