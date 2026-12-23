# 23 Payment Reminders

Written 2026-12-22 against the tree at `f720ed8` (features 17 to 22 built and `[x]`). Where the docs lag, the code and plans 17, 19, 20, 21 and 22 are right. Section 9 was answered on 2026-12-22: everything as recommended, except question 2, where the developer asked for a client schedule that can be **specific days** or **every day**. This version of the plan includes that answer.

Words used (same as plans 21 and 22): **period** (UI) = `BillingCycle` (code); **client emails** = emails to the outside company's contacts; **staff reminders** = in-app and email messages to users; **client schedule** = the one rule per company that decides when the client is reminded.

## 1. Goal

A client who has not paid hears from the firm in one calm sequence, and the firm's people hear about it too. Seven days before a later period is due, the app makes that period's proforma and emails it to the client's billing contacts (PDF, bank details, **View and pay** link), exactly like the first proforma. If the period is still not paid, the client is reminded on the days the admin chose: by default on the due day and 3 and 7 days late, or, if the admin prefers, **every working day** from a chosen day until it is paid, never more than 30 days late. Each reminder carries the amount still to pay, the bank details and the same link. Staff get the same news: the deal owner on the due day, the owner and the admins 3 days late, the owner's reporting manager 7 days late; their reminders can also be set to specific days or every day. Every reminder stops by itself once the period is paid; a part payment changes the amount in the next one. Under **Settings > Reminders** an admin sees **Reminders to the client** (one schedule: "On specific days" or "Every day"), **Payments due** and **Payments overdue**. Under **Settings > Proformas** an admin can switch the automatic later-period proformas off and choose how many days before, and at what time. The period sheet on `/billing` lists what the client was sent and what is planned.

## 2. Scope

**In**

