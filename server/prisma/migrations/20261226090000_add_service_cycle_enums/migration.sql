-- Client services and service cycles (plan 24): enums first, because a new enum value cannot be used
-- in the transaction that adds it.

-- CreateEnum
CREATE TYPE "ServiceCycleStatus" AS ENUM ('NOT_STARTED', 'WAITING_DOCUMENTS', 'IN_PROGRESS', 'IN_REVIEW', 'DONE', 'SKIPPED');

ALTER TYPE "ClientServiceStatus" ADD VALUE 'WAITING' BEFORE 'ACTIVE';
ALTER TYPE "AuditEntity" ADD VALUE 'CLIENT_SERVICE';
ALTER TYPE "AuditEntity" ADD VALUE 'SERVICE_CYCLE';
