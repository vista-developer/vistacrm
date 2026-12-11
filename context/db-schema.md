# Database Schema

The executable schema is `server/prisma/schema.prisma`. This document records module boundaries and scoping rules.

## Company boundary

CRM Platform supports one company per deployment in v1. A `Company` row anchors every company-owned model, and authenticated services derive `companyId` from the server-verified user, never from request input.

Company-scoped models: `User`, `CompanyRole`, `RolePermission`, `RefreshSession`, `Team`, `Lead`, `LeadSource`, `Account`, `Contact`, `Pipeline`, `PipelineStage`, `Deal`, `DealStageHistory`, `Activity`, `Task`, `Attachment`, `Tag`, `EntityTag`, `Notification`, `ImportJob`, `AuditLog`, `Setting`.

## Authentication and roles

- `User` is the login identity with one required `companyRoleId`, optional `teamId`, optional `reportingManagerId` (self FK, used for Team scope and reminder escalation), `isActive`, and bcrypt `passwordHash`. Email is globally unique in v1.
- `CompanyRole` stores a stable code, display name, built-in flag and default-role flag.
- `RolePermission` stores one normalized row per role/module with scope (`OWN`, `TEAM`, `COMPANY`) and capabilities view/create/edit/delete/import/export/assign/configure. Unique `(roleId, module)`.
- `PermissionModule`: `LEADS`, `CONTACTS`, `ACCOUNTS` (all accounts; also gates the `/clients` view), `DEALS`, `QUOTATIONS`, `PROFORMAS`, `BILLING` (engagements, cycles, payments, tax invoices), `CLIENT_SERVICES`, `CATALOG`, `REMINDERS`, `ACTIVITIES`, `TASKS`, `REPORTS`, `USERS`, `ROLES`, `SETTINGS`, `IMPORTS`. Capabilities: view/create/edit/delete/import/export/assign/send/configure.
- `RefreshSession` stores only a SHA-256 token hash, expiry and revocation time.
- `Team` has a name (company-unique) and a `managerId` user. Team scope resolves to the manager's own id plus members of teams they manage.

## Core records

- Every owned record carries `ownerId` (FK → User), `createdById`, `createdAt`, `updatedAt`, nullable `archivedAt`.
- `Lead`: name, email, phone, companyName, jobTitle, `sourceId`, `status` (`NEW`, `ATC`, `CONTACTED`, `QUALIFIED`, `UNQUALIFIED`, `CONVERTED`; `ATC` = Attempted to contact, shown in full in the UI; `CONVERTED` is set only by the conversion flow), `normalizedEmail`, `normalizedPhone`, `normalizedDomain`, `convertedAt`, `convertedAccountId`, `convertedContactId`, `convertedDealId`.
- `Account`: any outside company the firm deals with (not a user login). Becomes a client when onboarded. `status` (`PROSPECT`, `ACTIVE`, `PAUSED`, `CHURNED`), trade license / TRN (tax registration number) as optional text, name, website, `normalizedDomain`, industry, size, address fields, optional parent account. Unique `(companyId, normalizedDomain)` where the domain is not null.
- `Contact`: flags `isPrimary`, `isBillingContact`, first/last name, email, phone, job title, optional `accountId`, `normalizedEmail`, `normalizedPhone`. Unique `(companyId, normalizedEmail)` where not null.
- `Pipeline`: name, default flag, active flag. `PipelineStage`: pipelineId, name, `position`, `probability` 0–100, `type` (`OPEN`, `WON`, `LOST`). Unique `(pipelineId, position)`; each pipeline has at least one WON and one LOST stage.
- `Lead` adds `nextFollowUpAt`, `lastContactedAt`.
- `Deal`: title, `accountId` (required), `primaryContactId?`, `pipelineId`, `stageId`, `amount Decimal(14,2)`, `currency` (default from Setting), `expectedCloseDate` DATE, `closedAt?`, `lostReason?`.
- `DealStageHistory`: dealId, fromStageId?, toStageId, changedById, changedAt. Append-only.

## Activity, tasks, attachments

- `Activity`: `type` (`CALL`, `MEETING`, `EMAIL`, `NOTE`), subject, body, `occurredAt`, `authorId`, nullable `leadId`/`contactId`/`accountId`/`dealId`. DB CHECK requires at least one link.
- `Task`: title, description, `assigneeId`, `dueAt`, `status` (`OPEN`, `DONE`, `CANCELLED`), `completedAt?`, nullable record links. Indexed `(assigneeId, status, dueAt)`.
- `Attachment`: private storage key, original filename, MIME type, byte size, uploader, nullable record links. Same single-link CHECK as Activity.
- `Tag` is company-unique by name; `EntityTag` links a tag to exactly one record via typed nullable FKs.

## Supporting models