- Reminder subjects `PAYMENT_DUE` and `PAYMENT_OVERDUE`, with their resolver in `billing/`.
- Two new rule timings for payment subjects: `DAYS_AT_TIME` (a list of days) and `DAILY` (every working day from a start day up to the subject's last day).
- One client schedule per company (subject `PAYMENT_DUE`, recipient `CLIENT_BILLING_CONTACTS`, days 0 to 30).
- Recipient roles `ADMINS` and `CLIENT_BILLING_CONTACTS`; `OWNER` and `REPORTING_MANAGER` reused.
- Reminder engine changes to reach contacts: `ReminderEvent.contactId`, a client email channel, at-most-once sending, at most one client email per contact per day, a shared message group for the two payment subjects, days off for client emails, offset ranges per subject.
- Automatic later-period proformas: table `AutoPeriodProforma`, a job in `proformas/`, setting `PERIOD_PROFORMAS`, its section on Settings > Proformas.
- Default rules for every company; the client reminder email template.
- The period sheet's "Emails to the client" list and the automatic proforma notice.

**Out**

- Service reminders and document requests (25). Dashboard and the receivables ageing report (26).
- An editable client email text or a `/settings/templates` screen. WhatsApp and SMS.
- Anything sent more than 30 days after the due date (daily mode included). Reminders for paused or ended clients.
- Client reminders before the due day (the proforma email is that message).
- The new timings for follow-up and quotation subjects (they keep `DAY_AT_TIME` and `BEFORE_TIME`).
- Waiving a period, statements of account, late fees, interest.
- Automatic proformas for periods that are already overdue (staff press **Create proforma**, plan 22 5.6).
- Per-person reminder preferences, quiet hours beyond the send time and days off.

## 3. Prisma changes

Hand-written SQL applied with `prisma migrate deploy` (as features 08 to 22). Plan 20's deferred B2 (`20261223090000_drop_quotation_allow_payment`) is still unapplied; these names sort after it on purpose. Nothing in this plan depends on the local or the Neon database; the same migrations run on both.

### 3.1 Migration `20261225090000_add_payment_reminder_enums`

New enum values cannot be used in the transaction that adds them, so they get their own migration (as plans 19 to 22):

```sql
ALTER TYPE "ReminderSubject"       ADD VALUE 'PAYMENT_DUE';
ALTER TYPE "ReminderSubject"       ADD VALUE 'PAYMENT_OVERDUE';
ALTER TYPE "NotificationKind"      ADD VALUE 'PAYMENT_DUE';
ALTER TYPE "NotificationKind"      ADD VALUE 'PAYMENT_OVERDUE';
ALTER TYPE "ReminderTiming"        ADD VALUE 'DAYS_AT_TIME';            -- on a list of days, at sendTime
ALTER TYPE "ReminderTiming"        ADD VALUE 'DAILY';                   -- every working day from offsetDays to the subject's last day
ALTER TYPE "ReminderRecipientRole" ADD VALUE 'ADMINS';                  -- everyone whose role sees all billing
ALTER TYPE "ReminderRecipientRole" ADD VALUE 'CLIENT_BILLING_CONTACTS'; -- billing contacts, else the primary contact
ALTER TYPE "ReminderSkipReason"    ADD VALUE 'NO_DOCUMENT';             -- client: no proforma with a link sent on an earlier day
ALTER TYPE "ReminderSkipReason"    ADD VALUE 'PAYMENT_PROCESSING';      -- a card payment on the period is being confirmed
ALTER TYPE "ReminderSkipReason"    ADD VALUE 'ALREADY_TODAY';           -- client: this contact already got an email about this period today
ALTER TYPE "AutoProformaReason"    ADD VALUE 'AMOUNT_DIFFERS';          -- the made proforma does not match the period (VAT rate changed)
```

### 3.2 Migration `20261225090100_add_payment_reminders`

```prisma
model ReminderRule {
  // ... unchanged fields ...
  // DAYS_AT_TIME only: the days, relative to the due date (negative = before), 1 to 10 distinct values,
  // stored sorted. offsetDays stays null for this timing.
  // DAILY uses offsetDays as the first day; the last day is the subject's maxOffsetDays (no column).
  offsetDaysList Int[] @default([])
}

model ReminderEvent {
  // ... unchanged fields ...
  // Null for an event to a client contact (CHECK: exactly one of recipientId, contactId).
  recipientId    String?   @db.Uuid
  // A client contact (CLIENT_BILLING_CONTACTS). Email only (CHECK).
  contactId      String?   @db.Uuid
  // Third typed subject link (PAYMENT_DUE, PAYMENT_OVERDUE).
  billingCycleId String?   @db.Uuid
  // Client emails only: committed just before the mail server is spoken to. Set with the
  // event still PENDING means the outcome is unknown, and it is never sent again.
  sendStartedAt  DateTime? @db.Timestamptz(3)

  recipient    User?         @relation("ReminderRecipient", fields: [recipientId], references: [id], onDelete: Restrict)
  // Cascade: a contact is only ever deleted by undoing a conversion, which is refused long before billing.
  contact      Contact?      @relation(fields: [contactId], references: [id], onDelete: Cascade)
  // Cascade: a period is only deleted when a setup still waiting for its first payment is cancelled.
  billingCycle BillingCycle? @relation(fields: [billingCycleId], references: [id], onDelete: Cascade)

  @@index([billingCycleId, status])
  @@index([contactId, billingCycleId])
}

// One automatic later-period proforma per period (proformas module only). Same steps and
// lease as AutoProforma (plan 20, 5.8), keyed by the period instead of the quotation.
model AutoPeriodProforma {
  billingCycleId String              @id @db.Uuid
  companyId      String              @db.Uuid
  dealId         String              @db.Uuid
  status         AutoProformaStatus  @default(PENDING)
  reason         AutoProformaReason?
  proformaId     String?             @unique @db.Uuid
  attempts       Int                 @default(0)
  runAfter       DateTime            @db.Timestamptz(3)
  leaseId        String?             @db.Uuid
  leasedUntil    DateTime?           @db.Timestamptz(3)
  emailStartedAt DateTime?           @db.Timestamptz(3)
  emailedAt      DateTime?           @db.Timestamptz(3)
  createdAt      DateTime            @default(now()) @db.Timestamptz(3)
  updatedAt      DateTime            @updatedAt @db.Timestamptz(3)

  billingCycle BillingCycle     @relation(fields: [billingCycleId], references: [id], onDelete: Cascade)
  company      Company          @relation(fields: [companyId], references: [id], onDelete: Restrict)
  deal         Deal             @relation(fields: [dealId], references: [id], onDelete: Restrict)
  proforma     ProformaInvoice? @relation(fields: [proformaId], references: [id], onDelete: SetNull)

  @@index([dealId])
  @@index([companyId])
  @@index([status, runAfter])
}
```

Back relations: `Contact.reminderEvents`, `BillingCycle.reminderEvents`, `BillingCycle.autoProforma AutoPeriodProforma?`, `ProformaInvoice.autoPeriodProforma AutoPeriodProforma?`, `Deal.autoPeriodProformas`, `Company.autoPeriodProformas`.

**Raw SQL in the migration**

| Name | Rule |
| --- | --- |
| `ReminderRule_timing` (drop and re-add) | `DAY_AT_TIME` and `BEFORE_TIME` exactly as today, plus `cardinality("offsetDaysList") = 0` for both. `DAYS_AT_TIME`: `cardinality("offsetDaysList") BETWEEN 1 AND 10`, `-30 <= ALL("offsetDaysList") AND 30 >= ALL("offsetDaysList")`, `"offsetDays" IS NULL`, `"sendTime"` set and well formed, `"minutesBefore" IS NULL`. `DAILY`: `"offsetDays" BETWEEN -30 AND 30`, `cardinality("offsetDaysList") = 0`, `"sendTime"` set and well formed, `"minutesBefore" IS NULL`. Every branch uses `IS NOT NULL` explicitly (a NULL CHECK passes, plan 17's second migration) |
| `ReminderRule_payment_timing` | payment subjects only use `DAYS_AT_TIME` or `DAILY`; other subjects never use them |
| `ReminderRule_payment_offsets` | `PAYMENT_DUE` staff rules: days `<= 0`. `PAYMENT_DUE` client rule: days `0..30`. `PAYMENT_OVERDUE`: days `1..30`. For `DAILY` the check is on `offsetDays`; for `DAYS_AT_TIME` on every element (`<= ALL`, `>= ALL`) |
| `ReminderRule_client_only` | a rule with `CLIENT_BILLING_CONTACTS` has exactly that one role, `channels = '{EMAIL}'`, subject `PAYMENT_DUE`, and `grouped = true` |
| `ReminderRule_one_client_schedule` | partial unique index on `("companyId")` `WHERE 'CLIENT_BILLING_CONTACTS' = ANY("recipientRoles")`: one client schedule per company |
| `ReminderEvent_one_subject` (drop and re-add) | `num_nonnulls("followUpId", "quotationId", "billingCycleId") = 1` |
| `ReminderEvent_one_recipient` | `num_nonnulls("recipientId", "contactId") = 1` |
| `ReminderEvent_contact_email` | `"contactId" IS NULL OR "channel" = 'EMAIL'` |
| `ReminderEvent_send_started` | `"sendStartedAt" IS NULL OR "contactId" IS NOT NULL` |
| `AutoPeriodProforma_*` | the same CHECKs as `AutoProforma` (outcome, lease, email, attempts), copied by name with the new prefix |

**Default rules**, inserted by the migration for every existing company and by `seedReminderRules` for a new one, `createdById` null, `version` 1, `plannedVersion` 0 (the planner applies them on its first run). Never re-inserted, so a deleted default stays deleted.

| # | Subject | Timing | Days | Time | To | How | On |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `PAYMENT_DUE` | `DAYS_AT_TIME` | 0, 3, 7 | 09:00 | Client (the client schedule) | Email | yes |
| 2 | `PAYMENT_DUE` | `DAYS_AT_TIME` | 0 | 08:30 | Owner | In app | yes |
| 3 | `PAYMENT_OVERDUE` | `DAYS_AT_TIME` | 3 | 08:30 | Owner, Admins | In app, Email | yes |
| 4 | `PAYMENT_OVERDUE` | `DAYS_AT_TIME` | 7 | 08:30 | Reporting manager | In app, Email | yes |

All four are "one message per person" (`grouped`). The "7 days before" message to the client is the automatic proforma email, not a rule, so the client never gets a proforma and a "due soon" reminder for the same period.

**Setting** (no migration; `Setting` JSON, extensibility rule 7): key `PERIOD_PROFORMAS` = `{ auto: boolean, daysBefore: number, sendTime: "HH:mm" }`, defaults `{ auto: true, daysBefore: 7, sendTime: "09:00" }`, parsed like `parseProformaSettings` (a value that does not parse means the defaults, logged once).

No role changes (`REMINDERS`, `BILLING`, `PROFORMAS` rows stay as seeded). No dev seed: the manual test uses a real monthly client.

After applying: `prisma migrate diff` from the migrations to the schema must show only B2's known difference.

## 4. API contract

Envelope `{ success, data }`; bodies validated with `class-validator`; "out of scope" is 404, never 403. List endpoints keep `{ items, total, page, limit }`. No new public route.

### 4.1 Routes

| Method and path | Guard | Body | `data` |
| --- | --- | --- | --- |
| `GET /reminder-rules?subject=` (existing) | `@RequirePermission(REMINDERS, 'view')` | `ListReminderRulesDto` (subject enum grows) | `Paginated<ReminderRuleItem>` |
| `POST /reminder-rules` (existing) | `@RequirePermission(REMINDERS, 'configure')` | `CreateReminderRuleDto` (new fields and values) | `ReminderRuleItem` |
| `PATCH /reminder-rules/:id` (existing) | `@RequirePermission(REMINDERS, 'configure')` | `UpdateReminderRuleDto` | `ReminderRuleItem` |
| `DELETE /reminder-rules/:id` (existing) | `@RequirePermission(REMINDERS, 'configure')` | `VersionDto` | `{ id }` |
| `GET /reminder-rules/subjects` (new) | `@RequirePermission(REMINDERS, 'view')` | none | `ReminderSubjectFacts[]` |
| `GET /settings/period-proformas` (new) | `@RequirePermission(PROFORMAS, 'configure')` | none | `PeriodProformaSettings` |
| `PUT /settings/period-proformas` (new) | `@RequirePermission(PROFORMAS, 'configure')` | `SavePeriodProformaSettingsDto` | `PeriodProformaSettings` |
| `GET /billing-cycles/:id` (existing) | `@RequirePermission(BILLING, 'view')` | none | `BillingCycleDetail` + `clientEmails`, `automaticProforma`, `reminderDueDate` |
| `GET /proformas/:id` (existing) | `@RequirePermission(PROFORMAS, 'view')` | none | `ProformaDetail.automatic` also filled for a period job |

The client schedule is an ordinary rule (`POST`/`PATCH`/`DELETE /reminder-rules`), so it keeps versions, audit and the planner's "only pending events change" rule. `GET /reminder-rules/subjects` tells the dialogs which timings, roles and day ranges each subject accepts, so the client does not hard-code them.

### 4.2 DTOs

```ts
// CreateReminderRuleDto / UpdateReminderRuleDto gain one field:
@ValidateIf((o) => o.timing === 'DAYS_AT_TIME')
@IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ArrayUnique()
@IsInt({ each: true }) @Min(-30, { each: true }) @Max(30, { each: true })
offsetDaysList?: number[];
// DAILY uses the existing offsetDays (IsInt, -30..30) as the first day. The service sorts the list.

// New checks in reminder-rule-checks.ts (fieldError 400s, on the merged rule):
//  - offsetDaysList sent with a timing other than DAYS_AT_TIME, or offsetDays with DAYS_AT_TIME -> "Not used for this kind of reminder"
//  - DAYS_AT_TIME or DAILY on a subject that does not offer it (subject facts)                  -> timing "This reminder can't use that timing"
//  - DAY_AT_TIME on a payment subject                                                           -> timing (use "On specific days")
//  - a day outside the subject's range (per role kind, see 5.5)                                 -> offsetDaysList / offsetDays
//      PAYMENT_DUE staff: "Choose the due day or earlier. Use Payments overdue for later days"
//      PAYMENT_OVERDUE:   "Choose 1 to 30 days after the due day"
//      client schedule:   "Choose the due day up to 30 days late"
//  - CLIENT_BILLING_CONTACTS with any other role                                                -> recipientRoles "The client gets its own reminder. Add a second one for your team"
//  - CLIENT_BILLING_CONTACTS with channels other than exactly [EMAIL]                           -> channels "Clients are reminded by email only"
//  - CLIENT_BILLING_CONTACTS on PAYMENT_OVERDUE                                                 -> recipientRoles "Set the client's reminders under Reminders to the client"
//  - grouped false on the client schedule                                                       -> grouped "Clients always get one email per day"
// The "same reminder already exists" check compares offsetDaysList as a set.

// server/src/proformas/dto/save-period-proforma-settings.dto.ts
class SavePeriodProformaSettingsDto {
  @IsBoolean() auto: boolean;
  @IsInt() @Min(0) @Max(30) daysBefore: number;                   // PERIOD_PROFORMA_DAYS_MAX = 30
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) sendTime: string;
  @IsOptional() @IsISO8601() updatedAt: string | null;             // stamp read; 409 if it moved (as other settings)
}
```

No body anywhere carries an amount, a status or a total.

### 4.3 Response types (mirrored in `client/src/types/index.ts`)

```ts
type ReminderSubject = 'FOLLOW_UP_DUE' | 'QUOTATION_EXPIRY' | 'QUOTATION_NO_RESPONSE' | 'PAYMENT_DUE' | 'PAYMENT_OVERDUE';
type ReminderTiming = 'DAY_AT_TIME' | 'BEFORE_TIME' | 'DAYS_AT_TIME' | 'DAILY';
type ReminderRecipientRole = 'ASSIGNEE' | 'REPORTING_MANAGER' | 'OWNER' | 'ADMINS' | 'CLIENT_BILLING_CONTACTS';
type NotificationKind = /* existing */ | 'PAYMENT_DUE' | 'PAYMENT_OVERDUE';

// ReminderRuleItem (plan 17) gains:
//   offsetDaysList: number[];        // [] unless DAYS_AT_TIME
//   isClientSchedule: boolean;       // recipientRoles is [CLIENT_BILLING_CONTACTS]

type ReminderSubjectFacts = {
  subject: ReminderSubject;
  timings: ReminderTiming[];                   // what the dialog may offer
  recipientRoles: ReminderRecipientRole[];     // staff roles, in display order
  hasOwnTime: boolean;
  staffDays: { min: number; max: number };     // PAYMENT_DUE -30..0, PAYMENT_OVERDUE 1..30; others -30..30 or their min
  clientDays: { min: number; max: number } | null;  // PAYMENT_DUE 0..30; null when the subject has no client schedule
};

type PeriodProformaSettings = { auto: boolean; daysBefore: number; sendTime: string; updatedAt: string | null };

type ClientEmailRow = {
  kind: 'PROFORMA' | 'DUE' | 'OVERDUE';
  // PLANNED: waiting; SENT; SKIPPED (with words); NOT_DELIVERED (failed or outcome unknown).
  state: 'PLANNED' | 'SENT' | 'SKIPPED' | 'NOT_DELIVERED';
  at: string;                                // fire time (planned/skipped) or sentAt, ISO
  contacts: number;                          // how many contacts; names never listed here
  note: string | null;                       // "Paid before the reminder", "No proforma was sent", "Email is not set up" ...
};

// BillingCycleDetail (plan 22) gains:
//   clientEmails: ClientEmailRow[];           // one row per day and kind, newest first, at most 20 (daily mode: the next planned one only, plus all sent)
//   automaticProforma: AutoProformaView | null;
//   reminderDueDate: string;                  // the date reminders count from (5.2)
```

`AutoProformaView` (plan 20) is reused unchanged; its `message` gains the words for `AMOUNT_DIFFERS`.

### 4.4 Errors

| Case | Status | Message |
| --- | --- | --- |
| Rule checks above | 400 on the field | as listed in 4.2 |
| A second client schedule (`ReminderRule_one_client_schedule`, also checked under the company advisory lock) | 409 | "The client already has a reminder schedule. Change that one instead" |
| More than 10 rules on a subject, same rule twice, version moved | 409 | existing plan 17 messages |
| Settings `updatedAt` moved | 409 | "These settings were just changed. Reload and try again" |
| `daysBefore` or `sendTime` invalid | 400 on the field | "Choose 0 to 30 days" / "Enter a time like 09:00" |
| Missing capability | 403 | generic (guard) |
| Period or proforma out of scope | 404 | existing messages |

## 5. Service rules

### 5.1 Pieces

| Piece | Module | Job |
| --- | --- | --- |
| `PaymentReminderResolver` (abstract) with `PaymentDueResolver` and `PaymentOverdueResolver` | `billing/payment-reminders.resolver.ts` | Facts, change feed, checks and words for both subjects (5.2 to 5.6). Registered in `onModuleInit`. Billing imports `RemindersModule` for the registry only |
| `payment-reminder-text.ts` (pure) | `billing/` | Staff lines and titles; client blocks (5.6) |
| `PeriodDocumentPort` | `sales-documents/period-document.registry.ts` | Port the proformas module registers: for given period ids, the live `SENT` proforma joined to each (`id`, `number`, `dueOn`, `sentAt`, active link URL or null, `payOnline`, `processing`, frozen bank details). Billing calls it; proformas never imports billing |
| `PeriodProformaFeed` | `sales-documents/period-proforma-feed.registry.ts` | Port billing registers: the periods that may need an automatic proforma now (5.8) and the facts the job needs about one period |
| `AutoPeriodProformaService` | `proformas/auto-period-proforma.service.ts` | The job (5.8). Shares the step code of `AutoProformaService` (make, issue, email, retries, lease, `mailOutcome`, bell): move the shared parts to `proformas/auto-proforma-steps.ts`; do not copy them |
| `PeriodProformaSettings` | `settings/period-proforma-settings.ts`, routes in `proformas.controller.ts` | Parse, defaults, save with audit `setting.updated` (existing action) |
| Engine changes | `reminders/` | 5.9 |
| `ClientEmailChannel` | `reminders/channels/client-email.channel.ts` | Sends a `ClientReminderMessage` to one contact through `MailService` with `mail/templates/payment-reminder.template.ts` |
| `ContactsService.reminderRecipientFor(companyId, contactId)` | `contacts/` | `{ id, accountId, name, email, isBillingContact, isPrimary, archived }` or null, no user scope (the system acts, as `emailsFor`) |
| `ReminderHistoryService.forBillingCycle(companyId, cycleId)` | `reminders/`, exported | Reads the cycle's client events for `clientEmails` (no addresses, no names) |
| `UsersService.billingAdminIds(companyId)` | `users/` | Active users whose role has `BILLING.view` with Company scope, Super Admin included, at most 50, ordered by id |

### 5.2 Which periods are reminded (both subjects)

`openIds` and `planFacts` take a period only when all hold:

- `BillingCycle.status` is `UNPAID` or `PARTIAL` (outstanding above zero).
- Its engagement is `PENDING` or `ACTIVE` (`PAUSED` and `ENDED` get none). `PENDING` covers the first period while the first payment is awaited.
- Its deal is not archived.

**The date reminders count from** (`reminderDueDate`): the later of the period's `dueDate` and the `dueOn` of its live `SENT` proforma, when there is one. For an automatic later-period proforma both are the same day (5.8). For a first-payment proforma sent after the setup date, the client is never called late before the date printed on their proforma. `/billing`'s Overdue flag stays on the period's `dueDate` (plan 22); the period sheet shows "Reminders count from {date}" when the two differ.

**Recipients** (`PlanFacts.recipients` becomes `Partial<Record<Role, readonly string[]>>`; the follow-up and quotation resolvers return one-element lists):

| Role | Who |
| --- | --- |
| `OWNER` | the deal owner |
| `REPORTING_MANAGER` | the deal owner's `reportingManagerId`, if any |
| `ADMINS` | `UsersService.billingAdminIds(companyId)` |
| `CLIENT_BILLING_CONTACTS` | the account's contacts with `isBillingContact`, not archived, with an email, at most 10; when none, the account's primary contact if it has an email. Contact ids, not user ids |

### 5.3 Change feed

`changedSince(since)` returns period ids, ordered by id, where any of these changed at or after `since`:

- `BillingCycle.updatedAt` (every payment, void and status change goes through `applyWithin`, which writes the cycle);
- the engagement's `updatedAt` (status, end date, billing contacts change);
- the deal's `updatedAt` (reassignment, archive);
- a proforma joined to the period (`ProformaInvoice.updatedAt`: sent, cancelled, joined, link changes);
- a contact of the account (`Contact.updatedAt`: billing flag, primary, email, archive).

A change of role permissions or of a reporting manager is picked up by the engine's full pass every 6 hours (plan 17, after-review); the send-time check never sends to someone who no longer qualifies.

### 5.4 Send-time check

`check(event, recipient | contact, now)`, first "no" wins. "Reminder events are deduplicated by `dedupeKey` and re-validated at send time; paid or completed subjects never send."

1. Period gone, `PAID` or `WAIVED`, or engagement not `PENDING`/`ACTIVE` → `SUBJECT_CLOSED`.
2. Deal archived → `RECORD_ARCHIVED`.
3. A card payment on the period's proforma is `PROCESSING` → `PAYMENT_PROCESSING` (asked through `PeriodDocumentPort`).
4. `event.fireAt` is not among the fire times worked out again from today's `reminderDueDate`, the rule and the days off (5.5) → `STALE`.
5. **Staff** recipient: no longer the owner / their manager / in `billingAdminIds` → `STALE`; no `BILLING.view`, or the deal owner not in their `BILLING` scope (`isInScope`) → `NO_ACCESS`.
   **Contact** recipient: `reminderRecipientFor` missing, other account, archived, no email, or no longer a billing contact (or no longer the primary fallback) → `STALE`.
6. **Contact** only: no live `SENT` proforma with an active link on the period, or it was sent on the fire day or later (the proforma email is that day's message) → `NO_DOCUMENT`.
7. **Contact** only, in the engine (5.9): another event for the same period and contact was `SENT`, or has `sendStartedAt`, on the same company day → `ALREADY_TODAY`. This covers an admin who moves the send time after today's email went out, and a retry that crosses into a later moment.
8. Today (company) is not the day of `fireAt` → `LATE` (a server that was down never sends yesterday's reminder, and daily mode never catches up missed days).
9. `EMAIL` and mail not configured → `MAIL_OFF` (existing engine step).

Part payments: a `PARTIAL` period passes; the message is worded at send time with the current outstanding amount.

### 5.5 Timing: specific days or every day

Both payment subjects are anchored on `reminderDueDate` at 00:00 company time, sent at `sendTime` in company time (`Company.timezone`), and use only the two new timings (`hasOwnTime = false`):

| Timing | UI words | Fire days |
| --- | --- | --- |
| `DAYS_AT_TIME` | "On specific days" | each day in `offsetDaysList` (due date + n) |
| `DAILY` | "Every day" | every day from due date + `offsetDays` to due date + the range's last day (client and `PAYMENT_OVERDUE`: 30; `PAYMENT_DUE` staff: 0), working days only |

**Day ranges** (`ReminderResolver.dayRange(roleKind)`, replacing the single `minOffsetDays` for these subjects; the follow-up and quotation resolvers keep `minOffsetDays`):

| Rule | First day allowed | Last day allowed |
| --- | --- | --- |
| Client schedule (`PAYMENT_DUE`, client role) | 0 (the due day; the proforma email covers "before") | 30 |
| `PAYMENT_DUE`, staff | −30 | 0 |
| `PAYMENT_OVERDUE`, staff | 1 | 30 |

**Days off** (the `FOLLOW_UP_PLAN` `daysOff`, plan 17):

- **Client schedule, specific days:** a day that falls on a day off moves to the next working day. Days that land on the same day after moving count once (a set). A day that would move past day 30 is dropped, never sent later.
- **Client schedule, every day:** days off are skipped, not moved, so there is never a second email on the day after a weekend.
- **Staff rules:** as plan 17 for single days (the due day sends even on a day off; later days wait for a working day, merged as above, never past day 30); every-day staff rules skip days off.
- The 30-day cap holds in every mode: nothing is planned or sent after due date + 30.

**One email a day.** There is only one client schedule per company, its fire days are a set, and all its events for one contact at one moment are one group (5.6). Step 7 of 5.4 catches the rest. Together with `sendStartedAt` (5.9) a contact gets at most one email per day about a period, and at most one per moment in total.

**Planning volume.** Daily mode plans at most 31 events per contact per period, only those not yet in the past (`REMINDER_PLAN_GRACE_MS`); the existing diff deletes untaken ones when the period is paid or the rule changes.

### 5.6 Messages

Rendered by the resolver at send time for that recipient. Logs carry ids, counts and reasons only.

**One message for both subjects.** The two payment resolvers declare `groupFamily = 'PAYMENT'`; the engine uses the family instead of the subject in `groupKeyOf`, so one person (or one client contact) gets one message per moment covering due and overdue periods together. The shared `render` handles both kinds. The message kind (before, due today, overdue) comes from the period's `reminderDueDate` and today, not from the subject, so a client schedule day 3 reads "overdue".

**Staff** (in-app and email to the login address, plan 17 channels):

- Line: "{Company} · {period words} · {currency amount} still to pay · due {date}" plus "({n} days late)" for overdue; for a manager or an admin the owner's name first ("Sara: …"). Period words come from `periodWords` (proformas) or "One-time".
- Title: "2 payments due today", "3 payments overdue", or "5 payments: 2 due today, 3 overdue".
- Link: one period → `/billing?cycle={id}` (opens `BillingCycleSheet`); several → `/billing?due=OVERDUE` or `/billing?due=NEXT_30_DAYS`.
- Up to 5 lines in the app and 20 by email, then "and N more" (existing constants).

**Client** (`ClientEmailChannel`, `mail/templates/payment-reminder.template.ts`, plain text and escaped HTML, the only URL is the proforma link; wording fixed in this feature, approved by the developer 2026-12-22):

| Case | Subject | Body (one block per period when grouped) |
| --- | --- | --- |
| Due day | "Payment due today: proforma {number}" | "Dear {name}, this is a reminder that proforma invoice {number} for {period} is due today. Amount to pay: {amount}." |
| Overdue | "Payment overdue: proforma {number}" | "Dear {name}, proforma invoice {number} for {period} was due on {date} and {amount} is still unpaid." |
| Part paid (any case) | as above | "Amount still to pay: {outstanding} of {total}." |
| Several periods | "Payment reminder from {company}" | "You have {n} payments due" + one block each |

(The "before the due day" wording of the first draft is dropped: the client schedule starts on the due day.)

Each block: a **View and pay** button (or **View proforma** when the link takes no card payment), then "Or pay by bank transfer: {account name}, {bank}, IBAN {iban}, SWIFT {swift}. Please use {number} as the reference." from the proforma's frozen bank details (omitted when it has none). Footer: "If you have already paid, thank you, and please ignore this message." and the company name. Reply-to: the deal owner when active and all blocks share one owner, otherwise the company profile email. Nobody in copy. No PDF attached (the link shows it).

### 5.7 How the client's emails fit together (one sequence, no duplicates)

1. Day −7 (setting) at 09:00: the proforma email (5.8).
2. From the due day: the client schedule, specific days (default 0, 3, 7) or every working day from the chosen start, only if not paid and the proforma went out on an earlier day (5.4 step 6), at most one a day, never after day 30.
3. Paid at any point (card, bank transfer marked, payment recorded): everything after is skipped (`SUBJECT_CLOSED`); a card payment being confirmed pauses them (`PAYMENT_PROCESSING`).
4. `auto` switched off, or the job needed a person: staff make and send the proforma; client reminders start on the next schedule day after the sending day.

### 5.8 Automatic later-period proformas

**Which periods** (`PeriodProformaFeed`, billing reads its own tables), checked each run of the job:

- `sequence >= 2` (the first period has its own first proforma flow, plan 20 5.8);
- `status = 'UNPAID'` and `paidAmount = 0`; engagement `ACTIVE`; deal not archived;
- no live proforma joined to the period;
- `dueDate >= company today` (never for a period that is already overdue: those are staff work);
- company now is at or after `(dueDate − daysBefore)` at `sendTime` (company time); `PERIOD_PROFORMAS.auto` is true;
- no `AutoPeriodProforma` row yet.

**The job** (`AutoPeriodProformaService`, proformas module): the same timer pattern as `AutoProformaService` (first run 25 s after start, then every 60 s, one run at a time, `unref`, not in tests, stopped on shutdown). Each run: insert rows for the periods the feed returns (`createMany skipDuplicates`, `runAfter = now`), at most `AUTO_PERIOD_PROFORMA_BATCH` (5) claimed per run with `FOR UPDATE SKIP LOCKED` and a lease, then the plan 20 steps:

| Step | What happens |
| --- | --- |
| 1. Make | Under the deal lock (lock order plan 22 5.9, the `AutoPeriodProforma` row in `AutoProforma`'s place). Refusals in order: deal archived or lost → `DEAL_CLOSED`; period has any payment → `ALREADY_PAID`; a live proforma joined (staff made one) → `DONE` with `STAFF`, quietly; total zero → `ZERO_TOTAL`. Else `makeWithin` with the system actor, `purpose LATER_PERIOD`, the period's start and end, the accepted quotation as source, and `dueOn` = the period's `dueDate` (new optional `MakeInput.dueOn`). If the proforma did not join the period (total or currency differs, for example after a VAT rate change) the transaction rolls back and the row ends `AMOUNT_DIFFERS` with a bell |
| 2. Issue | `issueAutomatically` (claim, PDF, link with payment on, `SENT`). No bank details and no online payment → `NO_WAY_TO_PAY`, draft stays |
| 3. Email | To the account's billing contacts with an email (at most 10), else the primary contact, else `NO_RECIPIENT`. Subject and message from Settings > Proformas, PDF attached, the **View and pay** button. `emailStartedAt` before the send, `emailedAt` after; paid or being confirmed before the email → `PAID_BEFORE_EMAIL`. At most once, exactly as plan 20 5.8 |

Retries, lease, `mailOutcome`, the bell (kind `PROFORMA_ATTENTION`, dedupe `auto-period-proforma:{billingCycleId}`, to the deal owner with `PROFORMAS.view` and the owner in scope) and the words for each reason are plan 20's, plus `AMOUNT_DIFFERS`: "The automatic proforma for this period did not match its amount, so it was not made. Create it from the period". Staff writes on the proforma take the job over as in plan 20 ("When staff step in").

### 5.9 Engine changes (`reminders/`)

- **New timings.** `fireTimes(rule, facts, daysOff, range)` replaces `fireTime` and returns a list (one element for `DAY_AT_TIME` and `BEFORE_TIME`, so follow-ups and quotations behave exactly as today). `desiredEvents` makes one event per fire time; keys already contain `fireAt`, so each day is its own event. The send-time `STALE` checks of the follow-up and quotation resolvers compare against the list (one element). `ruleSpec` gains `offsetDaysList`.
- **Rule checks.** `assertRuleFields` gets the subject's `timings`, `staffDays`, `clientDays` (4.2). `orderedRoles` gains `ADMINS` and `CLIENT_BILLING_CONTACTS`. The client schedule is created under the existing company advisory lock, then the partial unique index is the backstop (P2002 → the 409 of 4.4).
- **Contacts as recipients.** `ReminderRecipientRole` values starting `CLIENT_` are client roles (`CLIENT_RECIPIENT_ROLES` constant). `desiredEvents` writes `contactId` for them and `recipientId` for the rest; keys use `c:{contactId}` in place of the user id so they never collide.
- **Dispatcher.** `TakenEvent.recipientId` and `contactId` (one set). For a contact: `ports.loadContact` (`ContactsService.reminderRecipientFor`) instead of `recipientFor`; the user checks (`RECIPIENT_INACTIVE`, `NO_ACCESS`) are replaced by the contact checks of 5.4; then the **one-a-day check**: `ports.contactSentToday(event)` looks for another event with the same subject link and `contactId`, `status = 'SENT'` or `sendStartedAt` set, whose `fireAt` is on the same company day (company time zone loaded once per run) → `ALREADY_TODAY`; then `resolver.checkContact` and `resolver.renderForContact` (optional methods; a resolver without them never gets client roles, enforced by the subject facts); the `ClientEmailChannel`.
- **At most once for client emails.** Before `ClientEmailChannel.send`, one guarded write sets `sendStartedAt` (`WHERE id, status PENDING, attempts = taken, sendStartedAt IS NULL`); a taken contact event that already has `sendStartedAt` is settled `FAILED` with `lastError 'MAIL_UNKNOWN'` and not sent. After a throw, `mailOutcome` (moved from proformas to `mail/mail-outcome.ts`): `NOT_SENT` clears `sendStartedAt` and retries with the existing back-off (a retry after midnight is `LATE`); `REFUSED` → `FAILED`; `UNKNOWN` → `FAILED 'MAIL_UNKNOWN'`. Staff email stays at least once, as plan 17.
- **Group family.** Optional `ReminderResolver.groupFamily`; `groupKeyOf` uses it when set. `notificationKindFor` takes the first event's subject.
- **Plan facts lists**, and the `subjectLink` / `subjectWhere` / `subjectIdOf` / `notificationKindFor` switches gain the new subjects, and every `switch` over `ReminderTiming` gains the two timings (exhaustive, with a `never` check, code-standards).
- **Days off per rule kind** as 5.5 (`fireTimes` gets the rule's role kind).
- **Subject facts route** (4.1) reads the registry.

"Reminder and notification fan-out is idempotent through `(userId, dedupeKey)`" stays true for staff; for contacts the `dedupeKey` unique index, `sendStartedAt` and the one-a-day check give at most one email per contact per period per day.

### 5.10 Who may do what

| Action | Capability | Default roles |
| --- | --- | --- |
| See payment reminder rules and the client schedule | `REMINDERS.view` | Super Admin, Admin, Manager |
| Add, change, switch off, delete them (client schedule too) | `REMINDERS.configure` | Super Admin, Admin |
| Read and save the later-period proforma settings | `PROFORMAS.configure` | Super Admin, Admin |
| See "Emails to the client" on a period | `BILLING.view` in scope (existing route) | Super Admin, Admin (Company), Manager (Team), Sales (Own) |
| Receive staff reminders | the rule's role **and** `BILLING.view` with the deal owner in `BILLING` scope at send time | as the rules say |

"Never loosen a permission or scope check": no seeded role gains a capability. The job, the planner and the dispatcher have no current user; each acts on one row with its `companyId`, and each staff recipient is checked as that user (`UsersService.recipientFor`).

### 5.11 Transactions and locks

- Rule writes: unchanged (plan 17: company advisory lock for create, rule lock, delete untaken pending events, audit, one retry on deadlock).
- Planner: unchanged (one short transaction per subject under its advisory lock; it never locks billing rows).
- Dispatcher: take in one short transaction; the `sendStartedAt` write is its own guarded statement; the one-a-day check is a read just before it; sending is outside any transaction. Two dispatchers cannot both pass for one contact on one day: events of one contact and moment are taken together as one group under `SKIP LOCKED`, and a different moment the same day sees the first one's `sendStartedAt`.
- `AutoPeriodProformaService`: plan 22 5.9 order (deal → proforma rows → link → online payments → `AutoPeriodProforma` → account → engagement → billing cycle). No render, storage, email or Stripe call inside a transaction; one retry after a deadlock (`DEFAULT_TX_OPTIONS`).
- Settings save: one transaction with the audit row.

### 5.12 Invariants that apply

- "Reminder events are deduplicated by `dedupeKey` and re-validated at send time; paid or completed subjects never send. The dispatcher has no current user, so each recipient is loaded and checked as that user (`UsersService.recipientFor`, same access as a sign-in) before anything is sent or named."
- "Reminders to clients go only to contacts flagged as billing/primary contacts and use approved templates." (5.2, 5.6; the template file is the approved text.)
- "Reminder and notification fan-out is idempotent through `(userId, dedupeKey)`."
- "A proforma invoice is never a tax invoice: it has its own sequence and carries the proforma label." The automatic one uses the same maker, sequence and document.
- "Recurring cycle generation is idempotent and never rewrites paid, invoiced or past cycles." This feature never writes `BillingCycle`.
- "Money uses `Decimal`, never floats." / "Totals … are computed server-side with `Decimal`; the client never submits totals." Amounts in messages come from the stored period with `Prisma.Decimal` and the currency formatter.
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request."
- "Every service method that touches owned records takes the current user and applies company + permission scope." (the period detail route; the system paths act per row with its `companyId`).
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." Ports `PeriodDocumentPort` and `PeriodProformaFeed`; the resolver lives in billing; only proformas writes proformas and `AutoPeriodProforma`; only reminders reads and writes `ReminderEvent`.
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." / "Controllers contain no Prisma calls and no business logic."
- Code standards: "Every scheduled/BullMQ processor is idempotent and safe to run twice."; exhaustive switches with a `never` check for new enum values.

### 5.13 Domain events

None emitted or consumed. Planning uses the change feed of 5.3 (the feature 17, 21 and 22 decisions recorded in `CLAUDE.md`); the automatic proforma job polls its feed.

### 5.14 Audit

| Action | Entity | Payload |
| --- | --- | --- |
| `reminderrule.created` / `updated` / `deleted` (existing) | `REMINDER_RULE` | as plan 17, plus `offsetDaysList`; new roles and timings appear as values |
| `setting.updated` (existing) | `SETTING` | `key: 'PERIOD_PROFORMAS'`, changed fields before and after |
| `proforma.created`, `proforma.sent` (existing) | `PROFORMA` | as plan 20, actor null, `automatic: true` |

`AUDIT_FIELD_ALLOW_LIST` gains `offsetDaysList` for the rule actions. Sending, skipping and notifications write no audit row (plan 17); the event rows are the record. No contact name, email address, amount or message text in a log or audit payload.

### 5.15 Constants (`common/constants.ts`)

`PERIOD_PROFORMA_DAYS_MAX = 30`, `PERIOD_PROFORMA_DEFAULTS = { auto: true, daysBefore: 7, sendTime: '09:00' }`, `AUTO_PERIOD_PROFORMA_FIRST_RUN_MS = 25_000`, `AUTO_PERIOD_PROFORMA_INTERVAL_MS = 60_000`, `AUTO_PERIOD_PROFORMA_BATCH = 5`, `PAYMENT_REMINDER_LAST_DAY = 30`, `REMINDER_DAYS_LIST_MAX = 10`, `REMINDER_CLIENT_CONTACTS_MAX = 10`, `REMINDER_ADMINS_MAX = 50`, `CLIENT_EMAIL_HISTORY_MAX = 20`. No new dependency and no new environment variable.

## 6. Frontend contract

Paths are under `client/src/`. Dense rows, few borders, solid blue primary buttons, `components/ui/*` untouched, no raw colours. Words are for a non-technical admin.

### 6.1 RTK Query

| Slice | Endpoint | Tags |
| --- | --- | --- |
| `remindersApi` | `listReminderRuleSubjects()` (new) | provides `{ ReminderRule, 'SUBJECTS' }` |
| `remindersApi` | existing rule endpoints (body gains `offsetDaysList`) | unchanged (`ReminderRule` `LIST` and id) |
| `proformasApi` | `getPeriodProformaSettings()` (new) | provides `{ Setting, 'PERIOD_PROFORMAS' }` |
| `proformasApi` | `savePeriodProformaSettings(body)` (new) | invalidates `{ Setting, 'PERIOD_PROFORMAS' }` |
| `billingApi` | `getBillingCycle(id)` (existing) | unchanged tags; the sheet polls with `usePollWhileVisible` (every 10 s, 2 minutes) while `automaticProforma.status` is `PENDING` |

`notificationsApi` is unchanged; the new kinds arrive through the bell.

### 6.2 Routes and pages

- `/settings/reminders`: three more `SettingRow`s after the quotation rows:
  - **Reminders to the client** (hint "Emails to the company's billing contacts while a payment is unpaid. They start on the due day; the proforma itself goes {n} days before, set under Settings > Proformas. Never more than 30 days late."). Shows the one client schedule as a line, its on/off `Switch` and **Change**; with none, **Set up client reminders**.
  - **Payments due** (hint "Reminders for your team, counted from the due date.").
  - **Payments overdue** (hint "Reminders for your team after the due date. Stops as soon as the period is paid.").
- `/settings/proformas`: a second section **Later periods** below the existing form, saved on its own.
- `/billing?cycle={id}`: opens `BillingCycleSheet` for that period on load (the staff reminder link). If `BillingManagement` does not read `cycle` yet, add it to its URL state.

### 6.3 Components

New (registered in `ui-registry.md` when built):

| Component | File | Notes |
| --- | --- | --- |
| `ReminderDaysField` | `components/settings/reminders/ReminderDaysField.tsx` | The shared "when" control for payment rules. `ChoiceButtons`: **On specific days** / **Every day**. Specific days: a row of toggle chips (`Toggle`-style `Button variant="outline"` with `aria-pressed`, no new primitive) for the days the range allows: client "On the due day, 1, 2, 3, 5, 7, 10, 14, 21, 30 days late"; Payments due "7, 3, 2, 1 days before, On the due day"; Payments overdue "1, 2, 3, 5, 7, 10, 14, 21, 30 days late"; at least 1, at most 10 (muted counter "3 days chosen"); a stored other day shows as an extra chip. Every day: **Starting** `OptionSelect` with the same day list and the muted line "Every working day until it is paid, at most 30 days late" (Payments due: "Every working day up to the due day"). Errors under the field (`role="alert"`) |
| `ClientReminderDialog` | `components/settings/reminders/ClientReminderDialog.tsx` | `Dialog` "Reminders to the client": `ReminderDaysField` (client range), **Send at** (`Input type="time"`, default 09:00), the read-only line "By email, to the billing contacts (or the main contact when none is marked). One email a day at most. Only for periods whose proforma was already sent. Not on days off." Footer Cancel / solid **Save**, disabled until changed and while saving; 409 shown above the footer with **Reload**. Creates the rule (`recipientRoles: ['CLIENT_BILLING_CONTACTS']`, `channels: ['EMAIL']`, `grouped: true`) when none exists, else patches it |
| `PeriodProformaSettingsForm` | `components/settings/proformas/PeriodProformaSettingsForm.tsx` | `SettingRow`s: "Make and email proformas for later periods" (`Switch`, hint "The client gets the proforma, bank details and a View and pay link before each period is due"), "Days before the due date" (`OptionSelect` 0, 1, 2, 3, 5, 7, 10, 14, 21, 30; a stored other value shows as an extra option), "Send at" (`Input type="time"`). Save (solid) disabled until changed; 409 shows "These settings were just changed" with Reload |
| `ClientEmailList` | `components/billing/ClientEmailList.tsx` | In `BillingCycleSheet`, section "Emails to the client": rows "Proforma PI-2027-0012 · sent 25 Jan, 9:00 AM · 2 contacts", "Reminder · planned 1 Feb, 9:00 AM", "Overdue reminder · not sent: paid before the reminder". In daily mode only the next planned one is listed, with "then every working day until paid". Muted, `text-sm`, `divide-y divide-border/60`. Empty: "Nothing sent to the client for this period yet." Shows `AutoProformaNotice` above the rows when `automaticProforma` needs a person |

Changed:

- `ReminderRuleDialog`: subject facts from `listReminderRuleSubjects` (fallback to `lib/reminders.ts`). For payment subjects, **When** is `ReminderDaysField` (staff range) instead of the single day select; "minutes before" is never shown. **Send to** offers the staff roles only: "The person the deal is assigned to", "Their manager", "Admins (everyone who sees all billing)". The client is never offered here (it has its own row).
- `lib/reminders.ts`: subjects, labels, hints, the two timings, role labels; `describeRule` words: "On the due day, and 3 and 7 days late, at 9:00 AM", "Every working day from 3 days late until paid, at 9:00 AM", "3 days late, at 8:30 AM"; `describeAudience` "By email · to the client · one email a day at most".
- `ReminderRuleRow`: shows these lines; also used for the client schedule line (menu: **Change**, **Delete**).
- `RemindersManagement`: the three new rows; the client row filters the list for `isClientSchedule`.
- `BillingCycleSheet`: `ClientEmailList`; "Reminders count from {date}" when `reminderDueDate` differs from the due date.
- `ProformaDetailView`: `AutoProformaNotice` also for a later-period job ("Sent to the client automatically on {date}").
- `lib/permission-modules.ts`: `REMINDERS` hint becomes "Reminder settings, including payment emails to clients. Configure changes them".

shadcn primitives: none to install (`switch`, `checkbox`, `dialog`, `select`, `input`, `button`, `sheet`, `alert`, `skeleton` are installed; the day chips are buttons with `aria-pressed`).

### 6.4 States and access

- Settings > Reminders: existing loading, error and empty states; empty for a payment subject: "No reminders. Nobody on your team is reminded about payments due." Client row with no schedule: "The client is not reminded. Set up client reminders" (button only with configure). Without configure: read-only lines, no Change, the switch disabled, and the existing muted line.
- Later periods form: `Skeleton h-11` rows while loading; destructive `Alert` "Settings could not be loaded" with Retry; field errors under each field (`role="alert"`).
- `ClientEmailList`: skeleton lines with the sheet; nothing extra on error (the sheet's error state covers it).
- `PermissionGate`: Later periods section (`PROFORMAS.configure`, already the page's gate); rule actions and the client dialog (`REMINDERS.configure`). Presentation only; the server decides.

## 7. Tests

Lean testing (developer decision): backend-api and frontend-ui write pure unit specs with their code; no `test-writer` run; DB and e2e tests go to the combined test pass.

**Unit specs (with the code)**

- `reminders/reminder-plan.spec.ts` additions:
  - `fireTimes` for `DAYS_AT_TIME`: [0, 3, 7] gives three days at the send time; a client day on a day off moves to the next working day; two days that move onto the same day give one; a day that would move past day 30 is dropped.
  - `fireTimes` for `DAILY`: client from 0 gives every working day up to day 30 and nothing after; from 5 starts on day 5; days off are skipped, not moved (never two on one day); staff `PAYMENT_DUE` every day ends on the due day.
  - `DAY_AT_TIME` and `BEFORE_TIME` give exactly what `fireTime` gave before (one element), so follow-ups and quotations do not change.
  - Client events carry `contactId` and `c:` keys; the group family merges due and overdue into one key; planning twice inserts nothing; a paid period's untaken events are deleted.
- `reminders/reminder-rules.spec.ts` additions: every check of 4.2 (list with the wrong timing, days out of each range, more than 10 days, duplicate days, client with staff roles, client by app, client on `PAYMENT_OVERDUE`, client not grouped, `DAY_AT_TIME` on a payment subject); a second client schedule → 409; "same reminder" compares day lists as sets.
- `reminders/reminder-dispatcher.spec.ts` additions: contact event sent through the client channel; `sendStartedAt` already set → `FAILED MAIL_UNKNOWN`, nothing sent; `NOT_SENT` clears and retries; another event for the same period and contact sent earlier the same company day → `ALREADY_TODAY`; a mixed due and overdue group is one message.
- `billing/payment-reminders.resolver.spec.ts` (fakes): open set (UNPAID, PARTIAL; not PAID, WAIVED, PAUSED, ENDED, archived deal); `reminderDueDate` is the later of the two dates; recipients per role, admins list, billing contacts with the primary fallback and the cap of 10; check order of 5.4: paid → `SUBJECT_CLOSED`, processing card → `PAYMENT_PROCESSING`, a day no longer in the schedule → `STALE`, owner reassigned → `STALE`, Sales out of scope → `NO_ACCESS`, contact unflagged → `STALE`, proforma sent on the fire day → `NO_DOCUMENT`, no proforma → `NO_DOCUMENT`, yesterday's event → `LATE`; a partly paid period passes with the outstanding amount.
- `billing/payment-reminder-text.spec.ts`: staff titles for due, overdue and mixed; manager and admin lines name the owner; client blocks for due, overdue (from a client schedule day), part paid, several periods; bank block omitted without bank details; "View proforma" when no card payment.
- `mail/templates/payment-reminder.template.spec.ts`: HTML escaped; the proforma link is the only URL.
- `proformas/auto-period-proforma.spec.ts` (fakes): the feed window (days before, send time, overdue period excluded, auto off); make refusals in order; staff-made proforma ends `DONE STAFF` quietly; `AMOUNT_DIFFERS` rolls back and bells; email recipients (billing contacts, primary fallback, none); never two emails (shared step specs stay green).
- `settings/period-proforma-settings.spec.ts`: parse and defaults; invalid stored value means defaults.
- Client: `lib/reminders` describe functions for both timings (a small `.test.ts` if the client has a runner; otherwise covered by the manual test).
- Guard metadata spec: the three new routes carry exactly the guards of 4.1.

**Rolled-back dev DB run (orchestrator, as features 19 to 22)**

- Guards per built-in role: `GET/PUT /settings/period-proformas` 200 for Super Admin and Admin, 403 for Manager, Sales and Service staff; `GET /reminder-rules/subjects` 200 for Super Admin, Admin, Manager, 403 for Sales and Service staff; creating or changing the client schedule 403 for Manager. `GET /billing-cycles/:id` with `clientEmails`: Sales on another owner's period → 404.
- Invariants: the migration's CHECKs (`ReminderRule_timing` for each timing, `_payment_timing`, `_payment_offsets`, `_client_only`, the one-client-schedule index, `ReminderEvent_one_recipient`, `_contact_email`, `_send_started`); default rules present once per company; switching the client schedule to every day from day 0 plans at most 31 events per contact for an unpaid period and none past day 30; planning twice inserts nothing; a paid period's pending events are skipped (`SUBJECT_CLOSED`) at send time; the job run twice makes one proforma per period; row counts unchanged after rollback.

**Deferred to the combined test pass**: every route per built-in role and scope with real users; two servers running the dispatcher and the job; a crash between send and the `SENT` write for client and staff emails; real SMTP to a client address; a daylight-saving change; volume (a few hundred open periods in daily mode).

**Manual test** (build-plan 23 gives none; this one covers "client + owner + reporting manager + admin recipients" and the developer's schedule choice). Tip for speed: set the send time two minutes ahead, and set your own email address as the billing contact.

1. Settings > Reminders shows **Reminders to the client** ("On the due day, and 3 and 7 days late, at 9:00 AM · by email"), **Payments due** (1 reminder) and **Payments overdue** (2 reminders). As Manager the page is read-only; as Sales there is no Reminders tab.
2. Settings > Proformas shows **Later periods**: on, 7 days before, 9:00 AM.
3. On a monthly client whose next period is due in 5 days, set **Send at** under Later periods to two minutes from now: within about a minute after that time a proforma for that period appears, the billing contact gets the email with the PDF, the bank details and **View and pay**, and the period sheet lists "Proforma … sent".
4. On a period that is due today and has a proforma sent on an earlier day, change the client reminders' **Send at** to two minutes ahead: the billing contact gets one email with the amount and the link; the sheet shows it as sent. Change the time again to two minutes ahead: no second email today ("already emailed today").
5. Switch the client reminders to **Every day**, starting "On the due day": the sheet shows the next planned one and "then every working day until paid". On an overdue period with a proforma, the next working day's email is planned; none is planned on a day off or past 30 days late.
6. **Record payment** of part of a period, then let a reminder fire: the email says the remaining amount. Pay the rest: the next reminder is skipped ("paid before the reminder").
7. Pay a period by Stripe test card while a reminder is due: no reminder goes while the payment is being confirmed; after it is paid, none.
8. An overdue period: the owner and an admin get "1 payment overdue" in the bell and by email; with a reporting manager set on the owner, the manager gets the 7-day one (use a test time to see it now). Change **Payments overdue** for the owner to **Every day** from 1 day late: the owner gets one message per working day.
9. A period with no proforma sent: staff are reminded, the client is not; the sheet says "No proforma was sent".
10. Restart the server twice before a reminder's time: it arrives once.
11. Switch **Later periods** off: no new automatic proformas; client reminders still go for proformas staff send.
12. Without SMTP: in-app messages still arrive; client emails are listed as "not sent: email is not set up".
13. A phone at 390 px: the client reminders dialog with the day chips, the payment reminder dialog, the Later periods form, the period sheet.

## 8. Work split

1. `db-schema`: migrations 3.1 and 3.2 (enums, `ReminderRule.offsetDaysList` and the rule CHECKs and index, `ReminderEvent` columns and CHECKs, `AutoPeriodProforma`, default rules for existing companies), `schema.prisma`, `seedReminderRules` for new companies; apply with `migrate deploy`; CHECK checks in a rolled-back run; `migrate diff`.
2. Then in parallel (sections 3 to 6 are complete):
   - `backend-api`: in this order, engine changes (5.9: `fireTimes`, timings, rule checks, contacts, one-a-day check, `sendStartedAt`, group family) with their specs; `ContactsService.reminderRecipientFor`, `UsersService.billingAdminIds`; `mail/mail-outcome.ts` moved; the client template; the two ports; the payment resolvers and texts in `billing/`; `ReminderHistoryService` and the `BillingCycleDetail` additions; `auto-proforma-steps.ts` extracted from `AutoProformaService` (its specs stay green) and `AutoPeriodProformaService`; `MakeInput.dueOn`; the settings key, DTO and routes; the subjects route; guard metadata spec.
   - `frontend-ui`: types; `remindersApi`, `proformasApi` additions; `lib/reminders.ts`; `ReminderDaysField`, `ClientReminderDialog`; `ReminderRuleDialog`, `ReminderRuleRow`, `RemindersManagement` changes; `PeriodProformaSettingsForm`; `ClientEmailList`; `BillingCycleSheet` and `ProformaDetailView` changes; `/billing?cycle=`.
3. Orchestrator: typecheck, lint, build check, unit tests; the rolled-back DB run; the developer's manual test.
4. `invariant-reviewer` on the diff (focus: 5.4 checks, 5.5 days and the 30-day cap, client recipients, one email a day, at-most-once, module boundaries, logs).
5. `docs-keeper`: `build-plan.md`, `progress-tracker.md`, `ui-registry.md`; the orchestrator adds the `CLAUDE.md` rows below.

No `test-writer` run (lean testing).

## 9. Open questions

**Answered 2026-12-22** by the developer: all as recommended (the email wording in 5.6 and the conflict rows below included), except question 2, answered "I need customization like daily, or specific days". The plan above is written with these answers.

### Answers

1. **Later-month proformas**: the app makes and emails them by itself 7 days before each period is due, at 9:00, with the PDF, bank details and the **View and pay** link. Can be switched off or changed in Settings > Proformas. Never for a period that is already late.
2. **Client emails (changed by the developer)**: the admin chooses under Settings > Reminders > Reminders to the client: **On specific days** (default: the due day, 3 and 7 days late) or **Every day** (every working day from a chosen day until paid). Never more than 30 days late, at most one email a day, none on days off, none once paid. The proforma email stays the only message before the due day. Staff payment reminders can use the same two choices.
3. **Staff**: the deal owner in the app on the due day; the owner and admins in the app and by email 3 days late; the owner's manager in the app and by email 7 days late (switched on).
4. **Admins**: everyone whose role can see all billing in the company (Billing view, whole company).
5. **Client recipients**: every billing contact of that company, each in their own email; if none is marked, its main contact.
6. **No proforma sent**: no client reminder; staff only, and the period sheet says why.
7. **Due date**: the later of the period's due date and the proforma's due date.
8. **Part payments**: keep reminding with the amount still to pay; stop when fully paid; pause while a card payment is being confirmed.
9. **Days off**: client emails never go on a day off (specific days move to the next working day; every-day mode skips the day). Staff keep today's rule.
10. **Crash while sending to a client**: never resend; show "may not have arrived".
11. **Wording**: the fixed wording in 5.6, with bank details and the link, no PDF attached, no settings screen yet.
12. **After 30 days late**: nothing is sent, in either mode; the Billing page's Overdue filter is the list to work from.
13. **Paused clients**: no reminders.
14. **Stripe test keys and copied data**: nothing special in the code. Use your own email as the billing contact on test clients, or leave SMTP unset on the development laptop.

### Conflicts in the docs (rows for the `CLAUDE.md` table, agreed 2026-12-22)

| Docs say | Use |
| --- | --- |
| architecture: onboarding emits `engagement.created` / `billing-cycle.created` → reminders planner schedules `PAYMENT_*` | Plan 23: no events; a change feed on `BillingCycle`, `Engagement`, `Deal`, joined `ProformaInvoice` and the account's `Contact` `updatedAt`, plus the 6-hour full pass (developer decision, 2026-12-22) |
| architecture recipient roles "Later: `OWNER`, `ADMINS`, `CLIENT_BILLING_CONTACT`, `CLIENT_PRIMARY_CONTACT`" | Plan 23: `ADMINS` = active users with `BILLING.view` at Company scope; one client role `CLIENT_BILLING_CONTACTS` (billing contacts, else the primary contact); no separate primary role (developer decision, 2026-12-22) |
| db-schema `ReminderEvent` recipient "userId or contactId + email snapshot" | Plan 23: `recipientId` or `contactId` (CHECK exactly one); no email snapshot, the address is read at send time (developer decision, 2026-12-22) |
| architecture: client-facing emails use templates from `/settings/templates` | Plan 23: a fixed approved template file `mail/templates/payment-reminder.template.ts`; editable wording later (developer decision, 2026-12-22) |
| plan 17 / architecture: email reminders are at least once | Plan 23: client emails are at most once (`ReminderEvent.sendStartedAt`) and at most one per contact per period per day; staff emails stay at least once (developer decision, 2026-12-22) |
| plan 17 Q6: a due-day reminder is sent even on a day off | Plan 23: client emails never go on a day off (specific days move to the next working day, every-day mode skips it, nothing after 30 days late); staff rules unchanged (developer decision, 2026-12-22) |
| plan 17 / architecture `ReminderRule` timing: `DAY_AT_TIME` (one `offsetDays`) or `BEFORE_TIME` | Plan 23: payment subjects use `DAYS_AT_TIME` (`offsetDaysList`, 1 to 10 days) or `DAILY` (every working day from `offsetDays`, up to 30 days late); one client schedule per company on `PAYMENT_DUE`, days 0 to 30, by email only; other subjects unchanged (developer decision, 2026-12-22) |
| plan 17: one message group per subject | Plan 23: `PAYMENT_DUE` and `PAYMENT_OVERDUE` share a group family, so one message per person or contact per moment (developer decision, 2026-12-22) |
| plan 20 5.17 / plan 22 Q6: automatic later proformas "after 23", "22 brings its own schedule row" | Plan 23: `AutoPeriodProforma` keyed by billing cycle in `proformas/`, made `daysBefore` (7) before the due date at `sendTime` (09:00), setting `PERIOD_PROFORMAS` (developer decision, 2026-12-22) |
| project-overview: payment reminders "e.g. 7 days before, on due date, 3 and 7 days overdue" to client and staff | Plan 23: the client's "7 days before" message is the proforma email itself; client reminders start on the due day, on specific days or every working day, only for periods with a proforma sent on an earlier day (developer decision, 2026-12-22) |
| plan 22: Overdue means `dueDate` before today | Plan 23: reminders count from the later of the period's due date and its proforma's due date (`reminderDueDate`); `/billing`'s Overdue flag is unchanged (developer decision, 2026-12-22) |

### Not decided here

- No package outside the approved list is needed; no new environment variable.
- Progress-tracker Open decisions touching this feature stay open: "Feature 17 go-live … `SMTP_*` must be set"; "Feature 17 open items: … an email can arrive twice after a crash" (still true for staff; closed for client emails); "Exact UAE VAT/tax-invoice rules" (not affected: reminders send no tax document).
- Plan 20's deferred migration B2 stays deferred; this feature does not depend on it.
