import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  Validate,
  ValidatorConstraint,
  type ValidationArguments,
  type ValidatorConstraintInterface,
} from 'class-validator';
import {
  QUOTATION_EMAIL_MESSAGE_MAX,
  QUOTATION_EMAIL_SUBJECT_MAX,
} from '../../common/constants';
import { trimString } from '../../common/transforms';
import {
  numberPatternProblem,
  QUOTATION_PREFIX_PATTERN,
  QUOTATION_VALIDITY_MAX,
  QUOTATION_VALIDITY_MIN,
  RESET_PERIODS,
  type ResetEvery,
} from '../quotation-settings';

@ValidatorConstraint({ name: 'isNumberPattern', async: false })
class IsNumberPatternConstraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments): boolean {
    return this.problem(value, args) === null;
  }

  defaultMessage(args: ValidationArguments): string {
    return this.problem(args.value, args) ?? 'Check the number format';
  }

  private problem(value: unknown, args: ValidationArguments): string | null {
    if (typeof value !== 'string') return 'Enter a number format';
    const reset = (args.object as { resetEvery?: unknown }).resetEvery;
    const period = RESET_PERIODS.find((entry) => entry === reset);
    // An invalid resetEvery is reported on its own field.
    return numberPatternProblem(value, period ?? 'NEVER');
  }
}

/** The whole QUOTATIONS setting, replaced in one save (plan 19 4.2, plan 19a 4.2). */
export class QuotationSettingsDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(QUOTATION_PREFIX_PATTERN, {
    message: 'Use up to 10 letters or digits',
  })
  prefix!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Length(3, 40)
  @Validate(IsNumberPatternConstraint)
  numberPattern!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(6)
  sequenceDigits!: number;

  @IsIn(RESET_PERIODS, { message: 'Choose when numbering restarts' })
  resetEvery!: ResetEvery;

  @Type(() => Number)
  @IsInt()
  @Min(QUOTATION_VALIDITY_MIN)
  @Max(QUOTATION_VALIDITY_MAX)
  validityDays!: number;

  /** Sets the next counter value of the current period; it can only go up. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(999_999)
  nextSequence?: number;

  @Transform(trimString)
  @IsString()
  @Length(1, QUOTATION_EMAIL_SUBJECT_MAX)
  emailSubject!: string;

  @Transform(trimString)
  @IsString()
  @Length(1, QUOTATION_EMAIL_MESSAGE_MAX)
  emailMessage!: string;

  /** The stamp last read; 409 when another save came first. */
  @IsOptional()
  @IsString()
  updatedAt?: string | null;
}
