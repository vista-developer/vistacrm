import 'reflect-metadata';

jest.mock('../users/users.service', () => ({
  UsersService: class UsersService {},
}));

import { PermissionModule } from '../generated/prisma/client';
import { REQUIRE_PERMISSION_KEY } from '../common/decorators/require-permission.decorator';
import { ProformasController } from '../proformas/proformas.controller';
import { ReminderRulesController } from './reminder-rules.controller';
import {
  assertRuleFields,
  type RuleFields,
  type RuleSupports,
} from './reminder-rule-checks';

const SUPPORTS: RuleSupports = {
  subject: 'PAYMENT_DUE',
  hasOwnTime: false,
  recipientRoles: ['OWNER', 'ADMINS', 'CLIENT_BILLING_CONTACTS'],
  timings: ['DAYS_AT_TIME', 'DAILY'],
  staffDays: { min: -30, max: 0 },
  clientDays: { min: 0, max: 30 },
};

function rule(extra: Partial<RuleFields> = {}): RuleFields {
  return {
    timing: 'DAYS_AT_TIME',
    offsetDays: null,
    sendTime: '09:00',
    minutesBefore: null,
    offsetDaysList: [0, 3],
    channels: ['EMAIL'],
    recipientRoles: ['CLIENT_BILLING_CONTACTS'],
    grouped: true,
    isActive: true,
    ...extra,
  };
}

function check(extra: Partial<RuleFields>, supports = SUPPORTS): void {
  assertRuleFields(rule(extra), {}, supports);
}

describe('assertRuleFields for payment subjects', () => {
  it('accepts a valid client day list', () => {
    expect(() => check({})).not.toThrow();
  });

  it.each([
    ['DAY_AT_TIME', { timing: 'DAY_AT_TIME' as const, offsetDays: 0 }],
    ['days out of range', { offsetDaysList: [-1, 2] }],
    ['days past 30', { offsetDaysList: [0, 31] }],
    ['an empty list', { offsetDaysList: [] }],
    [
      'more than 10 days',
      { offsetDaysList: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
    ],
    ['duplicate days', { offsetDaysList: [2, 2] }],
    ['a client rule by app', { channels: ['IN_APP' as const] }],
    [
      'staff and client roles together',
      {
        recipientRoles: ['OWNER' as const, 'CLIENT_BILLING_CONTACTS' as const],
      },
    ],
    ['a client rule not grouped', { grouped: false }],
  ])('refuses %s', (_name, extra) => {
    expect(() => check(extra)).toThrow();
  });

  it('refuses a client rule on the overdue subject', () => {
    expect(() =>
      check(
        {},
        {
          ...SUPPORTS,
          subject: 'PAYMENT_OVERDUE',
          clientDays: null,
          staffDays: { min: 1, max: 30 },
        },
      ),
    ).toThrow();
  });
});

describe('route permissions of feature 23', () => {
  function requirement(controller: object, method: string): unknown {
    const handler = (controller as Record<string, unknown>)[method];
    return Reflect.getMetadata(REQUIRE_PERMISSION_KEY, handler as object);
  }

  it.each(['getPeriodSettings', 'savePeriodSettings'])(
    '%s needs PROFORMAS configure',
    (method) => {
      expect(requirement(ProformasController.prototype, method)).toEqual({
        module: PermissionModule.PROFORMAS,
        action: 'configure',
      });
    },
  );

  it('lists reminder subjects with REMINDERS view', () => {
    expect(requirement(ReminderRulesController.prototype, 'subjects')).toEqual({
      module: PermissionModule.REMINDERS,
      action: 'view',
    });
  });
});
