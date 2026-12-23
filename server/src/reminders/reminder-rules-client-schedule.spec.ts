import { ConflictException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/types/auth-user';
import type { PrismaService } from '../prisma/prisma.service';
import type { CreateReminderRuleDto } from './dto/reminder-rule-fields.dto';
import { MSG_CLIENT_SECOND } from './reminder-rule-checks';
import { ReminderRulesService } from './reminder-rules.service';
import { ReminderRegistry } from './reminder.registry';
import type { DayRange, ReminderResolver } from './reminder.types';

const USER = {
  id: 'u1',
  companyId: 'c1',
  isSuperAdmin: false,
  companyRole: { id: 'r', code: 'ADMIN', name: 'Admin', systemRole: null },
  permissions: { REMINDERS: { configure: true } },
} as unknown as AuthUser;

const existingClient = {
  id: 'r1',
  subject: 'PAYMENT_DUE',
  version: 1,
  createdById: null,
  updatedAt: new Date('2026-12-18T00:00:00.000Z'),
  timing: 'DAYS_AT_TIME',
  offsetDays: null,
  sendTime: '09:00',
  minutesBefore: null,
  offsetDaysList: [1],
  channels: ['EMAIL'],
  recipientRoles: ['CLIENT_BILLING_CONTACTS'],
  grouped: true,
  isActive: true,
  serviceIds: [],
};

function dto(
  extra: Partial<CreateReminderRuleDto> = {},
): CreateReminderRuleDto {
  return {
    subject: 'PAYMENT_DUE',
    timing: 'DAYS_AT_TIME',
    offsetDaysList: [0, 3],
    sendTime: '09:00',
    channels: ['EMAIL'],
    recipientRoles: ['CLIENT_BILLING_CONTACTS'],
    grouped: true,
    isActive: true,
    ...extra,
  };
}

function build(
  rules: unknown[],
  createError: Error | null = null,
): ReminderRulesService {
  const tx = {
    $executeRaw: () => Promise.resolve(0),
    reminderRule: {
      findMany: () => Promise.resolve(rules),
      create: () =>
        createError === null
          ? Promise.resolve({ ...existingClient, id: 'new' })
          : Promise.reject(createError),
    },
    reminderEvent: { deleteMany: () => Promise.resolve({ count: 0 }) },
  };
  const prisma = {
    $transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as PrismaService;
  const registry = new ReminderRegistry();
  registry.register({
    subject: 'PAYMENT_DUE',
    recipientRoles: [
      'OWNER',
      'REPORTING_MANAGER',
      'ADMINS',
      'CLIENT_BILLING_CONTACTS',
    ],
    hasOwnTime: false,
    timings: ['DAYS_AT_TIME', 'DAILY'],
    dayRange: (kind: 'STAFF' | 'CLIENT'): DayRange =>
      kind === 'STAFF' ? { min: -30, max: 0 } : { min: 0, max: 30 },
  } as unknown as ReminderResolver);
  return new ReminderRulesService(
    prisma,
    { record: () => Promise.resolve() } as unknown as AuditService,
    registry,
  );
}

describe('a second client schedule', () => {
  it('is refused with 409 when one already exists', async () => {
    await expect(build([existingClient]).create(USER, dto())).rejects.toThrow(
      new ConflictException(MSG_CLIENT_SECOND),
    );
  });

  it('is refused with 409 when the unique index trips', async () => {
    const violation = Object.assign(new Error('unique'), {
      code: 'P2002',
      meta: { target: ['ReminderRule_one_client_schedule'] },
    });
    await expect(build([], violation).create(USER, dto())).rejects.toThrow(
      new ConflictException(MSG_CLIENT_SECOND),
    );
  });

  it('is allowed for the first client schedule', async () => {
    await expect(build([]).create(USER, dto())).resolves.toBeDefined();
  });

  it('does not count a staff rule as a client schedule', async () => {
    const staff = {
      ...existingClient,
      recipientRoles: ['OWNER'],
      channels: ['IN_APP'],
    };
    await expect(build([staff]).create(USER, dto())).resolves.toBeDefined();
  });
});
