import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';
import {
  EXPORT_FORMATS,
  EXPORT_MAX_COLUMNS,
  EXPORT_MAX_IDS,
} from '../constants';
import { toList } from '../transforms';

/**
 * Like `toList`, but an empty value stays an empty list, so `columns=` is
 * refused instead of reading as "not sent".
 */
export function toExportList({ value }: { value: unknown }): unknown {
  if (value === '' || (Array.isArray(value) && value.length === 0)) return [];
  const list = toList({ value });
  return list === undefined ? [] : list;
}

/** `format`: Excel or CSV. Used on every Export DTO. */
export function ExportFormatField(): PropertyDecorator {
  return applyDecorators(
    IsOptional(),
    IsIn(EXPORT_FORMATS, { message: 'Choose a valid file format' }),
  );
}

/** `columns`: registry keys, comma list. */
export function ExportColumnsField(keys: readonly string[]): PropertyDecorator {
  return applyDecorators(
    IsOptional(),
    Transform(toExportList),
    IsArray({ message: 'Choose a valid list of columns' }),
    ArrayMinSize(1, { message: 'Choose at least one column' }),
    ArrayMaxSize(EXPORT_MAX_COLUMNS, { message: 'Choose fewer columns' }),
    IsIn(keys, { each: true, message: 'This column does not exist' }),
  );
}

/** `ids`: the selected rows. Declared only on lists that have row selection. */
export function ExportIdsField(): PropertyDecorator {
  return applyDecorators(
    IsOptional(),
    Transform(toExportList),
    IsArray({ message: 'Choose valid rows to export' }),
    ArrayMinSize(1, { message: 'Choose at least one row to export' }),
    ArrayMaxSize(EXPORT_MAX_IDS, {
      message: 'Export at most 100 selected rows at a time',
    }),
    IsUUID('4', { each: true, message: 'Choose valid rows to export' }),
  );
}

/**
 * `ids` on a list without row selection: declared only so the answer is a
 * plain-word message, never "property ids should not exist".
 */
export function ExportIdsRefused(): PropertyDecorator {
  return applyDecorators(
    IsOptional(),
    IsIn([], { message: 'These rows cannot be exported one by one' }),
  );
}
