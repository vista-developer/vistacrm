-- Raw SQL that Prisma cannot express: partial unique index and CHECK constraints for contacts.

-- One primary contact per account. Archived contacts never hold a role (CHECK below).
CREATE UNIQUE INDEX "Contact_one_primary_per_account"
  ON "Contact" ("accountId") WHERE "isPrimary" = true;

ALTER TABLE "Contact" ADD CONSTRAINT "Contact_first_name_not_blank_check"
  CHECK (btrim("firstName") <> '');
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_last_name_not_blank_check"
  CHECK ("lastName" IS NULL OR btrim("lastName") <> '');
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_normalized_email_check"
  CHECK (("email" IS NULL) = ("normalizedEmail" IS NULL)
    AND ("normalizedEmail" IS NULL OR "normalizedEmail" = lower(btrim("normalizedEmail"))));
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_normalized_phone_check"
  CHECK (("phone" IS NULL) = ("normalizedPhone" IS NULL)
    AND ("normalizedPhone" IS NULL OR "normalizedPhone" ~ '^\+[1-9][0-9]{6,14}$'));
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_roles_need_account_check"
  CHECK ("accountId" IS NOT NULL OR (NOT "isPrimary" AND NOT "isBillingContact"));
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_archived_has_no_roles_check"
  CHECK ("archivedAt" IS NULL OR (NOT "isPrimary" AND NOT "isBillingContact"));

-- One statement, so the table is never without the rule.
ALTER TABLE "EntityTag"
  DROP CONSTRAINT "EntityTag_exactly_one_link",
  ADD CONSTRAINT "EntityTag_exactly_one_link" CHECK (num_nonnulls("accountId", "contactId") = 1);
