-- Give every role that has permission rows an INTEGRATIONS row (whole company).
-- Only the built-in Admin role gets View and Configure. Existing rows are left alone.
INSERT INTO "RolePermission" ("id", "companyId", "roleId", "module", "scope", "canView", "canConfigure", "updatedAt")
SELECT gen_random_uuid(), r."companyId", r."id", 'INTEGRATIONS', 'COMPANY', (r."systemRole" = 'ADMIN'), (r."systemRole" = 'ADMIN'), CURRENT_TIMESTAMP
FROM "CompanyRole" r
WHERE EXISTS (SELECT 1 FROM "RolePermission" p WHERE p."roleId" = r."id")
  AND NOT EXISTS (SELECT 1 FROM "RolePermission" p WHERE p."roleId" = r."id" AND p."module" = 'INTEGRATIONS');

-- The integrations can only be viewed and configured, for the whole company.
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_integrations_company_only" CHECK (
  "module" <> 'INTEGRATIONS' OR (
    "scope" = 'COMPANY' AND NOT "canCreate" AND NOT "canEdit" AND NOT "canDelete" AND NOT "canImport"
    AND NOT "canExport" AND NOT "canAssign" AND NOT "canSend"
  )
);
