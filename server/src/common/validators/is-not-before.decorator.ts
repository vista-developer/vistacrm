import { registerDecorator, ValidationOptions } from 'class-validator';

/**
 * A string date (`YYYY-MM-DD`) that is not before the date in `other` on the
 * same object. Nothing to compare (either one missing or not a string) passes;
 * the other decorators judge those.
 */
export function IsNotBefore(
  other: string,
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (target: object, propertyName: string | symbol): void => {
    registerDecorator({
      name: 'isNotBefore',
      target: target.constructor,
      propertyName: String(propertyName),
      constraints: [other],
      options: validationOptions,
      validator: {
        validate: (value: unknown, args): boolean => {
          const [name] = args?.constraints as [string];
          const first = (args?.object as Record<string, unknown>)[name];
          if (typeof value !== 'string' || typeof first !== 'string') {
            return true;
          }
          return value >= first;
        },
      },
    });
  };
}
