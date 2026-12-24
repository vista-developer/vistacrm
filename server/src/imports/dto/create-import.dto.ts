import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsUUID } from 'class-validator';

export const IMPORT_DUPLICATE_MODES = ['SKIP', 'IMPORT'] as const;
export type ImportDuplicateMode = (typeof IMPORT_DUPLICATE_MODES)[number];

/** A form sends an unfilled field as an empty string: that means not sent. */
function blankToUndefined({ value }: { value: unknown }): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

function idOrUndefined({ value }: { value: unknown }): unknown {
  const blank = blankToUndefined({ value });
  return typeof blank === 'string' ? blank.toLowerCase() : blank;
}

/** The text fields beside the file (plan 27, 4 Part C). */
export class CreateImportDto {
  @IsOptional()
  @Transform(idOrUndefined)
  @IsUUID('4', { message: 'Choose a source for rows without one' })
  defaultSourceId?: string;

  @IsOptional()
  @Transform(idOrUndefined)
  @IsUUID('4', { message: 'Choose a valid person' })
  ownerId?: string;

  @IsOptional()
  @Transform(blankToUndefined)
  @IsIn(IMPORT_DUPLICATE_MODES, { message: 'Choose a valid duplicate rule' })
  duplicates?: ImportDuplicateMode;
}

/** Start takes no body; the class exists so the POST has a DTO. */
export class StartImportDto {}

/** Cancel takes no body. */
export class CancelImportDto {}
