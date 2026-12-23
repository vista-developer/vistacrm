import { Transform } from 'class-transformer';
import {
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { DOCUMENT_REQUEST_MESSAGE_MAX } from '../../common/constants';
import { trimString } from '../../common/transforms';
import { DATE_MESSAGE, DATE_PATTERN } from './client-service.dto';

export const MSG_WRITE_WHAT = 'Write what you need';
export const MSG_MESSAGE_TOO_LONG = `Up to ${DOCUMENT_REQUEST_MESSAGE_MAX} characters`;

/** "Ask the client for documents" (plan 25, 4.2). */
export class AskForDocumentsDto {
  /** What the firm needs, in the staff member's words. Never logged or audited. */
  @Transform(trimString)
  @IsString({ message: MSG_WRITE_WHAT })
  @MinLength(1, { message: MSG_WRITE_WHAT })
  @MaxLength(DOCUMENT_REQUEST_MESSAGE_MAX, { message: MSG_MESSAGE_TOO_LONG })
  message!: string;

  /** "Please send by", today up to a year ahead (checked in the service, company time). */
  @IsOptional()
  @Matches(DATE_PATTERN, { message: DATE_MESSAGE })
  @IsISO8601({ strict: true }, { message: DATE_MESSAGE })
  sendBy?: string | null;
}
