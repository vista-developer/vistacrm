-- Raw SQL: a NULL "offsetDaysList" made every cardinality() test NULL, and a NULL CHECK passes.
-- Same branches as 20261225090100_add_payment_reminders, with the list required first.
ALTER TABLE "ReminderRule" DROP CONSTRAINT "ReminderRule_timing";
ALTER TABLE "ReminderRule"
  ADD CONSTRAINT "ReminderRule_timing" CHECK ("offsetDaysList" IS NOT NULL AND (
    CASE "timing"
      WHEN 'DAY_AT_TIME' THEN "offsetDays" IS NOT NULL AND "offsetDays" BETWEEN -30 AND 30
        AND "sendTime" IS NOT NULL AND "sendTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "minutesBefore" IS NULL AND cardinality("offsetDaysList") = 0
      WHEN 'BEFORE_TIME' THEN "offsetDays" IS NULL AND "sendTime" IS NULL
        AND "minutesBefore" IS NOT NULL AND "minutesBefore" BETWEEN 5 AND 1440 AND NOT "grouped"
        AND cardinality("offsetDaysList") = 0
      WHEN 'DAYS_AT_TIME' THEN "offsetDays" IS NULL
        AND cardinality("offsetDaysList") BETWEEN 1 AND 10
        AND -30 <= ALL("offsetDaysList") AND 30 >= ALL("offsetDaysList")
        AND "sendTime" IS NOT NULL AND "sendTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "minutesBefore" IS NULL
      WHEN 'DAILY' THEN "offsetDays" IS NOT NULL AND "offsetDays" BETWEEN -30 AND 30
        AND cardinality("offsetDaysList") = 0
        AND "sendTime" IS NOT NULL AND "sendTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "minutesBefore" IS NULL
      ELSE false
    END));
