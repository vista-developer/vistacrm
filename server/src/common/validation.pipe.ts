import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

function collect(
  errors: ValidationError[],
  prefix: string,
  out: Record<string, string[]>,
): void {
  for (const error of errors) {
    const path = prefix ? `${prefix}.${error.property}` : error.property;
    if (error.constraints) {
      out[path] = [...(out[path] ?? []), ...Object.values(error.constraints)];
    }
    if (error.children?.length) collect(error.children, path, out);
  }
}

export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors: ValidationError[]): BadRequestException => {
      const fieldErrors: Record<string, string[]> = {};
      collect(errors, '', fieldErrors);
      const first = Object.values(fieldErrors)[0]?.[0] ?? 'Validation failed';
      return new BadRequestException({ message: first, fieldErrors });
    },
  });
}
