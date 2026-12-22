import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  PAYMENT_NOTE_MAX,
  PAYMENT_REFERENCE_MAX,
} from '../../common/constants';
import { AMOUNT_PATTERN } from '../../common/money';
import { collapseToNull } from '../../common/transforms';
import { PaymentMethod } from '../../generated/prisma/client';

const DATE_MESSAGE = 'Enter a valid date';
const AMOUNT_MESSAGE = 'Enter an amount, for example 1050.00';

/**
 * Money recorded on a period (plan 22, 4.2). Sent as JSON, or as multipart
 * fields with an optional `file` (the proof). No status, paid total or period
 * figure is ever accepted.
 */
export class RecordPaymentDto {
  /** Above zero and not above what is left (the service checks both). */
  @Matches(AMOUNT_PATTERN, { message: AMOUNT_MESSAGE })
  amount!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  paidOn!: string;

  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(PAYMENT_REFERENCE_MAX)
  reference?: string | null;

  @IsOptional()
  @Transform(collapseToNull)
  @IsString()
  @MaxLength(PAYMENT_NOTE_MAX)
  note?: string | null;
}
