-- New enum values for payment reminders (plan 23). Their own migration: a new value cannot be used
-- in the transaction that adds it.
ALTER TYPE "ReminderSubject"       ADD VALUE 'PAYMENT_DUE';
ALTER TYPE "ReminderSubject"       ADD VALUE 'PAYMENT_OVERDUE';
ALTER TYPE "NotificationKind"      ADD VALUE 'PAYMENT_DUE';
ALTER TYPE "NotificationKind"      ADD VALUE 'PAYMENT_OVERDUE';
ALTER TYPE "ReminderTiming"        ADD VALUE 'DAYS_AT_TIME';
ALTER TYPE "ReminderTiming"        ADD VALUE 'DAILY';
ALTER TYPE "ReminderRecipientRole" ADD VALUE 'ADMINS';
ALTER TYPE "ReminderRecipientRole" ADD VALUE 'CLIENT_BILLING_CONTACTS';
ALTER TYPE "ReminderSkipReason"    ADD VALUE 'NO_DOCUMENT';
ALTER TYPE "ReminderSkipReason"    ADD VALUE 'PAYMENT_PROCESSING';
ALTER TYPE "ReminderSkipReason"    ADD VALUE 'ALREADY_TODAY';
ALTER TYPE "AutoProformaReason"    ADD VALUE 'AMOUNT_DIFFERS';
