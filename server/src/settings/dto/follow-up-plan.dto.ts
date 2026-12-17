import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ALLOWED_DAYS_OFF,
  FOLLOW_UP_STEP_DAY_MAX,
  FOLLOW_UP_STEPS_MAX,
  FOLLOW_UP_TITLE_MAX_LENGTH,
} from '../../common/constants';
import { collapseSpaces } from '../../common/transforms';
import { FollowUpType } from '../../generated/prisma/client';
import { PLAN_START_STATUSES, type PlanStartStatus } from '../follow-up-plan';

export class FollowUpPlanStepDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(FOLLOW_UP_STEP_DAY_MAX)
  day!: number;

  @IsEnum(FollowUpType)
  type!: FollowUpType;

  @Transform(collapseSpaces)
  @IsString()
  @IsNotEmpty({ message: 'Enter a title' })
  @MaxLength(FOLLOW_UP_TITLE_MAX_LENGTH)
  title!: string;
}

/** The whole plan, replaced in one save. `updatedAt` is the value last read. */
export class FollowUpPlanDto {
  @IsBoolean()
  enabled!: boolean;

  @IsArray()
  @ArrayUnique()
  @IsIn(ALLOWED_DAYS_OFF, { each: true })
  daysOff!: number[];

  @IsArray()
  @ArrayUnique()
  @IsIn(PLAN_START_STATUSES, { each: true })
  startStatuses!: PlanStartStatus[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(FOLLOW_UP_STEPS_MAX)
  @ArrayUnique((step: FollowUpPlanStepDto | null) => step?.day, {
    message: 'Each day can be used once',
  })
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => FollowUpPlanStepDto)
  steps!: FollowUpPlanStepDto[];

  @IsOptional()
  @IsString()
  updatedAt?: string | null;
}
