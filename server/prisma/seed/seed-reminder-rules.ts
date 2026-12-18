import { PrismaClient } from '../../src/generated/prisma/client';

/** The default follow-up reminders (plan 17, section 3). Same four rows the migration inserts. */
export const DEFAULT_FOLLOW_UP_REMINDER_RULES = [
  {
    timing: 'DAY_AT_TIME',
    offsetDays: 0,
    sendTime: '08:30',
    minutesBefore: null,
    channels: ['IN_APP', 'EMAIL'],
    recipientRoles: ['ASSIGNEE'],
    grouped: true,
    isActive: true,
  },
  {
    timing: 'BEFORE_TIME',
    offsetDays: null,
    sendTime: null,
    minutesBefore: 15,
    channels: ['IN_APP'],
    recipientRoles: ['ASSIGNEE'],
    grouped: false,
    isActive: true,
  },
  {
    timing: 'DAY_AT_TIME',
    offsetDays: 1,
    sendTime: '08:30',
    minutesBefore: null,
    channels: ['IN_APP', 'EMAIL'],
    recipientRoles: ['ASSIGNEE'],
    grouped: true,
    isActive: true,
  },
  {
    timing: 'DAY_AT_TIME',
    offsetDays: 2,
    sendTime: '08:30',
    minutesBefore: null,
    channels: ['IN_APP'],
    recipientRoles: ['REPORTING_MANAGER'],
    grouped: true,
    isActive: false,
  },
] as const;

/**
 * Runs inside the caller transaction, for a company the seed has just created only. An existing
 * company already got these from the migration, and a default an admin deleted must stay deleted.
 */
export async function seedReminderRules(
  tx: Pick<PrismaClient, 'reminderRule'>,
  companyId: string,
  companyCreated: boolean,
): Promise<{ created: number }> {
  if (!companyCreated) return { created: 0 };
  const existing = await tx.reminderRule.count({ where: { companyId } });
  if (existing > 0) return { created: 0 };
  const result = await tx.reminderRule.createMany({
    data: DEFAULT_FOLLOW_UP_REMINDER_RULES.map((r) => ({
      companyId,
      subject: 'FOLLOW_UP_DUE' as const,
      timing: r.timing,
      offsetDays: r.offsetDays,
      sendTime: r.sendTime,
      minutesBefore: r.minutesBefore,
      channels: [...r.channels],
      recipientRoles: [...r.recipientRoles],
      grouped: r.grouped,
      isActive: r.isActive,
    })),
  });
  return { created: result.count };
}
