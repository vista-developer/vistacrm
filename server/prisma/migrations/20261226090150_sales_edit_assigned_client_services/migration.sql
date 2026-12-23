-- Salespeople also do the accounting and tax work (developer decision, 2026-12-23).
-- The built-in Sales role may now work on the client services assigned to it.
-- Only rows still holding the old default (Own scope, view only) are changed,
-- so a company that customised this row keeps its choice.
UPDATE "RolePermission" AS rp
SET "canEdit" = true,
    "updatedAt" = now()
FROM "CompanyRole" AS r
WHERE r."id" = rp."roleId"
  AND r."systemRole" = 'SALES'
  AND rp."module" = 'CLIENT_SERVICES'
  AND rp."scope" = 'OWN'
  AND rp."canView" = true
  AND rp."canEdit" = false
  AND rp."canCreate" = false
  AND rp."canDelete" = false
  AND rp."canImport" = false
  AND rp."canExport" = false
  AND rp."canAssign" = false
  AND rp."canSend" = false
  AND rp."canConfigure" = false;
