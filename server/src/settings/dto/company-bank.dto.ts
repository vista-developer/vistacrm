import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsOptional,
  IsString,
  Length,
  Matches,
  Validate,
  ValidateIf,
  ValidateNested,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { collapseSpaces } from '../../common/transforms';
import {
  ACCOUNT_NUMBER_MAX,
  BANK_NAME_MAX,
  IBAN_MAX,
  IBAN_MIN,
  ibanValid,
  normalizeIban,
  swiftValid,
} from '../company-bank';

function textOrNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned === '' ? null : cleaned;
}

@ValidatorConstraint({ name: 'isIban', async: false })
class IsIbanConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && ibanValid(value);
  }

  defaultMessage(): string {
    return 'Check the IBAN';
  }
}

@ValidatorConstraint({ name: 'isSwift', async: false })
class IsSwiftConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && swiftValid(value);
  }

  defaultMessage(): string {
    return 'SWIFT is 8 or 11 letters or digits';
  }
}

function normalizeCode({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const cleaned = normalizeIban(value);
  return cleaned === '' ? null : cleaned;
}

export class BankDetailsDto {
  @Transform(collapseSpaces)
  @IsString()
  @Length(1, BANK_NAME_MAX)
  accountName!: string;

  @Transform(collapseSpaces)
  @IsString()
  @Length(1, BANK_NAME_MAX)
  bankName!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeIban(value) : value,
  )
  @IsString()
  @Length(IBAN_MIN, IBAN_MAX, { message: 'Check the IBAN' })
  @Validate(IsIbanConstraint)
  iban!: string;

  /** Left out or empty: none. */
  @IsOptional()
  @Transform(textOrNull)
  @IsString()
  @Length(1, ACCOUNT_NUMBER_MAX)
  @Matches(/^[A-Za-z0-9][A-Za-z0-9 -]*$/, {
    message: 'Use letters, digits, spaces or dashes',
  })
  accountNumber?: string | null;

  /** Left out or empty: none. */
  @IsOptional()
  @Transform(textOrNull)
  @IsString()
  @Length(1, BANK_NAME_MAX)
  branch?: string | null;

  /** Left out or empty: none. */
  @IsOptional()
  @Transform(normalizeCode)
  @IsString()
  @Validate(IsSwiftConstraint)
  swift?: string | null;
}

/** The COMPANY_BANK setting, saved on its own (plan 20, 4.4). `bank: null` removes it. */
export class SaveCompanyBankDto {
  @ValidateIf((_object, value) => value !== null)
  @IsDefined()
  @ValidateNested()
  @Type(() => BankDetailsDto)
  bank!: BankDetailsDto | null;

  /** The stamp last read; 409 when another save came first. */
  @IsOptional()
  @IsString()
  updatedAt?: string | null;
}
