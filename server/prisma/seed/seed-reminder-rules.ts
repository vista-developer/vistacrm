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
 * The default quotation reminders (plan 19, 5.7). Same two rows migration 20261219090200 inserts for
 * existing companies. Day rules only: no own time, so DAY_AT_TIME at 08:30.
 */
export const DEFAULT_QUOTATION_REMINDER_RULES = [
  {
    subject: 'QUOTATION_EXPIRY',
    timing: 'DAY_AT_TIME',
    offsetDays: -2,
    sendTime: '08:30',
    minutesBefore: null,
    channels: ['IN_APP', 'EMAIL'],
    recipientRoles: ['OWNER'],
    grouped: true,
    isActive: true,
  },
  {
    subject: 'QUOTATION_NO_RESPONSE',
    timing: 'DAY_AT_TIME',
    offsetDays: 3,
    sendTime: '08:30',
    minutesBefore: null,
    channels: ['IN_APP', 'EMAIL'],
    recipientRoles: ['OWNER'],
    grouped: true,
    isActive: true,
  },
] as const;

/**
 * The default payment reminders (plan 23). Same four rows migration 20261225090100 inserts for existing
 * companies: the client schedule, then the owner, the owner with admins, and the manager.
 */
export const DEFAULT_PAYMENT_REMINDER_RULES = [
  {
    subject: 'PAYMENT_DUE',
    offsetDaysList: [0, 3, 7],
    sendTime: '09:00',
    channels: ['EMAIL'],
    recipientRoles: ['CLIENT_BILLING_CONTACTS'],
  },
  {
    subject: 'PAYMENT_DUE',
    offsetDaysList: [0],
    sendTime: '08:30',
    channels: ['IN_APP'],
    recipientRoles: ['OWNER'],
  },
  {
    subject: 'PAYMENT_OVERDUE',
    offsetDaysList: [3],
    sendTime: '08:30',
    channels: ['IN_APP', 'EMAIL'],
    recipientRoles: ['OWNER', 'ADMINS'],
  },
  {
    subject: 'PAYMENT_OVERDUE',
    offsetDaysList: [7],
    sendTime: '08:30',
    channels: ['IN_APP', 'EMAIL'],
    recipientRoles: ['REPORTING_MANAGER'],
  },
] as const;

/**
 * The default service-work reminders (plan 25, 3.2). Same four rows migration 20261227090100 inserts
 * for existing companies. All grouped and on, at 08:30, in the app and by email, for every service.
 */
export const DEFAULT_SERVICE_REMINDER_RULES = [
  {
    subject: 'SERVICE_DUE',
    offsetDaysList: [-7, -3, 0],
    recipientRoles: ['ASSIGNEE'],
  },
  {
    subject: 'SERVICE_OVERDUE',
    offsetDaysList: [1, 3, 7],
    recipientRoles: ['ASSIGNEE'],
  },
  {
    subject: 'SERVICE_OVERDUE',
    offsetDaysList: [3],
    recipientRoles: ['REPORTING_MANAGER'],
  },
  {
    subject: 'SERVICE_OVERDUE',
    offsetDaysList: [7],
    recipientRoles: ['ADMINS'],
  },
] as const;

/**
 * The default documents schedule (plan 25, 3.4). Same row migration 20261227090300 inserts for existing
 * companies: the client's reminders 3, 7 and 14 days after asking, by email at 09:00.
 */
export const DEFAULT_DOCUMENT_SCHEDULE = {
  subject: 'DOCUMENT_REQUEST',
  offsetDaysList: [3, 7, 14],
  sendTime: '09:00',
  channels: ['EMAIL'],
  recipientRoles: ['CLIENT_DOCUMENT_CONTACTS'],
} as const;

/**
 * Runs inside the caller transaction, for a company the seed has just created only. An existing
 * company already got these from the migrations, and a default an admin deleted must stay deleted.
 * Each subject is seeded only when it has no rule yet.
 */
export async function seedReminderRules(
  tx: Pick<PrismaClient, 'reminderRule'>,
  companyId: string,
  companyCreated: boolean,
): Promise<{ created: number }> {
  if (!companyCreated) return { created: 0 };
  let created = 0;

  const followUps = await tx.reminderRule.count({
    where: { companyId, subject: 'FOLLOW_UP_DUE' },
  });
  if (followUps === 0) {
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
    created += result.count;
  }

  for (const r of DEFAULT_QUOTATION_REMINDER_RULES) {
    const existing = await tx.reminderRule.count({
      where: { companyId, subject: r.subject },
    });
    if (existing > 0) continue;
    await tx.reminderRule.create({
      data: {
        companyId,
        subject: r.subject,
        timing: r.timing,
        offsetDays: r.offsetDays,
        sendTime: r.sendTime,
        minutesBefore: r.minutesBefore,
        channels: [...r.channels],
        recipientRoles: [...r.recipientRoles],
        grouped: r.grouped,
        isActive: r.isActive,
      },
    });
    created += 1;
  }
  const payments = await tx.reminderRule.count({
    where: { companyId, subject: { in: ['PAYMENT_DUE', 'PAYMENT_OVERDUE'] } },
  });
  if (payments === 0) {
    const result = await tx.reminderRule.createMany({
      data: DEFAULT_PAYMENT_REMINDER_RULES.map((r) => ({
        companyId,
        subject: r.subject,
        timing: 'DAYS_AT_TIME' as const,
        offsetDays: null,
        offsetDaysList: [...r.offsetDaysList],
        sendTime: r.sendTime,
        minutesBefore: null,
        channels: [...r.channels],
        recipientRoles: [...r.recipientRoles],
        grouped: true,
        isActive: true,
      })),
    });
    created += result.count;
  }
  const services = await tx.reminderRule.count({
    where: { companyId, subject: { in: ['SERVICE_DUE', 'SERVICE_OVERDUE'] } },
  });
  if (services === 0) {
    const result = await tx.reminderRule.createMany({
      data: DEFAULT_SERVICE_REMINDER_RULES.map((r) => ({
        companyId,
        subject: r.subject,
        timing: 'DAYS_AT_TIME' as const,
        offsetDays: null,
        offsetDaysList: [...r.offsetDaysList],
        serviceIds: [],
        sendTime: '08:30',
        minutesBefore: null,
        channels: ['IN_APP' as const, 'EMAIL' as const],
        recipientRoles: [...r.recipientRoles],
        grouped: true,
        isActive: true,
      })),
    });
    created += result.count;
  }
  const documents = await tx.reminderRule.count({
    where: { companyId, subject: 'DOCUMENT_REQUEST' },
  });
  if (documents === 0) {
    const d = DEFAULT_DOCUMENT_SCHEDULE;
    await tx.reminderRule.create({
      data: {
        companyId,
        subject: d.subject,
        timing: 'DAYS_AT_TIME',
        offsetDays: null,
        offsetDaysList: [...d.offsetDaysList],
        sendTime: d.sendTime,
        minutesBefore: null,
        channels: [...d.channels],
        recipientRoles: [...d.recipientRoles],
        grouped: true,
        isActive: true,
      },
    });
    created += 1;
  }
  return { created };
}