- `Notification`: per-user in-app notices with `(userId, dedupeKey)` uniqueness, type, title, body, link target, `readAt`.
- `ImportJob`: entity, status (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`), total/inserted/skipped/failed counts, capped `errors Json`, storage key, creator.
- `AuditLog`: actorId, action, entity, entityId, `before Json?`, `after Json?`, createdAt. Append-only.
- `Setting`: `(companyId, key)` unique, JSON value. Keys: `COMPANY_BRANDING`, `CURRENCY`, `DEFAULT_LEAD_OWNER`, `TASK_REMINDER_WINDOW`.

## Indexing rules

- Every owned table indexes `(companyId, ownerId)` and `(companyId, archivedAt)`.
- Search-heavy columns (names, normalized email/phone/domain) are indexed; consider `pg_trgm` only after measuring.
- Foreign keys used for timelines (`leadId`, `contactId`, `accountId`, `dealId` on Activity/Task/Attachment) are individually indexed.

## Migration policy

- All changes go through `prisma migrate dev` with a descriptive name (`add_deal_stage_history`, not `update`).
- Prisma Client is generated and never hand-edited.
- Seed data lives in `server/prisma/seed.ts`, is idempotent, and requires `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`; credentials are never embedded in source. It seeds the company, four built-in roles with permissions, a default pipeline (Proposal → Negotiation → Awaiting Payment → Won / Lost; Proposal is the first stage of every converted deal), lead sources, and representative development records.

## Catalog

- `Service`: `code` (company-unique), name, description, `defaultFrequency` (`ONE_TIME`, `MONTHLY`, `QUARTERLY`, `YEARLY`), `isActive`. Adding a service is data only.
- `ServicePackage`: name (e.g. Starter, Essential, Premium), tagline, `isActive`. `PackageService` links package ↔ service with `included Boolean` so packages can render "included / not included" lists.
- `ServicePackagePrice`: packageId, `interval` (`MONTHLY`, `QUARTERLY`, `YEARLY`), `amount Decimal(14,2)`, unique `(packageId, interval)`.
- `Service` may also carry a standalone list price per interval for à-la-carte quotes.

## Sales documents

- `NumberSequence`: `(companyId, type)` unique, prefix, next value, padding; used by quotations and proformas. Increment inside the same transaction as the document insert.
- `Quotation`: dealId, `number`, `version`, status (`DRAFT`, `SENT`, `ACCEPTED`, `REJECTED`, `EXPIRED`), `validUntil` DATE, `billingInterval`, subtotal/discount/vatAmount/total `Decimal(14,2)`, terms, `sentAt`, `acceptedAt`, `pdfStorageKey`. Unique `(dealId, version)`; partial unique index allows one `ACCEPTED` per deal.
- `QuotationItem`: quotationId, nullable `serviceId`/`packageId`, description, quantity, unitPrice, discount, `vatRate`, line total, position.
- `ProformaInvoice` / `ProformaItem`: same shape, optional `quotationId`, `dealId`, optional `billingCycleId`, own number sequence, `sentAt`, `pdfStorageKey`, status (`DRAFT`, `SENT`, `CANCELLED`, `CONVERTED`).

## Billing

- `Engagement`: accountId, optional `dealId`, `mode` (`ONE_TIME`, `RECURRING`), `interval` (required when RECURRING), `startDate`, optional `endDate`, `amount`, `currency`, status (`PENDING`, `ACTIVE`, `PAUSED`, `ENDED`), `activatedAt?`, `ownerId`, `autoGenerateCycles`. Created as `PENDING` by onboarding; becomes `ACTIVE` when its first payment is recorded.
- `BillingCycle`: engagementId, `periodStart`, `periodEnd`, `dueDate` DATE, `amount`, `paidAmount` (derived/maintained in transaction), status (`UNPAID`, `PARTIAL`, `PAID`, `WAIVED`). Unique `(engagementId, periodStart)`.
- `Payment`: billingCycleId, `amount`, `paidAt` DATE, `method` (`BANK_TRANSFER`, `CARD`, `CASH`, `CHEQUE`, `OTHER`), `reference`, recorded by, optional proof attachment.
- `TaxInvoice`: billingCycleId (required), `invoiceNumber` (as issued in Tally, unique per company), `issueDate`, `subtotal`, `vatAmount`, `total`, `source` (`MANUAL_TALLY` now; extensible), `storageKey`, original filename, MIME, size, `sentAt?`, uploaded by. Multiple per cycle allowed (credit notes/corrections).

## Client services

- `ClientService`: engagementId (or accountId), serviceId, `frequency`, `startDate`, optional `endDate`, `assigneeId`, status (`ACTIVE`, `PAUSED`, `ENDED`), optional per-client due-day override.
- `ServiceCycle`: clientServiceId, `periodStart`, `periodEnd`, `dueDate`, status (`PENDING`, `IN_PROGRESS`, `SUBMITTED`, `COMPLETED`, `OVERDUE`), `completedAt`, `referenceNumber` (e.g. filing acknowledgement), notes. Unique `(clientServiceId, periodStart)`.

## Reminders

- `ReminderRule`: subject, optional `serviceId`/`packageId` filter, `offsetDays`, `sendTime`, `channels` (enum array), `recipientRoles` (enum array), `templateKey?`, `isActive`.
- `ReminderEvent`: ruleId, subject, subject entity type + id (typed nullable FKs: `leadId`, `taskId`, `quotationId`, `billingCycleId`, `serviceCycleId` with CHECK exactly one), recipient (userId or contactId + email snapshot), `fireAt`, status (`PENDING`, `SENT`, `SKIPPED`, `FAILED`), attempts, `lastError`, unique `dedupeKey`.
- Default rules are seeded (e.g. payment 7 days before / on due / 3 and 7 days overdue; VAT filing 14 and 3 days before; lead follow-up on due time) and editable in `/settings/reminders`.

## Settings keys (added)

`COMPANY_PROFILE` (legal name, TRN, address, bank details), `VAT` (default rate), `MAIL` (SMTP sender), `DOCUMENT_NUMBERING`, `REMINDER_DEFAULTS`.
