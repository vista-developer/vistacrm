-- Lead, Activity and Attachment checks that Prisma cannot express.
ALTER TABLE "Lead"
  ADD CONSTRAINT "Lead_name_not_blank" CHECK (btrim("name") <> ''),
  ADD CONSTRAINT "Lead_email_normalized" CHECK (
    "normalizedEmail" IS NULL OR ("email" IS NOT NULL AND "normalizedEmail" = lower("normalizedEmail"))),
  ADD CONSTRAINT "Lead_phone_normalized" CHECK (
    "normalizedPhone" IS NULL OR ("phone" IS NOT NULL AND "normalizedPhone" ~ '^\+[1-9][0-9]{6,14}$')),
  ADD CONSTRAINT "Lead_creator_or_intake" CHECK ("createdById" IS NOT NULL OR "intakeKey" IS NOT NULL),
  ADD CONSTRAINT "Lead_intake_key_not_blank" CHECK ("intakeKey" IS NULL OR btrim("intakeKey") <> ''),
  ADD CONSTRAINT "Lead_unqualified_reason" CHECK (("status" = 'UNQUALIFIED') = ("unqualifiedReason" IS NOT NULL)),
  ADD CONSTRAINT "Lead_unqualified_note" CHECK ("unqualifiedNote" IS NULL OR "unqualifiedReason" IS NOT NULL),
  ADD CONSTRAINT "Lead_other_needs_note" CHECK (
    "unqualifiedReason" IS DISTINCT FROM 'OTHER' OR btrim(coalesce("unqualifiedNote", '')) <> ''),
  -- CASE, because jsonb_array_length fails on anything but an array.
  ADD CONSTRAINT "Lead_intake_answers_shape" CHECK (
    "intakeAnswers" IS NULL OR CASE WHEN jsonb_typeof("intakeAnswers") = 'array'
      THEN jsonb_array_length("intakeAnswers") <= 50 AND octet_length("intakeAnswers"::text) <= 65536
      ELSE false END);

ALTER TABLE "Activity"
  ADD CONSTRAINT "Activity_has_link" CHECK (num_nonnulls("leadId") >= 1),
  ADD CONSTRAINT "Activity_note_has_body" CHECK ("type" <> 'NOTE' OR btrim(coalesce("body", '')) <> '');

ALTER TABLE "Attachment"
  ADD CONSTRAINT "Attachment_has_link" CHECK (num_nonnulls("leadId") >= 1),
  ADD CONSTRAINT "Attachment_file_name_not_blank" CHECK (btrim("fileName") <> ''),
  ADD CONSTRAINT "Attachment_size" CHECK ("byteSize" BETWEEN 1 AND 10485760);

-- The only DROP: the old two-link check is replaced by one that includes leadId.
ALTER TABLE "EntityTag"
  DROP CONSTRAINT "EntityTag_exactly_one_link",
  ADD CONSTRAINT "EntityTag_exactly_one_link" CHECK (num_nonnulls("accountId", "contactId", "leadId") = 1);
