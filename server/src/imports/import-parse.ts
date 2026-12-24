import { plainToInstance } from 'class-transformer';
import { validateSync, type ValidationError } from 'class-validator';
import { fieldError } from '../common/errors/field-error';
import type { ImportOptions, RowProblem } from './import-target';

const WORDS: Record<string, (label: string) => string> = {
  isNotEmpty: (label) => `${label} is required`,
  maxLength: (label) => `${label} is too long`,
  isEmail: () => 'Enter a valid email address',
  isISO31661Alpha2: () => 'Choose a valid country',
  isIn: (label) => `Choose a valid ${label.toLowerCase()}`,
  isUuid: (label) => `Choose a valid ${label.toLowerCase()}`,
  arrayMaxSize: (label) => `${label} has too many values`,
  arrayUnique: (label) => `${label} has a value twice`,
  matches: (label) => `${label} is not valid`,
};

/** A plain sentence for one failed rule. Never quotes the value. */
export function constraintMessage(label: string, constraint: string): string {
  return (WORDS[constraint] ?? ((l: string) => `${l} is not valid`))(label);
}

function collect(
  errors: readonly ValidationError[],
  labels: Readonly<Record<string, string>>,
  fieldOf: Readonly<Record<string, string>>,
  out: RowProblem[],
): void {
  for (const error of errors) {
    const label = labels[error.property] ?? error.property;
    const field = fieldOf[error.property] ?? error.property;
    const rules = Object.keys(error.constraints ?? {});
    // A missing value is "required", whatever other rules it also fails.
    const first = rules.includes('isNotEmpty') ? 'isNotEmpty' : rules[0];
    if (first !== undefined) {
      out.push({ field, message: constraintMessage(label, first) });
    } else if (error.children !== undefined) {
      collect(error.children, labels, fieldOf, out);
    }
  }
}

/**
 * Runs the owning module's own Create DTO (its transforms and class-validator
 * rules) over one row (plan 27, 5.6). `labels` and `fieldOf` turn a DTO
 * property into the heading words and the import column it came from. The
 * problems carry no cell value.
 */
export function validateRow<T extends object>(
  type: new () => T,
  plain: Record<string, unknown>,
  labels: Readonly<Record<string, string>>,
  fieldOf: Readonly<Record<string, string>>,
): { dto: T | null; problems: RowProblem[] } {
  const dto = plainToInstance(type, plain);
  const errors = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  if (errors.length === 0) return { dto, problems: [] };
  const problems: RowProblem[] = [];
  collect(errors, labels, fieldOf, problems);
  return { dto: null, problems };
}

/** Tags are split on `;` or `,`; blanks dropped. No tags gives undefined. */
export function splitTags(text: string): string[] | undefined {
  const names = text
    .split(/[;,]/)
    .map((name) => name.trim())
    .filter((name) => name !== '');
  return names.length === 0 ? undefined : names;
}

/** A file cell that is empty after trimming counts as not given. */
export function given(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === '' ? undefined : trimmed;
}

/**
 * Adds problems found by the DTO, except on a column that already has one
 * (a source that was not found would otherwise also read "not valid").
 */
export function addProblems(
  into: RowProblem[],
  more: readonly RowProblem[],
): void {
  for (const problem of more) {
    if (!into.some((existing) => existing.field === problem.field)) {
      into.push(problem);
    }
  }
}

/**
 * Options that only leads have: a default source, and adding duplicates
 * anyway. Companies and contacts have unique keys, so both are refused
 * (400 on the field).
 */
export function assertKeyedOptions(
  options: ImportOptions,
  skipped: string,
): void {
  if (options.defaultSourceId !== undefined) {
    throw fieldError(
      'defaultSourceId',
      'This field is not used for this import',
    );
  }
  if (options.duplicates !== 'SKIP') {
    throw fieldError('duplicates', `${skipped} are always skipped`);
  }
}

export const MSG_CANNOT_ASSIGN = 'You cannot assign records to other people';

/**
 * The "Assign to" option names someone else but the importer no longer has
 * the Assign right (checked again for every row and when the import starts).
 */
export function optionOwnerProblem(
  ownerId: string | undefined,
  importerId: string,
  mayAssign: boolean,
): RowProblem | null {
  return ownerId !== undefined && ownerId !== importerId && !mayAssign
    ? { field: 'owner', message: MSG_CANNOT_ASSIGN }
    : null;
}
