import { Transform } from 'class-transformer';
import { IsIn, IsString } from 'class-validator';
import { SUPPORTED_CURRENCIES } from '../currencies';

const CODES: readonly string[] = Object.keys(SUPPORTED_CURRENCIES);

/** A currency code in a body or, for DELETE, in the path. */
export class CurrencyCodeDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString({ message: 'Choose a currency from the list' })
  @IsIn(CODES, { message: 'Choose a currency from the list' })
  code!: string;
}
