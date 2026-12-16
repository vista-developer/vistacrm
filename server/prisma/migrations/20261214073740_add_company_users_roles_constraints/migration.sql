-- Raw SQL that Prisma cannot express: partial unique index and CHECK constraints.

-- At most one default role per company.
CREATE UNIQUE INDEX "CompanyRole_one_default_per_company"
  ON "CompanyRole" ("companyId") WHERE "isDefault" = true;

ALTER TABLE "CompanyRole" ADD CONSTRAINT "CompanyRole_code_format_check"
  CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$');

-- Built-in flag and system marker cannot disagree.
ALTER TABLE "CompanyRole" ADD CONSTRAINT "CompanyRole_system_flag_check"
  CHECK ("isSystem" = ("systemRole" IS NOT NULL));

ALTER TABLE "User" ADD CONSTRAINT "User_email_normalized_check"
  CHECK ("email" = lower(btrim("email")));

ALTER TABLE "User" ADD CONSTRAINT "User_not_own_manager_check"
  CHECK ("reportingManagerId" IS NULL OR "reportingManagerId" <> "id");

ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_token_hash_format_check"
  CHECK ("tokenHash" ~ '^[0-9a-f]{64}$');
