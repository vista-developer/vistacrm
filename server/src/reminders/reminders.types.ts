import type {
  ReminderChannel,
  ReminderRecipientRole,
  ReminderSubject,
  ReminderTiming,
} from '../generated/prisma/client';

export type {
  ReminderChannel,
  ReminderRecipientRole,
  ReminderSubject,
  ReminderTiming,
};

/** Wire type, mirrored in client/src/types/index.ts (plan 17, section 4). */
export type ReminderRuleItem = {
  id: string;
  subject: ReminderSubject;
  timing: ReminderTiming;
  offsetDays: number | null;
  /** "HH:mm", company time. */
  sendTime: string | null;
  minutesBefore: number | null;
  /** DAYS_AT_TIME: the days relative to the due date, sorted. Empty otherwise. */
  offsetDaysList: number[];
  channels: ReminderChannel[];
  recipientRoles: ReminderRecipientRole[];
  grouped: boolean;
  isActive: boolean;
  /** Service subjects: the catalog services the rule is for. Empty = every service. */
  serviceIds: string[];
  /** The one schedule for the client's contacts (plan 23). */
  isClientSchedule: boolean;
  /** `createdById` is null. */
  isDefault: boolean;
  version: number;
  updatedAt: string;
  /** Both are REMINDERS.configure. */
  actions: { edit: boolean; delete: boolean };
};
