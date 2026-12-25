import { registerDecorator, ValidationOptions } from 'class-validator';

/** A string with at most `max` lines; blank lines count (plan 28d, 5.5). */
export function isWithinLines(value: unknown, max: number): boolean {
  return typeof value !== 'string' || value.split('\n').length <= max;
}

export function IsSignatureLines(
  max: number,
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (target: object, propertyName: string | symbol): void => {
    registerDecorator({
      name: 'isSignatureLines',
      target: target.constructor,
      propertyName: String(propertyName),
      constraints: [max],
      options: validationOptions,
      validator: {
        validate: (value: unknown, args): boolean => {
          const [limit] = args?.constraints as [number];
          return isWithinLines(value, limit);
        },
      },
    });
  };
}
