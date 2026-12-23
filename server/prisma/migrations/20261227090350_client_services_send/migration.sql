-- Asking clients for documents is a send (plan 25, Q11). The built-in Admin, Manager, Sales and Service
-- staff roles may send document requests on client services. Only rows still holding the seeded default
-- are changed, so a company that customised a row keeps its choice.
UPDATE "RolePermission" AS rp
SET "canSend" = true,
    "updatedAt" = now()
FROM "CompanyRole" AS r
WHERE r."id" = rp."roleId"
  AND rp."module" = 'CLIENT_SERVICES'
  AND rp."canSend" = false
  AND rp."canImport" = false
  AND rp."canConfigure" = (r."systemRole" = 'ADMIN')
  AND (
    (r."systemRole" = 'ADMIN' AND rp."scope" = 'COMPANY' AND rp."canView" AND rp."canCreate" AND rp."canEdit"
       AND rp."canDelete" AND rp."canExport" AND rp."canAssign")
    OR (r."systemRole" = 'MANAGER' AND rp."scope" = 'TEAM' AND rp."canView" AND rp."canEdit" AND rp."canAssign"
       AND NOT rp."canCreate" AND NOT rp."canDelete" AND NOT rp."canExport")
    OR (r."systemRole" IN ('SALES', 'SERVICE_STAFF') AND rp."scope" = 'OWN' AND rp."canView" AND rp."canEdit"
       AND NOT rp."canCreate" AND NOT rp."canDelete" AND NOT rp."canExport" AND NOT rp."canAssign")
  );
