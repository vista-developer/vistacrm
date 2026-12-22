import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  QUOTATION_EMAIL_MESSAGE_MAX,
  QUOTATION_EMAIL_SUBJECT_MAX,
  TAX_INVOICE_SEND_TO_MAX,
} from '../../common/constants';
import { lowerCaseIds } from '../../common/transforms';

export class SendTaxInvoiceDto {
  @Transform(lowerCaseIds)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(TAX_INVOICE_SEND_TO_MAX)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  contactIds!: string[];

  @IsOptional()
  @IsString()
  @MaxLength(QUOTATION_EMAIL_SUBJECT_MAX)
  subject?: string;

  @IsOptional()
  @IsString()
  @MaxLength(QUOTATION_EMAIL_MESSAGE_MAX)
  message?: string;
}
