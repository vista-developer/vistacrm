import { registerDecorator, type ValidationOptions } from 'class-validator';
import { isAllowedPushEndpoint } from '../push/push-endpoint';

export const MSG_PUSH_ENDPOINT_NOT_SUPPORTED =
  "This browser's push service is not supported";

/** The push endpoint host must be on `PUSH_ENDPOINT_HOSTS` (plan 28c, 4.3). */
export function IsPushEndpoint(options?: ValidationOptions): PropertyDecorator {
  return (object, propertyName) => {
    registerDecorator({
      name: 'isPushEndpoint',
      target: object.constructor,
      propertyName: propertyName as string,
      options: { message: MSG_PUSH_ENDPOINT_NOT_SUPPORTED, ...options },
      validator: {
        validate: (value: unknown): boolean =>
          typeof value === 'string' && isAllowedPushEndpoint(value),
      },
    });
  };
}
