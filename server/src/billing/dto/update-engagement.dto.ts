import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsISO8601,
  IsOptional,
  IsUUID,
  Matches,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  ENGAGEMENT_BILLING_CONTACTS_MAX,
  ENGAGEMENT_SERVICES_MAX,
} from '../../common/constants';
import { lowerCaseIds } from '../../common/transforms';
import {
  DATE_MESSAGE,
  DATE_PATTERN,
  MSG_CHOOSE_BILLS,
  MSG_EACH_SERVICE_ONCE,
  OnboardServiceDto,
} from './onboard-client.dto';

/**
 * Change a setup that is still waiting for its first payment (plan 21, 5.7).
 * Every field is optional; at least one is required (checked in the service).
 */
export class UpdateEngagementDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  startDate?: string;

  @IsOptional()
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  endDate?: string | null;

  @IsOptional()
  @Transform(lowerCaseIds)
  @IsArray()
  @ArrayMinSize(1, { message: MSG_CHOOSE_BILLS })
  @ArrayMaxSize(ENGAGEMENT_BILLING_CONTACTS_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  billingContactIds?: string[];

  /** Replaces the whole list. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ENGAGEMENT_SERVICES_MAX)
  @ArrayUnique((item: OnboardServiceDto) => item.serviceId, {
    message: MSG_EACH_SERVICE_ONCE,
  })
  @ValidateNested({ each: true })
  @Type(() => OnboardServiceDto)
  services?: OnboardServiceDto[];
}
