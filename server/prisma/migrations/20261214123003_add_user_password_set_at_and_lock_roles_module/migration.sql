-- AlterTable
ALTER TABLE "User" ADD COLUMN     "passwordSetAt" TIMESTAMPTZ(3);

-- Backfill: existing users already have a password, so they are not pending invites.
UPDATE "User" SET "passwordSetAt" = "createdAt" WHERE "passwordSetAt" IS NULL;

-- Data: ROLES module is Super Admin only (code-level bypass); lock every configurable role's row to no access.
UPDATE "RolePermission" SET "scope" = 'OWN', "canView" = false, "canCreate" = false, "canEdit" = false, "canDelete" = false, "canImport" = false, "canExport" = false, "canAssign" = false, "canSend" = false, "canConfigure" = false WHERE "module" = 'ROLES';
