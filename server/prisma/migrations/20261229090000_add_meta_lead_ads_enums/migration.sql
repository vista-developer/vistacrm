-- CreateEnum
CREATE TYPE "MetaConnectionStatus" AS ENUM ('CONNECTED', 'NEEDS_RECONNECT', 'DISCONNECTED');

-- CreateEnum
CREATE TYPE "MetaProblem" AS ENUM ('TOKEN_INVALID', 'PERMISSIONS_MISSING', 'APP_REMOVED', 'LEADS_ACCESS_DENIED', 'DATA_ACCESS_EXPIRED');

-- CreateEnum
CREATE TYPE "MetaFieldTarget" AS ENUM ('NAME', 'FIRST_NAME', 'LAST_NAME', 'EMAIL', 'PHONE', 'COMPANY_NAME', 'JOB_TITLE', 'REQUIREMENT', 'IGNORE');

-- CreateEnum
CREATE TYPE "MetaEventStatus" AS ENUM ('PENDING', 'DONE', 'IGNORED', 'FAILED');

-- CreateEnum
CREATE TYPE "MetaEventVia" AS ENUM ('WEBHOOK', 'BACKFILL', 'RETRY');

-- CreateEnum
CREATE TYPE "MetaIgnoreReason" AS ENUM ('FORM_OFF', 'PAGE_OFF', 'DISCONNECTED', 'DELETED_AT_META');

-- CreateEnum
CREATE TYPE "MetaBackfillStatus" AS ENUM ('RUNNING', 'DONE', 'FAILED', 'CANCELLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditEntity" ADD VALUE 'META_CONNECTION';
ALTER TYPE "AuditEntity" ADD VALUE 'META_PAGE';
ALTER TYPE "AuditEntity" ADD VALUE 'META_FORM';
ALTER TYPE "AuditEntity" ADD VALUE 'META_LEAD_EVENT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationKind" ADD VALUE 'NEW_LEAD';
ALTER TYPE "NotificationKind" ADD VALUE 'INTEGRATION_ATTENTION';

-- AlterEnum
ALTER TYPE "PermissionModule" ADD VALUE 'INTEGRATIONS';
