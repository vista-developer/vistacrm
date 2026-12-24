-- Give every role that has permission rows an AUDIT_LOG row (view only, whole company).
-- Only the built-in Admin role gets View. Existing rows are left alone.
INSERT INTO "RolePermission" ("id", "companyId", "roleId", "module", "scope", "canView", "updatedAt")
SELECT gen_random_uuid(), r."companyId", r."id", 'AUDIT_LOG', 'COMPANY', (r."systemRole" = 'ADMIN'), CURRENT_TIMESTAMP
FROM "CompanyRole" r
WHERE EXISTS (SELECT 1 FROM "RolePermission" p WHERE p."roleId" = r."id")
  AND NOT EXISTS (SELECT 1 FROM "RolePermission" p WHERE p."roleId" = r."id" AND p."module" = 'AUDIT_LOG');

-- The audit log can only be viewed, by the whole company.
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_audit_log_view_only" CHECK (
  "module" <> 'AUDIT_LOG' OR (
    "scope" = 'COMPANY' AND NOT "canCreate" AND NOT "canEdit" AND NOT "canDelete" AND NOT "canImport"
    AND NOT "canExport" AND NOT "canAssign" AND NOT "canSend" AND NOT "canConfigure"
  )
);
