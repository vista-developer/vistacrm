import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsISO8601,
  IsOptional,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';
import {
  ENGAGEMENT_BILLING_CONTACTS_MAX,
  ENGAGEMENT_SERVICES_MAX,
} from '../../common/constants';
import { lowerCaseIds } from '../../common/transforms';
import { BillingInterval } from '../../generated/prisma/client';

export const DATE_MESSAGE = 'Enter a valid date';
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const MSG_CHOOSE_BILLS = 'Choose who gets the bills';
export const MSG_EACH_SERVICE_ONCE = 'Each service once';

/** One service of the setup: how often it is done, and who does it (optional now). */
export class OnboardServiceDto {
  @IsUUID('4')
  serviceId!: string;

  @IsEnum(BillingInterval)
  frequency!: BillingInterval;

  @IsOptional()
  @IsUUID('4')
  assigneeId?: string | null;
}

/**
 * Set up a client from a deal's accepted quotation (plan 21, 4.3). Nothing
 * else is accepted: the billing interval, the price, the VAT and the currency
 * come from the quotation, never from the request.
 */
export class OnboardClientDto {
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  startDate!: string;

  @IsOptional()
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  endDate?: string | null;

  @Transform(lowerCaseIds)
  @IsArray()
  @ArrayMinSize(1, { message: MSG_CHOOSE_BILLS })
  @ArrayMaxSize(ENGAGEMENT_BILLING_CONTACTS_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  billingContactIds!: string[];

  /** May be empty: a setup can bill before services are chosen. */
  @IsArray()
  @ArrayMaxSize(ENGAGEMENT_SERVICES_MAX)
  @ArrayUnique((item: OnboardServiceDto) => item.serviceId, {
    message: MSG_EACH_SERVICE_ONCE,
  })
  @ValidateNested({ each: true })
  @Type(() => OnboardServiceDto)
  services!: OnboardServiceDto[];
}
