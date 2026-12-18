# Database Schema

The executable schema is `server/prisma/schema.prisma`. This document records module boundaries and scoping rules.

## Company boundary

CRM Platform supports one company per deployment in v1. A `Company` row anchors every company-owned model, and authenticated services derive `companyId` from the server-verified user, never from request input.

Company-scoped models: `User`, `CompanyRole`, `RolePermission`, `RefreshSession`, `PasswordResetToken`, `Team`, `Lead`, `LeadSource`, `Account`, `Contact`, `Pipeline`, `PipelineStage`, `Deal`, `DealStageHistory`, `Activity`, `FollowUp`, `Attachment`, `Tag`, `EntityTag`, `ReminderRule`, `ReminderEvent`, `Notification`, `ImportJob`, `AuditLog`, `Setting`.

## Authentication and roles

- `User` is the login identity with one required `companyRoleId`, optional `teamId`, optional `reportingManagerId` (self FK, used for Team scope and reminder escalation), `isActive`, bcrypt `passwordHash` and `passwordSetAt` (null while the invite is pending). Email is globally unique in v1, stored trimmed and lowercase. A user is in at most one team.
- `CompanyRole` stores a stable code, display name, built-in flag and default-role flag.
- `RolePermission` stores one normalized row per role/module with scope (`OWN`, `TEAM`, `COMPANY`) and capabilities view/create/edit/delete/import/export/assign/send/configure. Unique `(roleId, module)`.
- `PermissionModule`: `LEADS`, `CONTACTS`, `ACCOUNTS` (all accounts; also gates the `/clients` view), `DEALS`, `QUOTATIONS`, `PROFORMAS`, `BILLING` (engagements, cycles, payments, tax invoices), `CLIENT_SERVICES`, `CATALOG`, `REMINDERS`, `ACTIVITIES`, `TASKS`, `REPORTS`, `USERS`, `ROLES`, `SETTINGS`, `IMPORTS`. Capabilities: view/create/edit/delete/import/export/assign/send/configure.
- `RefreshSession` stores only a SHA-256 token hash, expiry and revocation time.
- `PasswordResetToken` stores only a SHA-256 token hash, expiry, `usedAt` and `revokedAt`; at most one is usable per user at a time. It also carries the 72-hour set-password invite links.
- `ROLES` is not configurable: its `RolePermission` rows stay all-false for every role; Roles & Permissions are Super Admin only (developer decision, 2026-12-14).
- `Team` has a name (company-unique) and a required `managerId` user (one manager per team; the manager need not be a member). Team scope resolves to the manager's own id plus members of teams they manage.

## Core records

- Every owned record carries `ownerId` (FK → User), `createdAt`, `updatedAt`, and nullable `archivedAt`. An automatic lead has no `createdById` and requires an `intakeKey`.
- `Lead`: name, email, phone, company name, job title, requirement, source, status (`NEW`, `ATC`, `CONTACTED`, `QUALIFIED`, `UNQUALIFIED`, `JUNK`, `CONVERTED`), `unqualifiedReason` and `unqualifiedNote` (shared by `UNQUALIFIED` and `JUNK`, each with its own list of reasons; null for other statuses), and optional form answers. Normalized email, phone, domain and company name support duplicate warnings. `intakeKey` is unique per company. Only the conversion flow sets `CONVERTED`, together with `convertedAt`, `convertedAccountId`, `convertedContactId`, `convertedDealId` (unique; null only on conversions made before 2026-12-17, since converting now always creates a deal), and `conversionCreatedAccount` / `conversionCreatedContact` (true only when that conversion created the record). Undoing it clears them all.
- `Account`: any outside company the firm deals with (not a user login). Becomes a client when onboarded. `status` (`PROSPECT`, `ACTIVE`, `PAUSED`, `CHURNED`), trade license / TRN (tax registration number) as optional text, name, website, `normalizedDomain`, industry, size, address fields, optional parent account. Unique `(companyId, normalizedDomain)` where the domain is not null.
- `Contact`: flags `isPrimary`, `isBillingContact`, first/last name, email, phone, job title, optional `accountId`, `normalizedEmail`, `normalizedPhone`. Unique `(companyId, normalizedEmail)` where not null. At most one primary contact per Account (partial unique index `Contact_one_primary_per_account`); any number of billing contacts. Both flags need an `accountId` and are cleared on archive.
- `Pipeline`: name, default flag; one per company for now (developer decision, 2026-12-16). `PipelineStage`: pipelineId, name, `normalizedName`, `position`, `probability` 0–100 (Won 100, Lost 0), `type` (`OPEN`, `WON`, `LOST`), `systemKey?` (`AWAITING_PAYMENT`), `archivedAt?`. Unique `(pipelineId, position)`; exactly one WON, one LOST and one `AWAITING_PAYMENT` stage, which stay last and can only be renamed. Find them by `type` or `systemKey`, never by name. Display order: type, `systemKey` (nulls first), position. Removing a stage archives it.
- `Deal`: title, `accountId` (required), `primaryContactId?`, `pipelineId`, `stageId`, `amount Decimal(14,2)?` (price of one billing period), `billingInterval` (shared enum `BillingInterval`: `ONE_TIME`, `MONTHLY`, `QUARTERLY`, `YEARLY`), `currency` (default from the `CURRENCY` Setting), `expectedCloseDate` DATE, `closedAt?`, `lostReason?` (enum `DealLostReason`), `lostNote?`.
- `DealStageHistory`: dealId, fromStageId?, toStageId, changedById, changedAt. Append-only, enforced by a trigger. The only exception is `DealsService.deleteForUndo`, which names one deal in the transaction-local setting `vista.deleting_deal_id`.

