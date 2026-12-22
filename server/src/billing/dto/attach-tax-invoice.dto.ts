import { Transform } from 'class-transformer';
import { IsISO8601, IsString, Matches, MaxLength } from 'class-validator';
import { TAX_INVOICE_NUMBER_MAX } from '../../common/constants';
import { AMOUNT_PATTERN } from '../../common/money';
import { trimString } from '../../common/transforms';

const DATE_MESSAGE = 'Enter a valid date';
const AMOUNT_MESSAGE = 'Enter an amount, for example 1000.00';

/**
 * The multipart fields beside the PDF (plan 22, 4.2). No total: the server
 * works it out, so a client can never submit one (`forbidNonWhitelisted`).
 */
export class AttachTaxInvoiceDto {
  @Transform(trimString)
  @IsString()
  @MaxLength(TAX_INVOICE_NUMBER_MAX)
  invoiceNumber!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  issueDate!: string;

  /** Zero is allowed. */
  @Matches(AMOUNT_PATTERN, { message: AMOUNT_MESSAGE })
  subtotal!: string;

  @Matches(AMOUNT_PATTERN, { message: AMOUNT_MESSAGE })
  vatAmount!: string;
}
