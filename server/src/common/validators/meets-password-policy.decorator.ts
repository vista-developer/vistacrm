import { registerDecorator, ValidationOptions } from 'class-validator';
import {
  checkPasswordPolicy,
  PASSWORD_RULE_MESSAGES,
  PasswordRule,
} from '../password-policy';

const ALL_RULES = Object.keys(PASSWORD_RULE_MESSAGES) as PasswordRule[];

/**
 * Validates a password against the shared policy. Registers one constraint per
 * rule so every failed rule yields its own message.
 */
export function MeetsPasswordPolicy(
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (target: object, propertyName: string | symbol): void => {
    for (const rule of ALL_RULES) {
      registerDecorator({
        name: `passwordRule_${rule}`,
        target: target.constructor,
        propertyName: String(propertyName),
        options: {
          message: PASSWORD_RULE_MESSAGES[rule],
          ...validationOptions,
        },
        validator: {
          validate: (value: unknown): boolean =>
            typeof value !== 'string' ||
            !checkPasswordPolicy(value).includes(rule),
        },
      });
    }
  };
}
