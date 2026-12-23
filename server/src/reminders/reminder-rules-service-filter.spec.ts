import { BadRequestException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../common/types/auth-user';
import type { PrismaService } from '../prisma/prisma.service';
import type { CreateReminderRuleDto } from './dto/reminder-rule-fields.dto';
import { ReminderRulesService } from './reminder-rules.service';
import { ReminderRegistry } from './reminder.registry';
import type { ReminderResolver } from './reminder.types';

const USER = {
  id: 'u1',
  companyId: 'c1',
  isSuperAdmin: false,
  companyRole: { id: 'r', code: 'ADMIN', name: 'Admin', systemRole: null },
  permissions: { REMINDERS: { configure: true } },
} as unknown as AuthUser;

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

function build(): { service: ReminderRulesService; known: jest.Mock } {
  const created: unknown[] = [];
  const tx = {
    $executeRaw: () => Promise.resolve(0),
    reminderRule: {
      findMany: () => Promise.resolve([]),
      create: ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          ...data,
          id: 'new',
          version: 1,
          updatedAt: new Date(),
        };
        created.push(row);
        return Promise.resolve(row);
      },
    },
  };
  const prisma = {
    $transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
  } as unknown as PrismaService;
  const known = jest.fn((_company: string, ids: readonly string[]) =>
    Promise.resolve(ids.filter((id) => id === A)),
  );
  const registry = new ReminderRegistry();
  registry.register({
    subject: 'SERVICE_OVERDUE',
    recipientRoles: ['ASSIGNEE', 'REPORTING_MANAGER', 'ADMINS'],
    dailyRoles: ['ASSIGNEE', 'REPORTING_MANAGER'],
    hasOwnTime: false,
    timings: ['DAYS_AT_TIME', 'DAILY'],
    serviceFilter: true,
    dayRange: (kind: 'STAFF' | 'CLIENT') =>
      kind === 'STAFF' ? { min: 1, max: 30 } : null,
    dayMessage: () => 'Choose 1 to 30 days after the due day',
    knownServiceIds: known,
  } as unknown as ReminderResolver);
  registry.register({
    subject: 'FOLLOW_UP_DUE',
    recipientRoles: ['ASSIGNEE'],
    hasOwnTime: true,
  } as unknown as ReminderResolver);
  const service = new ReminderRulesService(
    prisma,
    { record: () => Promise.resolve() } as unknown as AuditService,
    registry,
  );
  return { service, known };
}

function dto(
  extra: Partial<CreateReminderRuleDto> = {},
): CreateReminderRuleDto {
  return {
    subject: 'SERVICE_OVERDUE',
    timing: 'DAYS_AT_TIME',
    offsetDaysList: [1, 3],
    sendTime: '08:30',
    channels: ['IN_APP'],
    recipientRoles: ['ASSIGNEE'],
    grouped: true,
    isActive: true,
    ...extra,
  };
}

describe('rules with an Only for list', () => {
  it('saves a rule limited to known services', async () => {
    const { service, known } = build();
    const item = await service.create(USER, dto({ serviceIds: [A] }));
    expect(item.serviceIds).toEqual([A]);
    expect(known).toHaveBeenCalledWith('c1', [A]);
  });

  it('saves a rule with no list without asking the catalog', async () => {
    const { service, known } = build();
    const item = await service.create(USER, dto());
    expect(item.serviceIds).toEqual([]);
    expect(known).not.toHaveBeenCalled();
  });

  it('refuses a service the catalog does not know, on serviceIds', async () => {
    const { service } = build();
    const error: unknown = await service
      .create(USER, dto({ serviceIds: [A, B] }))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect(
      (error as BadRequestException).getResponse() as {
        fieldErrors: Record<string, string[]>;
      },
    ).toMatchObject({
      fieldErrors: { serviceIds: ['Choose services from the catalog'] },
    });
  });

  it('refuses a list on a subject without a service filter', async () => {
    const { service } = build();
    await expect(
      service.create(
        USER,
        dto({
          subject: 'FOLLOW_UP_DUE',
          timing: 'DAY_AT_TIME',
          offsetDays: 1,
          offsetDaysList: undefined,
          serviceIds: [A],
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses every day for admins on a service subject', async () => {
    const { service } = build();
    await expect(
      service.create(
        USER,
        dto({
          timing: 'DAILY',
          offsetDays: 1,
          offsetDaysList: undefined,
          recipientRoles: ['ADMINS'],
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
