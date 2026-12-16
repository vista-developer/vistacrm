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
