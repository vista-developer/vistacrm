import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { isApiError } from "@/lib/api-error";
import type { ApiError } from "@/types";

/**
 * Places an API error next to its field when it maps to one, else hands the
 * message to `setFormError`. `fieldFor` maps a non-field error (409, 404, ...) to an API field;
 * `fieldMap` renames API fields to form field names where they differ.
 */
export function applyApiError<T extends FieldValues>(
  err: unknown,
  {
    setError,
    setFormError,
    fields,
    fieldFor,
    fieldMap = {},
  }: {
    setError: UseFormSetError<T>;
    setFormError: (message: string | null) => void;
    fields: readonly string[];
    fieldFor?: (err: ApiError) => string | null;
    fieldMap?: Record<string, string>;
  },
): void {
  if (!isApiError(err)) {
    setFormError("Something went wrong. Try again.");
    return;
  }
  let placed = false;
  for (const [field, messages] of Object.entries(err.fieldErrors ?? {})) {
    if (fields.includes(field)) {
      setError((fieldMap[field] ?? field) as Path<T>, { message: messages.join(". ") });
      placed = true;
    }
  }
  const target = fieldFor?.(err);
  if (target && fields.includes(target)) {
    setError((fieldMap[target] ?? target) as Path<T>, { message: err.message });
    placed = true;
  }
  if (!placed) setFormError(err.message);
}
