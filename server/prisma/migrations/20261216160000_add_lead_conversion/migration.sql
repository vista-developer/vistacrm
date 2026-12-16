ALTER TABLE "Lead"
  ADD COLUMN "convertedAt" TIMESTAMPTZ(3),
  ADD COLUMN "convertedAccountId" UUID,
  ADD COLUMN "convertedContactId" UUID;

ALTER TABLE "Lead"
  ADD CONSTRAINT "Lead_convertedAccountId_fkey" FOREIGN KEY ("convertedAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Lead_convertedContactId_fkey" FOREIGN KEY ("convertedContactId") REFERENCES "Contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Lead_conversion_targets" CHECK (
    ("status" = 'CONVERTED' AND num_nonnulls("convertedAt", "convertedAccountId", "convertedContactId") = 3)
    OR ("status" <> 'CONVERTED' AND num_nonnulls("convertedAt", "convertedAccountId", "convertedContactId") = 0)
  );

CREATE INDEX "Lead_companyId_convertedAccountId_convertedAt_idx" ON "Lead"("companyId", "convertedAccountId", "convertedAt");
CREATE INDEX "Lead_companyId_convertedContactId_convertedAt_idx" ON "Lead"("companyId", "convertedContactId", "convertedAt");

ALTER TABLE "Activity"
  ADD COLUMN "accountId" UUID, ADD COLUMN "contactId" UUID;
ALTER TABLE "Activity"
  ADD CONSTRAINT "Activity_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Activity_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  DROP CONSTRAINT "Activity_has_link",
  ADD CONSTRAINT "Activity_has_link" CHECK (num_nonnulls("leadId", "accountId", "contactId") >= 1);
CREATE INDEX "Activity_accountId_occurredAt_idx" ON "Activity"("accountId", "occurredAt");
CREATE INDEX "Activity_contactId_occurredAt_idx" ON "Activity"("contactId", "occurredAt");

ALTER TABLE "Attachment"
  ADD COLUMN "accountId" UUID, ADD COLUMN "contactId" UUID;
ALTER TABLE "Attachment"
  ADD CONSTRAINT "Attachment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Attachment_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  DROP CONSTRAINT "Attachment_has_link",
  ADD CONSTRAINT "Attachment_has_link" CHECK (num_nonnulls("leadId", "accountId", "contactId") >= 1);
CREATE INDEX "Attachment_accountId_createdAt_idx" ON "Attachment"("accountId", "createdAt");
CREATE INDEX "Attachment_contactId_createdAt_idx" ON "Attachment"("contactId", "createdAt");
