import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import {
  SIGNATURE_STROKES_MAX,
  SIGNER_JOB_TITLE_MAX,
  SIGNER_NAME_MAX,
  SIGNER_NAME_MIN,
} from '../../../common/constants';

/** Control, invisible and text-direction characters (they could hide text in the signed copy). */
const HIDDEN =
  /[\p{Cc}\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069]/gu;

function person({ value }: { value: unknown }): unknown {
  return typeof value === 'string'
    ? value.replace(HIDDEN, ' ').trim().replace(/\s+/g, ' ')
    : value;
}

function personOrNull({ value }: { value: unknown }): unknown {
  const cleaned = person({ value });
  return cleaned === '' ? null : cleaned;
}

/**
 * The client's acceptance (plan 19b, 4.4). The strokes are checked in full by
 * `parseStrokes`; here only the outer shape and the size, so a huge array is
 * refused before it is walked.
 */
export class AcceptQuotationDto {
  @Transform(person)
  @IsString()
  @Length(SIGNER_NAME_MIN, SIGNER_NAME_MAX)
  name!: string;

  @IsOptional()
  @Transform(personOrNull)
  @IsString()
  @MaxLength(SIGNER_JOB_TITLE_MAX)
  jobTitle?: string | null;

  @Equals(true, { message: 'Tick the box to accept' })
  agree!: boolean;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SIGNATURE_STROKES_MAX)
  strokes!: unknown[];
}
