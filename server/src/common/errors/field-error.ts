import { BadRequestException } from '@nestjs/common';

/** 400 with the message on one field, in the shape the global filter returns as fieldErrors. */
export function fieldError(
  field: string,
  message: string,
): BadRequestException {
  return new BadRequestException({
    message,
    fieldErrors: { [field]: [message] },
  });
}

/** 400 with one entry per problem path (`content.sections[3].blocks[2]`, `intro[0].text`). */
export function issuesError(
  issues: readonly { path: string; message: string }[],
): BadRequestException {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    fieldErrors[issue.path] = [
      ...(fieldErrors[issue.path] ?? []),
      issue.message,
    ];
  }
  const first = issues[0];
  return new BadRequestException({
    message: first === undefined ? 'Check the fields' : first.message,
    fieldErrors,
  });
}
