-- Admins may reset other people's passwords (feature 28e, developer decision 2026-12-25).
-- USERS Configure means "send a password reset link or set a password". Only the built-in
-- Admin row still holding the seeded default (Company scope, View Add Edit Assign) changes.
UPDATE "RolePermission" AS rp
SET "canConfigure" = true,
    "updatedAt" = now()
FROM "CompanyRole" AS r
WHERE r."id" = rp."roleId"
  AND r."systemRole" = 'ADMIN'
  AND rp."module" = 'USERS'
  AND rp."scope" = 'COMPANY'
  AND rp."canView" AND rp."canCreate" AND rp."canEdit" AND rp."canAssign"
  AND NOT rp."canDelete" AND NOT rp."canImport" AND NOT rp."canExport"
  AND NOT rp."canSend" AND NOT rp."canConfigure";