## Activity, follow-ups, attachments

- `Activity`: `type` (`CALL`, `MEETING`, `EMAIL`, `WHATSAPP`, `NOTE`), subject, body, `occurredAt`, `authorId`, and `editedAt`. Links: `leadId`, `accountId`, `contactId`, `dealId`. Checks: `Activity_one_home` (a lead entry may also carry the company and contact its conversion added, never a deal; any other entry has exactly one link), `Activity_has_body`, `Activity_subject_type` (subject only on meetings and emails).
- `FollowUp`: type (`CALL`, `WHATSAPP`, `EMAIL`, `MEETING`, `OTHER`), optional title, `assigneeId`, `dueAt` + `allDay` (all day is stored as 23:59 company time), `status` (`WAITING`, `OPEN`, `DONE`, `CANCELLED`), `outcome?`, `closedAt?`, `closedById?`, exactly one record link (CHECK). Plan steps carry `planId`, `planStep` and the `daysOff` they started with; a partial unique index allows one `OPEN` step per plan. It has an assignee instead of an owner, and is cancelled instead of archived. `Lead.nextFollowUpAt` is a copy of the earliest open one.
- `Attachment`: private storage key, sanitized display name, detected MIME type, byte size, uploader. Links: `leadId`, `accountId`, `contactId`, `dealId`. Check `Attachment_one_home`: a lead's file may also carry the company and contact its conversion added, never a deal; any other file has exactly one link.
- `FileCleanup`: `storageKey` (primary key), `runAfter`, `attempts`. Content to remove from storage, written before an upload and with a delete. It has no `companyId` because the key carries the company and the API never returns these rows.
- `LeadSource`: name (company-unique, ignoring case), `position` (picker order), `isActive`, nullable `systemKey` (`META_LEAD_ADS`; such a source can be renamed or deactivated, never deleted). At least one source stays active. Seeded with 12 starting sources only when the list is empty.
- `Tag` is company-unique by name, with an optional `color` palette key (`blue`, `violet`, `teal`, `amber`, `rose`, `green`); `EntityTag` links a tag to exactly one record via typed nullable FKs.

## Supporting models

