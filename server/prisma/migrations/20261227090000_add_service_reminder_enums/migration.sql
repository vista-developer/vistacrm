-- Service reminders (plan 25, part A): the two service subjects. Enum values only; they are used by
-- the next migration, which cannot share a transaction with the statements that add them.
ALTER TYPE "ReminderSubject"  ADD VALUE 'SERVICE_DUE';
ALTER TYPE "ReminderSubject"  ADD VALUE 'SERVICE_OVERDUE';
ALTER TYPE "NotificationKind" ADD VALUE 'SERVICE_DUE';
ALTER TYPE "NotificationKind" ADD VALUE 'SERVICE_OVERDUE';
