-- Reminder subjects, notification kinds and the OWNER recipient role for quotations.
-- Enum values only: a value added by ALTER TYPE cannot be used in the same transaction, so the rules
-- that use them are inserted by the next migration.

-- AlterEnum
ALTER TYPE "ReminderSubject" ADD VALUE 'QUOTATION_EXPIRY';
ALTER TYPE "ReminderSubject" ADD VALUE 'QUOTATION_NO_RESPONSE';

-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'QUOTATION_EXPIRY';
ALTER TYPE "NotificationKind" ADD VALUE 'QUOTATION_NO_RESPONSE';

-- AlterEnum
ALTER TYPE "ReminderRecipientRole" ADD VALUE 'OWNER';
