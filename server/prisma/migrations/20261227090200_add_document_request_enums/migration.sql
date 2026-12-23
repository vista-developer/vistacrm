-- Document requests (plan 25, part B): the new subject, notification kind and client recipient role.
-- Enum values only; they are used by the next migration, which cannot share a transaction with the
-- statements that add them.
ALTER TYPE "ReminderSubject"       ADD VALUE 'DOCUMENT_REQUEST';
ALTER TYPE "NotificationKind"      ADD VALUE 'DOCUMENT_REQUEST';
ALTER TYPE "ReminderRecipientRole" ADD VALUE 'CLIENT_DOCUMENT_CONTACTS';
