-- The first version of "ReminderRule_timing" let a NULL offsetDays, sendTime or minutesBefore through,
-- because a CHECK passes when it evaluates to NULL. Require the fields of each timing explicitly.
ALTER TABLE "ReminderRule" DROP CONSTRAINT "ReminderRule_timing";
ALTER TABLE "ReminderRule"
  ADD CONSTRAINT "ReminderRule_timing" CHECK (
    CASE "timing"
      WHEN 'DAY_AT_TIME' THEN "offsetDays" IS NOT NULL AND "offsetDays" BETWEEN -30 AND 30
        AND "sendTime" IS NOT NULL AND "sendTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "minutesBefore" IS NULL
      ELSE "offsetDays" IS NULL AND "sendTime" IS NULL
        AND "minutesBefore" IS NOT NULL AND "minutesBefore" BETWEEN 5 AND 1440 AND NOT "grouped"
    END);