- `Notification`: per-user in-app notices with `companyId`, `kind` (enum `NotificationKind`: `FOLLOW_UP_DUE` now), title (max 200), body (max 1000), `link?` (an app path starting with a single `/`), `dedupeKey`, `readAt`. Unique `(userId, dedupeKey)`; partial index on unread rows. Only `NotificationsService` reads and writes it, always for the signed-in person.
- `ImportJob`: entity, status (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`), total/inserted/skipped/failed counts, capped `errors Json`, storage key, creator.
- `AuditLog`: company, nullable actor, action, entity, entity ID, optional before and after JSON, and timestamp. The entity ID has no foreign key so history survives deletion of a role, team, tag or lead source (`AuditEntity` includes `LEAD`, `LEAD_SOURCE` and `TAG`). A tag merge or delete is recorded once, not in each record's History. Actions are `<entity>.<verb>`, checked by `AuditLog_action_format_check` (`^[a-z]+\.[a-z_]+$`): no underscore before the dot, so reminder rules write `reminderrule.created`, `reminderrule.updated` and `reminderrule.deleted` (`AuditEntity` `REMINDER_RULE`). App writes use the same transaction as the change. Edit payloads include only approved fields whose stored values changed. Passwords, hashes, tokens and reset links are excluded. Database triggers reject updates, deletes and truncation.
- `Setting`: `(companyId, key)` unique, JSON value. Keys: `COMPANY_BRANDING`, `CURRENCY`, `DEFAULT_LEAD_OWNER`, `FOLLOW_UP_PLAN` (on/off, start statuses, days off, steps; no row means the default). There is no reminder setting key: reminder timing lives in `ReminderRule` rows, and reminders take their days off from `FOLLOW_UP_PLAN` (feature 17).

## Indexing rules

- Every owned table indexes `(companyId, ownerId)` and `(companyId, archivedAt)`.
- Search-heavy columns (names, normalized email/phone/domain) are indexed; consider `pg_trgm` only after measuring.
- Foreign keys used for timelines (`leadId`, `contactId`, `accountId`, `dealId` on Activity/FollowUp/Attachment) are individually indexed.

## Migration policy

- All changes go through a migration with a descriptive name (`add_deal_stage_history`, not `update`). Since feature 08 these are hand-written SQL applied with `prisma migrate deploy` (checks, triggers and partial indexes need it); never `migrate reset` or `db push`.
- Prisma Client is generated and never hand-edited.
- Seed data lives in `server/prisma/seed.ts`, is idempotent, and requires `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME`, `SEED_COMPANY_NAME` and `SEED_COMPANY_TIMEZONE`; credentials are never embedded in source. It seeds the company, five built-in roles (Super Admin has no permission rows: it is identified by `systemRole = SUPER_ADMIN` and bypasses checks in code), a default pipeline (Proposal → Negotiation → Awaiting Payment → Won / Lost; Proposal is the first stage of every converted deal), lead sources, and representative development records.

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

- `ReminderRule` (built in feature 17): subject (`ReminderSubject`: `FOLLOW_UP_DUE` now), `timing` (`DAY_AT_TIME`: `offsetDays` -30 to 30 and `sendTime` "HH:mm" in company time; `BEFORE_TIME`: `minutesBefore` 5 to 1440), `channels` (`IN_APP`, `EMAIL`), `recipientRoles` (`ASSIGNEE`, `REPORTING_MANAGER` now), `grouped` (day rules only: one message per person per moment), `isActive`, `version` (raised by every change) and `plannedVersion` (the version the planner has fully applied), `createdById?` (null: a default rule). CHECKs `ReminderRule_timing`, `ReminderRule_lists`, `ReminderRule_version`. The service/package filter and `templateKey` come with feature 25.
- `ReminderEvent` (built in feature 17): `ruleId?` (SetNull when the rule is deleted), `ruleVersion`, subject, typed subject links with CHECK exactly one (`followUpId` now, `Cascade`; `quotationId`, `billingCycleId`, `serviceCycleId` come with features 19, 23, 25), `recipientId` (a user; client contacts come later), one `channel` per event, `fireAt`, status (`PENDING`, `SENT`, `SKIPPED`, `FAILED`), `attempts`, `nextAttemptAt` (lease and back-off), `groupKey?`, unique `dedupeKey`, `skipReason?` (`ReminderSkipReason`), `lastError?` (never an address or name), `sentAt?`. Partial index `ReminderEvent_due` on `nextAttemptAt` where `PENDING`. `FollowUp` is indexed on `updatedAt` for the planner's change feed.
- Default rules are inserted once per company (by the migration and by `runSeed` for a new company; deleted defaults stay deleted) and editable in `/settings/reminders`. Follow-ups now: on the due day at 08:30 (app and email, grouped), 15 minutes before a timed one (app), the next day at 08:30 (app and email, grouped), and 2 days after to the reporting manager (app, grouped, off). Payment and service defaults (e.g. payment 7 days before / on due / 3 and 7 days overdue; VAT filing 14 and 3 days before) come with features 23 and 25.

## Settings keys (added)

`COMPANY_PROFILE` (legal name, TRN, address, bank details), `VAT` (default rate), `MAIL` (SMTP sender), `DOCUMENT_NUMBERING`. No `REMINDER_DEFAULTS` key: reminder defaults are `ReminderRule` rows (feature 17).
