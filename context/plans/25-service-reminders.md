# 25 Service Reminders

Written 2026-12-23 against the tree at `db70903` (features 17 to 23 `[x]`; feature 24 Parts A and B built, committed, still `[~]` until the developer's browser test). Where the docs lag, the code and plans 17, 23 and 24 are right, and every Plan 17, 23 and 24 row in the `CLAUDE.md` conflicts table is a decision already made. Choices marked **(Q n)** wait for the developer's answer in section 9; the plan is written with the recommended answer, so nothing changes if the developer agrees.

Words used (same as plans 23 and 24):

- **Work** (UI) = `ServiceCycle` (code). **Service** (UI) = `ClientService`. The UI never says "cycle".
- **Staff reminders** = in-app and email messages to users. **Client emails** = emails to the outside company's contacts.
- **Document request** (UI "Ask the client for documents") = one `DocumentRequest` row: what the firm asked a client for, on one piece of work.
- **Documents schedule** = the one client rule per company that decides when a client is reminded about an open document request (the twin of plan 23's client schedule).
- **Admins** (for service work) = active users whose role has `CLIENT_SERVICES.view` at Company scope (Super Admin included).

The feature is built in two parts:

- **Part A, staff reminders** (smaller and safer: nothing leaves the firm): subjects `SERVICE_DUE` and `SERVICE_OVERDUE`, escalation to the reporting manager and admins, an optional "only for these services" filter on rules, default rules.
- **Part B, document requests to clients**: subject `DOCUMENT_REQUEST`, the `DocumentRequest` table, the "Ask the client for documents" action and its first email, the documents schedule, a "Sends documents" flag on contacts, the "Emails to the client" list on the work sheet. Starts after the developer has seen Part A.

## 1. Goal

**Part A.** The person doing a piece of work hears about it before it is due and on the due day: by default 7 days and 3 days before and on the due day at 8:30 AM, in the app and by email, one message per person per moment that lists all their work ("3 pieces of work: 1 due today, 2 due in 3 days"). If the work is still open after the due date, the person is reminded 1, 3 and 7 days late; their reporting manager hears on day 3 and the admins on day 7 ("Sara: VAT return filing · Acme Trading · Jan–Mar 2027 · 3 days late"). Each message links to the work (`/services?work=<id>`) or, for several, to the filtered Services page. Reminders stop by themselves when the work is Done or Skipped, when the service is paused or ended, and when the client stops being an active client; a reassigned piece of work is reminded to its new person; a changed due date moves its reminders. Under **Settings > Reminders** an admin sees **Service work due** and **Service work overdue**, each with the same "On specific days" / "Every day" choice as payments and an optional **Only for** list of services (for example VAT return filing and Corporate tax return only).

**Part B.** On a piece of work, a person presses **Ask the client for documents**, writes what is needed ("Bank statements for January to March, and all sales invoices"), optionally a "Please send by" date, and presses **Send**. The work moves to Waiting for documents and the client's documents contacts (or, when none is marked, the main contact) get one email at once, with replies going to the person doing the work. If the work is still waiting, the client is reminded 3, 7 and 14 days after asking at 9:00 AM (never on a day off, at most one email a day, never more than 30 days after asking), until the work leaves Waiting for documents or someone presses **Stop reminders**. The work sheet shows what was asked, by whom and when, and a list "Emails to the client" (sent, planned, not sent and why). Under **Settings > Reminders**, **Asking clients for documents** shows the documents schedule with **Change**. A contact can be marked **Sends documents** on the contact form.

## 2. Scope

**In (Part A)**

- Reminder subjects `SERVICE_DUE` and `SERVICE_OVERDUE`, their resolvers and texts in `client-services/`.
- `ReminderEvent.serviceCycleId` (fourth typed subject link).
- `ReminderRule.serviceIds` ("Only for these services"; service subjects only).
- Recipient roles reused: `ASSIGNEE`, `REPORTING_MANAGER`, `ADMINS` (defined per module, 5.2). Timings reused: `DAYS_AT_TIME`, `DAILY` (plan 23).
- Engine generalisations: day-range messages per subject, roles allowed with "Every day" per subject, the service filter in planning, `UsersService.moduleAdminIds`.
- Default rules for every company (migration for existing ones, `seedReminderRules` for new ones).
- Settings > Reminders: two rows and the service-subject path in `ReminderRuleDialog`.
- The bell's two new notification kinds.

**In (Part B)**

- Subject `DOCUMENT_REQUEST`, client role `CLIENT_DOCUMENT_CONTACTS`, the documents schedule (one per company).
- Table `DocumentRequest`; `ReminderEvent.documentRequestId`; `Contact.isDocumentsContact`.
- Routes to ask, send again and stop; the work detail's `documentRequest` and `clientEmails`.
- The first email (sent by the action, at most once) and the follow-up emails (the engine), one fixed template file `mail/templates/document-request.template.ts`.
- Engine generalisations for a second client subject: client message union, the one-a-day check on any subject link, a history read for document requests.
- Work sheet section, dialogs, board caption, contact form flag and badge, the Settings row.
- Role defaults: `CLIENT_SERVICES.send` for the built-in roles that do or manage the work **(Q11)**.

**Out**

- Reading details (number, issue and expiry dates) from uploaded documents, and expiry reminders. Room is left: a later subject (for example `DOCUMENT_EXPIRY`) is one enum value plus one resolver; `DocumentRequest` can later gain a list of document types.
- A transaction allowance per accounting service (its own plan). Nothing here touches billing.
- A client upload portal or an inbox: the client replies to the email; the reply goes to the person doing the work's mailbox, not into the app.
- Editable email wording or a `/settings/templates` screen. WhatsApp and SMS.
- Staff reminders on `DOCUMENT_REQUEST` ("the client has not answered in 7 days"); the service subjects already cover the deadline.
- A package filter on rules (services only), per-person reminder preferences, quiet hours.
- Anything sent more than 30 days after the due date (staff) or after asking (client).
- Reminders for work of services that are paused or ended, or of companies that are not active clients **(Q4)**.
- Dashboards and reports (26).

## 3. Prisma changes

Hand-written SQL applied with `prisma migrate deploy` (code-standards, as features 08 to 24). New enum values cannot be used in the transaction that adds them, so they come in their own earlier migration. Names sort after `20261226090200_add_service_cycle_files`. Plan 20's deferred B2 stays deferred; nothing here depends on it.

### 3.1 Part A, migration `20261227090000_add_service_reminder_enums`

```sql
ALTER TYPE "ReminderSubject"  ADD VALUE 'SERVICE_DUE';
ALTER TYPE "ReminderSubject"  ADD VALUE 'SERVICE_OVERDUE';
ALTER TYPE "NotificationKind" ADD VALUE 'SERVICE_DUE';
ALTER TYPE "NotificationKind" ADD VALUE 'SERVICE_OVERDUE';
```

### 3.2 Part A, migration `20261227090100_add_service_reminders`

```prisma
model ReminderRule {
  // ... unchanged ...
  // Service subjects only: the catalog services the rule is for. Empty = every service.
  // No foreign key (an array); ids are checked against the catalog when the rule is saved (5.9).
  serviceIds String[] @default([]) @db.Uuid
}

model ReminderEvent {
  // ... unchanged ...
  // Fourth typed subject link (SERVICE_DUE, SERVICE_OVERDUE).
  serviceCycleId String? @db.Uuid
  // Cascade: work is only deleted while untouched (plan 24 5.3), and its reminders go with it.
  serviceCycle ServiceCycle? @relation(fields: [serviceCycleId], references: [id], onDelete: Cascade)

  @@index([serviceCycleId, status])
}
```

Back relation `ServiceCycle.reminderEvents`.

**Raw SQL**

| Name | Rule |
| --- | --- |
| `ReminderEvent_one_subject` (drop and re-add) | `num_nonnulls("followUpId", "quotationId", "billingCycleId", "serviceCycleId") = 1` |
| `ReminderRule_payment_timing` (dropped) → `ReminderRule_day_list_timing` | `("subject" IN ('PAYMENT_DUE','PAYMENT_OVERDUE','SERVICE_DUE','SERVICE_OVERDUE')) = ("timing" IN ('DAYS_AT_TIME','DAILY'))` |
| `ReminderRule_service_offsets` | `SERVICE_DUE`: `DAILY` → `"offsetDays" BETWEEN -30 AND 0`, list → `-30 <= ALL(...) AND 0 >= ALL(...)`. `SERVICE_OVERDUE`: `1..30` the same way. `ELSE true` |
| `ReminderRule_service_filter` | `"serviceIds" IS NOT NULL AND cardinality("serviceIds") <= 20 AND (cardinality("serviceIds") = 0 OR "subject" IN ('SERVICE_DUE','SERVICE_OVERDUE'))` (explicit `IS NOT NULL`: a NULL CHECK passes, plan 23's third migration) |

**Default rules** (inserted by the migration for every existing company, and by `seedReminderRules` for a new one, only when the company has no rule on that subject; `createdById` null, `version` 1, `plannedVersion` 0; a deleted default stays deleted) **(Q1)**:

| # | Subject | Timing | Days | Time | To | How | On |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `SERVICE_DUE` | `DAYS_AT_TIME` | −7, −3, 0 | 08:30 | Assignee | In app, Email | yes |
| 2 | `SERVICE_OVERDUE` | `DAYS_AT_TIME` | 1, 3, 7 | 08:30 | Assignee | In app, Email | yes |
| 3 | `SERVICE_OVERDUE` | `DAYS_AT_TIME` | 3 | 08:30 | Reporting manager | In app, Email | yes |
| 4 | `SERVICE_OVERDUE` | `DAYS_AT_TIME` | 7 | 08:30 | Admins | In app, Email | yes |

All four are grouped, `serviceIds` empty. `DEFAULT_SERVICE_REMINDER_RULES` in `prisma/seed/seed-reminder-rules.ts` holds the same rows.

### 3.3 Part B, migration `20261227090200_add_document_request_enums`

```sql
ALTER TYPE "ReminderSubject"       ADD VALUE 'DOCUMENT_REQUEST';
ALTER TYPE "NotificationKind"      ADD VALUE 'DOCUMENT_REQUEST';        -- for exhaustive switches; never sent in the app (client-only subject)
ALTER TYPE "ReminderRecipientRole" ADD VALUE 'CLIENT_DOCUMENT_CONTACTS'; -- contacts marked "Sends documents", else the primary contact
```

### 3.4 Part B, migration `20261227090300_add_document_requests`

```prisma
enum DocumentRequestCloseReason {
  WORK_MOVED   // the work left Waiting for documents (any move, Done and Skipped included)
  STOPPED      // someone pressed Stop reminders
  REPLACED     // someone asked again with a new message
}

// One request for documents on one piece of work (client-services module only).
// At most one open request per piece of work (partial unique index).
model DocumentRequest {
  id             String                      @id @default(uuid()) @db.Uuid
  companyId      String                      @db.Uuid
  serviceCycleId String                      @db.Uuid
  // Copy of the work's accountId, for the change feed and the contact lookup.
  accountId      String                      @db.Uuid
  // What the firm needs, in the staff member's words. 1 to 1000 characters. Never logged or audited.
  message        String
  // Optional "Please send by" date, printed in the emails.
  sendBy         DateTime?                   @db.Date
  requestedById  String                      @db.Uuid
  requestedAt    DateTime                    @default(now()) @db.Timestamptz(3)
  // The first email (sent by the action, 5.13). How many contacts it was addressed to.
  contactCount   Int
  // Committed just before the mail server is spoken to; set with emailedAt null = outcome unknown, never resent.
  emailStartedAt DateTime?                   @db.Timestamptz(3)
  emailedAt      DateTime?                   @db.Timestamptz(3)
  // 'MAIL_OFF', 'NOT_SENT', 'REFUSED' or 'MAIL_UNKNOWN'; never an address. Null after a send.
  emailError     String?
  closedAt       DateTime?                   @db.Timestamptz(3)
  closedById     String?                     @db.Uuid
  closeReason    DocumentRequestCloseReason?
  createdAt      DateTime                    @default(now()) @db.Timestamptz(3)
  updatedAt      DateTime                    @updatedAt @db.Timestamptz(3)

  company        Company         @relation(fields: [companyId], references: [id], onDelete: Restrict)
  // Restrict: work with a request is touched, so it is never deleted (5.12).
  serviceCycle   ServiceCycle    @relation(fields: [serviceCycleId], references: [id], onDelete: Restrict)
  account        Account         @relation(fields: [accountId], references: [id], onDelete: Restrict)
  requestedBy    User            @relation("DocumentRequestRequester", fields: [requestedById], references: [id], onDelete: Restrict)
  closedBy       User?           @relation("DocumentRequestCloser", fields: [closedById], references: [id], onDelete: Restrict)
  reminderEvents ReminderEvent[]

  @@index([serviceCycleId, requestedAt])
  @@index([companyId, updatedAt])
  @@index([accountId])
  @@index([requestedById])
  @@index([closedById])
}

model Contact {
  // ... unchanged ...
  // Asked for documents for service work (plan 25). None marked on a company = its primary contact is asked.
  isDocumentsContact Boolean @default(false)
}

model ReminderEvent {
  // ... unchanged ...
  // Fifth typed subject link (DOCUMENT_REQUEST).
  documentRequestId String? @db.Uuid
  // Cascade is a safety net: requests are never deleted.
  documentRequest DocumentRequest? @relation(fields: [documentRequestId], references: [id], onDelete: Cascade)

  @@index([documentRequestId, status])
  @@index([contactId, documentRequestId])
}
```

Back relations: `ServiceCycle.documentRequests`, `Account.documentRequests`, `Company.documentRequests`, `User` relations `DocumentRequestRequester` and `DocumentRequestCloser`.

**Raw SQL**

| Name | Rule |
| --- | --- |
| `DocumentRequest_one_open` | partial unique index on `("serviceCycleId") WHERE "closedAt" IS NULL` |
| `DocumentRequest_text` | `char_length("message") BETWEEN 1 AND 1000` |
| `DocumentRequest_closed` | `("closedAt" IS NULL) = ("closeReason" IS NULL)` and `"closedById" IS NULL OR "closedAt" IS NOT NULL` |
| `DocumentRequest_email` | `"emailedAt" IS NULL OR "emailStartedAt" IS NOT NULL`; `"contactCount" BETWEEN 1 AND 10`; `"emailError" IS NULL OR "emailedAt" IS NULL` |
| `ReminderEvent_one_subject` (drop and re-add) | five links: `num_nonnulls(..., "serviceCycleId", "documentRequestId") = 1` |
| `ReminderRule_day_list_timing` (drop and re-add) | adds `'DOCUMENT_REQUEST'` to the subject list |
| `ReminderRule_service_offsets` (drop and re-add) | adds `DOCUMENT_REQUEST`: `DAILY` → `"offsetDays" BETWEEN 1 AND 30`, list → `1..30` |
| `ReminderRule_client_only` (drop and re-add) | a rule with any client role (`"recipientRoles" && ARRAY['CLIENT_BILLING_CONTACTS','CLIENT_DOCUMENT_CONTACTS']`) has exactly one role, `channels = '{EMAIL}'`, `grouped`, and the pairing `CLIENT_BILLING_CONTACTS` ↔ `PAYMENT_DUE`, `CLIENT_DOCUMENT_CONTACTS` ↔ `DOCUMENT_REQUEST` |
| `ReminderRule_document_client` | `"subject" <> 'DOCUMENT_REQUEST' OR "recipientRoles" = ARRAY['CLIENT_DOCUMENT_CONTACTS']::"ReminderRecipientRole"[]` (no staff rules on this subject) |
| `ReminderRule_one_document_schedule` | partial unique index on `("companyId") WHERE 'CLIENT_DOCUMENT_CONTACTS' = ANY("recipientRoles")` |

`ReminderEvent_contact_email` and `ReminderEvent_send_started` (plan 23) already cover contact events of the new subject.

**Default documents schedule** (migration for existing companies, `seedReminderRules` for new ones; same rules as 3.2) **(Q10)**: `DOCUMENT_REQUEST`, `DAYS_AT_TIME`, days 3, 7, 14 (after asking), 09:00, `[EMAIL]`, `[CLIENT_DOCUMENT_CONTACTS]`, grouped, on.

### 3.5 Part B, migration `20261227090350_client_services_send` (Q11)

Data only, like `20261226090150_sales_edit_assigned_client_services`: set `canSend = true` on `CLIENT_SERVICES` for the built-in Admin, Manager, Sales and Service staff roles of every company, only where the row is still exactly on the seeded default (an admin's change is never overwritten). `built-in-roles.ts`: Admin `'V C E D Ex As Se Cf'`, Manager `'V E As Se'`, Sales `'V E Se'`, Service staff `'V E Se'`. Logged as counts.

### 3.6 Seed

- `seed-reminder-rules.ts`: `DEFAULT_SERVICE_REMINDER_RULES` (3.2) and `DEFAULT_DOCUMENT_SCHEDULE` (3.4), each inserted only when the company has no rule on those subjects (new companies only, as today).
- No dev seed. The manual test uses a real client from feature 24.

After applying each part: `prisma migrate diff` from the migrations to the schema must show only B2's known difference. The db-schema agent checks every CHECK and index above in a rolled-back run.

## 4. API contract

Envelope `{ success, data }`; bodies validated with `class-validator`; "out of scope" is 404, never 403; list endpoints keep `{ items, total, page, limit }`. Writes on a piece of work take `If-Match` with its quoted `updatedAt` (428 missing, 412 stale), as plan 24.

### 4.1 Routes

| Part | Method and path | Guard | Body | `data` |
| --- | --- | --- | --- | --- |
| A | `GET /reminder-rules?subject=` (existing) | `REMINDERS view` | `ListReminderRulesDto` (subject enum grows) | `Paginated<ReminderRuleItem>` |
| A | `POST /reminder-rules`, `PATCH /reminder-rules/:id`, `DELETE /reminder-rules/:id` (existing) | `REMINDERS configure` | body gains `serviceIds` | `ReminderRuleItem` / `{ id }` |
| A | `GET /reminder-rules/subjects` (existing) | `REMINDERS view` | none | `ReminderSubjectFacts[]` (new fields) |
| A | `GET /service-cycles/:id` (existing) | `CLIENT_SERVICES view` | none | `ServiceWorkDetail` (unchanged in A) |
| B | `POST /service-cycles/:id/document-requests` (new) | `CLIENT_SERVICES send` (and `edit`, checked in the service) | `AskForDocumentsDto`, `If-Match` | `ServiceWorkDetail` (201) |
| B | `POST /service-cycles/:id/document-request/send` (new) | `CLIENT_SERVICES send` | `EmptyBodyDto`, `If-Match` | `ServiceWorkDetail` |
| B | `POST /service-cycles/:id/document-request/stop` (new) | `CLIENT_SERVICES edit` | `EmptyBodyDto`, `If-Match` | `ServiceWorkDetail` |
| B | `GET /service-cycles/:id` (existing) | `CLIENT_SERVICES view` | none | `ServiceWorkDetail` + `documentRequest`, `clientEmails`, `askTo` |
| B | `GET /service-cycles`, `/board` (existing) | `CLIENT_SERVICES view` | none | `ServiceWorkCard` + `documentsAskedOn` |
| B | `POST /contacts`, `PATCH /contacts/:id` (existing) | as today | body gains `isDocumentsContact` | contact item gains `isDocumentsContact` |

Static sub-paths are declared before `:id` where they would clash. The documents schedule is an ordinary rule (`POST`/`PATCH`/`DELETE /reminder-rules`), as plan 23's client schedule.

### 4.2 DTOs

```ts
// reminders/dto/reminder-rule-fields.dto.ts: Create and Update gain
@IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID('4', { each: true })
serviceIds?: string[];                       // default [] on create

// New checks in reminder-rule-checks.ts (fieldError 400s, on the merged rule):
//  - serviceIds not empty on a subject without a service filter        -> serviceIds "Not used for this kind of reminder"
//  - a service id the subject's resolver does not know (5.9)           -> serviceIds "Choose services from the catalog"
//  - a day outside the subject's range (messages per subject, 5.9):
//      SERVICE_DUE:      "Choose the due day or earlier. Use Service work overdue for later days"
//      SERVICE_OVERDUE:  "Choose 1 to 30 days after the due day"
//      DOCUMENT_REQUEST: "Choose 1 to 30 days after asking"
//  - DAILY with a role the subject does not allow every day (facts.dailyRoles)
//      -> recipientRoles "Every day can go to the person doing the work and their manager. Choose specific days for admins"
//  - DOCUMENT_REQUEST with a staff role -> recipientRoles "Set the client's document reminders under Asking clients for documents"
//  - CLIENT_DOCUMENT_CONTACTS on another subject -> recipientRoles "This reminder can't go to that person"
//  - existing client rules (one role, email only, grouped) apply to the new client role with the same messages
// "Same reminder already exists" compares serviceIds as a set too.

// client-services/dto/ask-for-documents.dto.ts (Part B)
class AskForDocumentsDto {
  @IsString() @MinLength(1) @MaxLength(1000) message: string;            // trimmed (trimString); empty after trim -> 400
  @IsOptional() @ValidateIf((_, v) => v !== null) @Matches(DATE_PATTERN) sendBy?: string | null; // today .. today+365 (company)
}

// contacts DTOs gain
@IsOptional() @IsBoolean() isDocumentsContact?: boolean;   // needs ACCOUNTS.view, as isBillingContact; refused without an account
```

No body carries an amount, a status move other than the documented side effect, or a total.

### 4.3 Response types (mirrored in `client/src/types/index.ts`)

```ts
type ReminderSubject = /* existing */ | 'SERVICE_DUE' | 'SERVICE_OVERDUE' | 'DOCUMENT_REQUEST';
type ReminderRecipientRole = /* existing */ | 'CLIENT_DOCUMENT_CONTACTS';
type NotificationKind = /* existing */ | 'SERVICE_DUE' | 'SERVICE_OVERDUE' | 'DOCUMENT_REQUEST';

// ReminderRuleItem gains:
//   serviceIds: string[];                 // [] = every service; names come from the catalog on the client
// isClientSchedule stays: true for either client role (the row is found per subject).

// ReminderSubjectFacts gains:
//   serviceFilter: boolean;               // SERVICE_DUE, SERVICE_OVERDUE
//   dailyRoles: ReminderRecipientRole[];  // roles allowed with DAILY (payments: all; services: ASSIGNEE, REPORTING_MANAGER)
//   clientRole: ReminderRecipientRole | null;  // PAYMENT_DUE: CLIENT_BILLING_CONTACTS; DOCUMENT_REQUEST: CLIENT_DOCUMENT_CONTACTS
// DOCUMENT_REQUEST facts: recipientRoles [], staffDays { min: 1, max: 30 } (unused), clientDays { min: 1, max: 30 }.

// Part B
type DocumentRequestView = {
  id: string;
  message: string;
  sendBy: string | null;                 // YYYY-MM-DD
  requestedAt: string;
  requestedBy: PersonRef;
  // The first email: SENT, NOT_SENT (may be sent again), MAIL_OFF, NOT_DELIVERED (refused), MAY_NOT_HAVE_ARRIVED.
  email: { state: 'SENT' | 'NOT_SENT' | 'MAIL_OFF' | 'NOT_DELIVERED' | 'MAY_NOT_HAVE_ARRIVED'; at: string | null; contacts: number };
  nextReminderAt: string | null;         // next PLANNED client email, if any
  actions: { askAgain: boolean; sendAgain: boolean; stop: boolean };
};

type WorkClientEmailRow = {
  kind: 'DOCUMENT_REQUEST' | 'DOCUMENT_REMINDER';
  state: 'PLANNED' | 'SENT' | 'SKIPPED' | 'NOT_DELIVERED';
  at: string;
  contacts: number;                      // names never listed
  note: string | null;                   // "Work moved on before the reminder", "Already emailed today", "Email is not set up" ...
};

// ServiceWorkDetail gains (Part B):
//   documentRequest: DocumentRequestView | null;   // the open one, else the latest closed one within 30 days, else null
//   clientEmails: WorkClientEmailRow[];            // newest first, at most CLIENT_EMAIL_HISTORY_MAX (20)
//   askTo: { count: number; names: string[]; documentsContacts: boolean } | null;
//          // who would be asked now; names only of contacts the reader may see (ContactsService.visibleName);
//          // documentsContacts false = the main contact is used; null when the reader lacks send
//   actions gains: ask: boolean               // send + edit + in scope + work open + service ACTIVE + client ACTIVE
// ServiceWorkCard gains: documentsAskedOn: string | null   // company date of the open request
```

The client mirrors `WorkClientEmailRow` by widening its `ClientEmailRow.kind` union, so the shared list component (6.3) renders both.

### 4.4 Errors

| Case | Status | Message |
| --- | --- | --- |
| Rule checks (4.2) | 400 on the field | as listed |
| A second documents schedule (index, also checked under the company advisory lock) | 409 | "The client already has a documents reminder schedule. Change that one instead" |
| More than 10 rules on a subject, same rule twice, version moved | 409 | existing plan 17 messages |
| Work missing, other company or out of scope | 404 | "Work not found" |
| Missing capability (guard) or `edit` missing for ask (service) | 403 | generic forbidden |
| `If-Match` missing / stale | 428 / 412 | existing plan 24 messages |
| Ask on Done or Skipped work | 409 | "Reopen this work before asking the client" |
| Ask when the service is not ACTIVE or the company is not an active client | 409 | "This service is paused or ended, so the client can't be asked from here" |
| Ask with nobody to email | 409 | "Nobody at this client can be asked. Mark a contact as Sends documents, or add an email to the main contact" |
| Ask when the client was already emailed about this work today (first email or a reminder, sent or started) | 409 | "The client was already emailed about this work today. You can ask again tomorrow" |
| `message` empty or too long | 400 `message` | "Write what you need" / "Up to 1000 characters" |
| `sendBy` before today or more than a year ahead | 400 `sendBy` | "Choose a date from today up to a year ahead" |
| Send again when the first email already started or was sent, or no open request | 409 | "This request was already sent" / "There is no open request" |
| Send again while email is not set up | 409 | "Email is not set up, so the client can't be emailed" |
| Stop with no open request | 409 | "There is no open request" |
| `isDocumentsContact` without a company, or without `ACCOUNTS.view` | 400 / 403 | as the billing flag today |

## 5. Service rules

### 5.1 Pieces

| Piece | Module | Job |
| --- | --- | --- |
| `ServiceWorkReminderResolver` (abstract) with `ServiceDueResolver`, `ServiceOverdueResolver` | `client-services/service-reminders.resolver.ts` | Facts, change feed, checks and words for both staff subjects (5.2 to 5.6). Registered in `onModuleInit` |
| `service-reminder-text.ts` (pure) | `client-services/` | Staff lines, titles and links |
| `DocumentRequestResolver` (B) | `client-services/document-request.resolver.ts` | The client-only subject (5.10 to 5.12) |
| `document-request-text.ts` (pure, B) | `client-services/` | Blocks for the template; reply-to choice |
| `DocumentRequestsService` (B) | `client-services/document-requests.service.ts` | Ask, send again, stop; closes the open request inside `ServiceCyclesService.move` |
| `document-email-rows.ts` (pure, B) | `client-services/` | `WorkClientEmailRow[]` from the request rows and the history read |
| Template (B) | `mail/templates/document-request.template.ts` | Fixed wording (5.14); plain text and escaped HTML; no links |
| Engine changes | `reminders/` | 5.9 |
| `UsersService.moduleAdminIds(companyId, module, limit)` | `users/` | Active users whose role has `module` view at Company scope, Super Admin included, ordered by id, at most `REMINDER_ADMINS_MAX` (50). `billingAdminIds` becomes a one-line wrapper |
| `ContactsService.documentContactIds(companyId, accountId, limit)` (B) | `contacts/` | Contacts with `isDocumentsContact`, not archived, with an email, at most 10; none → the primary contact if it has an email. No user scope (the system acts, as `reminderContactIds`). `reminderRecipientFor` gains `isDocumentsContact` |
| `ReminderHistoryService` (B) | `reminders/`, exported | `forDocumentRequests(companyId, requestIds)` and `clientEmailedBetween(companyId, requestIds, from, to): boolean` |

`ClientServicesModule` adds imports `RemindersModule` (the registry and history only), `ContactsModule` (B), `MailModule` (B) and `SettingsModule` (days off, company profile). None of them imports client-services, so there is no cycle. Client-services still never reads billing's tables.

### 5.2 Which work is reminded (staff subjects)

`openIds` and `planFacts` take a piece of work only when all hold:

- `ServiceCycle.status` is `NOT_STARTED`, `WAITING_DOCUMENTS`, `IN_PROGRESS` or `IN_REVIEW` **(Q3: Waiting for documents is still reminded to staff; the deadline does not move because the client is slow; the line says "waiting for documents")**.
- Its `ClientService.status` is `ACTIVE` (`PAUSED` and `ENDED` get none, **Q4**). An engagement pause or end (no flow yet) reaches here through `pauseAllWithin` / `endAllWithin` (plan 24 5.13).
- Its account is `ACTIVE` and not archived (read through the work's `account` relation, read-only, as plan 23's resolver reads the deal through the period).
- `openIds` only: `dueDate` between company today − 31 days and today + 31 days (nothing outside that window can fire; the 6-hour full pass picks work up as it enters it).

**Anchor**: `dueAt` = the work's `dueDate` at 00:00 company time (`Company.timezone`); `hasTime = false`. `PlanFacts.serviceId` = the work's `serviceId` (for the rule filter).

**Recipients** (`PlanFacts.recipients`):

| Role | Who |
| --- | --- |
| `ASSIGNEE` | the work's `assigneeId` |
| `REPORTING_MANAGER` | the assignee's `reportingManagerId`, if any (none → no event; the admins rule still escalates) |
| `ADMINS` | `UsersService.moduleAdminIds(companyId, CLIENT_SERVICES, 50)` |

`ADMINS` means "everyone who sees all of this subject's records": `BILLING` for payment subjects (plan 23), `CLIENT_SERVICES` for service subjects. The resolver decides; the enum value stays one.

### 5.3 Change feed

`changedSince(since)` (staff subjects) returns work ids, ordered by id, where either changed at or after `since`:

- `ServiceCycle.updatedAt` (status moves, reassign, due date, note; every plan 24 write bumps it);
- the work's `ClientService.updatedAt` (pause, resume, end, reassign of the service, due rule change).

`DocumentRequestResolver.changedSince` (B) returns request ids where any of these changed: `DocumentRequest.updatedAt` (closed, email outcome), the work's `updatedAt`, the work's `ClientService.updatedAt`, a contact of the account (`Contact.updatedAt`: documents flag, primary, email, archive).

A change of role permissions, a reporting manager, an account's status or archive is picked up by the engine's full pass every 6 hours (`REMINDER_FULL_PASS_MS`); the send-time check never sends to someone who no longer qualifies or about work that no longer qualifies. Untouched work deleted by an end or a frequency change takes its events with it (`onDelete: Cascade`); nothing needs the feed for that. The feed is cross-company, as plan 23's; at the firm's size (one company, a few thousand work rows) this is fine; a per-company feed is a later optimisation, not planned here.

### 5.4 Send-time check (staff subjects)

`check(event, recipient, now)`, first "no" wins. "Reminder events are deduplicated by `dedupeKey` and re-validated at send time; paid or completed subjects never send."

1. Work gone, `DONE` or `SKIPPED`; service not `ACTIVE`; account not `ACTIVE` → `SUBJECT_CLOSED`.
2. Account archived → `RECORD_ARCHIVED`.
3. The rule's `serviceIds` is not empty and does not hold the work's service, or `event.fireAt` is not among `fireTimes` worked out again from today's `dueDate`, the rule and the days off → `STALE` (a hand-changed due date lands here).
4. Recipient no longer the assignee / the assignee's manager / in `moduleAdminIds` → `STALE` (a reassignment lands here).
5. No `CLIENT_SERVICES.view`, or the assignee not in the recipient's `CLIENT_SERVICES` scope (`isInScope(access, CLIENT_SERVICES, assigneeId)`) → `NO_ACCESS`.
6. Today (company) is not the day of `fireAt` → `LATE`.
7. `EMAIL` and mail not configured → `MAIL_OFF` (existing engine step). Inactive recipients are `RECIPIENT_INACTIVE` (existing engine step).

"Nothing sent late for a moment that already passed": `desiredEvents` drops fire times older than `REMINDER_PLAN_GRACE_MS` (5 minutes), and step 6 refuses yesterday's. Work generated with missed periods (plan 24 Q5) gets only the moments still ahead.

### 5.5 Timing

Both staff subjects use only `DAYS_AT_TIME` and `DAILY` (`hasOwnTime = false`), exactly as plan 23's payment subjects:

| Subject | Days allowed | Every day allowed for |
| --- | --- | --- |
| `SERVICE_DUE` | −30 to 0 (0 = the due day) | `ASSIGNEE`, `REPORTING_MANAGER` |
| `SERVICE_OVERDUE` | 1 to 30 | `ASSIGNEE`, `REPORTING_MANAGER` |

- Days off: plan 17 staff rule (the due day and the days before it send even on a day off; later days wait for the next working day, merged into one; never past day 30). Every-day rules skip days off.
- 30-day cap **(Q5)**: nothing is planned or sent after due date + 30; past that, `/services?due=OVERDUE` is the list to work from.
- `ADMINS` with every-day timing is refused (volume: up to 50 admins × open work × 31 days × 2 channels) **(Q7)**.

**One message per person per moment.** Both resolvers declare `groupFamily = 'SERVICE'`, so one person gets one message per moment and channel for all their due and overdue work together. Payment and service reminders stay separate families (two calm messages rather than one mixed one).

### 5.6 Staff messages

Rendered at send time for that recipient; logs carry ids, counts and reasons only.

- **Line**: "{Service} · {Client} · {period} · due {date}" with, by phase: "due in {n} days" / "due today" / "{n} days late"; " · waiting for documents" when so. For a manager or admin the assignee's name first ("Sara: …", with " (inactive)" when the assignee is inactive). The client name only when the account is in the recipient's `ACCOUNTS` view scope (`hasPermission` + `isInScope(access, ACCOUNTS, account.ownerId)`), otherwise "a client" (plan 24's rule). Period words from `servicePeriodLabel` logic on the server ("Jan 2027", "Jan–Mar 2027", "2027", "One-time").
- **Title**: one item → "VAT return filing for Acme Trading is due today" / "… is due in 3 days" / "… is 4 days late" (client name rule as above); several → "4 pieces of work: 1 due today, 3 late", "2 pieces of work due in 3 days".
- **Link**: one item → `/services?work={id}`; several → `/services?due=OVERDUE` if any is late, else `/services?due=NEXT_7_DAYS` (or `NEXT_30_DAYS` when the furthest is more than 7 days ahead).
- Up to 5 lines in the app and 20 by email, then "and N more" (existing constants). Kind: `SERVICE_DUE` or `SERVICE_OVERDUE` from the first event (existing `notificationKindFor` rule).

### 5.7 Who may do what

| Action | Capability | Default roles |
| --- | --- | --- |
| See service reminder rules and the documents schedule | `REMINDERS.view` | Super Admin, Admin, Manager |
| Add, change, switch off, delete them | `REMINDERS.configure` | Super Admin, Admin |
| Receive staff reminders | the rule's role and `CLIENT_SERVICES.view` with the assignee in scope, at send time | as the rules say |
| Ask the client for documents, send again (B) | `CLIENT_SERVICES.send` and `edit`, work in scope | Admin (Company), Manager (Team), Sales and Service staff (Own = assigned) after Q11 |
| Stop reminders (B) | `CLIENT_SERVICES.edit`, work in scope | Admin, Manager, Sales, Service staff |
| See the request and "Emails to the client" (B) | `CLIENT_SERVICES.view`, work in scope | as plan 24 |
| Mark a contact Sends documents (B) | `CONTACTS.edit` and `ACCOUNTS.view` (as the billing flag) | as today |

Asking does not need `ACCOUNTS` or `CONTACTS` view: the system addresses the flagged contacts; contact names are shown to the asker only when visible to them. "Never loosen a permission or scope check": no existing check changes; Q11 grants the new `send` use explicitly.

### 5.8 Transactions and locks

- Rule writes, planner and dispatcher: unchanged (plan 17 and 23), plus the generalisations of 5.9.
- Ask (B): one transaction, `DEFAULT_TX_OPTIONS`, one retry on deadlock: lock the work row (`FOR UPDATE`, plan 24's `lockWork` with `If-Match`); check 4.4 refusals in table order; close the open request (`REPLACED`); insert the new request; move the work to `WAITING_DOCUMENTS` when it is elsewhere (`statusChangedAt`, audit `servicecycle.status_changed`); audit `servicecycle.documents_requested`. The email is sent after the commit (5.13). The partial unique index is the backstop for two asks at once (P2002 → 409 "Someone just asked the client. Reload").
- Move (`ServiceCyclesService.move`, plan 24 5.6): when the work leaves `WAITING_DOCUMENTS` (any target, Done and Skipped included), the open request is closed (`WORK_MOVED`, `closedById` the mover) in the same transaction, under the same work lock. Reassign and due date changes do not close it.
- Stop (B): work lock, close `STOPPED`, audit, one transaction.
- Lock order stays plan 24's: client service → work rows → document request.

### 5.9 Engine changes (`reminders/`)

Part A:

- `subjectLink`, `subjectWhere`, `subjectIdOf`, `notificationKindFor` and the dispatcher's `take` select gain `serviceCycleId` for the two service subjects (exhaustive switches with `never`).
- `RuleSpec.serviceIds` and `PlanFacts.serviceId?`. `desiredEvents` skips a rule whose `serviceIds` is not empty and does not hold `facts.serviceId`. `isSameReminder` compares `serviceIds` as a set. `RULE_SELECT` and the rule item gain `serviceIds`.
- `ReminderResolver` gains optional `serviceFilter?: boolean`, `dailyRoles?: readonly ReminderRecipientRole[]` (default: all) and `knownServiceIds?(companyId, ids): Promise<string[]>` (the service resolvers answer through `CatalogService`, which client-services already imports). Rule saves with `serviceIds` call it; a missing id → 400.
- `ReminderResolver.dayMessage?(kind): string` replaces the payment-only `dayMessage` switch in `reminder-rule-checks.ts`; payment resolvers return today's texts. `MSG_USE_SPECIFIC_DAYS` becomes "Choose "On specific days" or "Every day" for this reminder".
- `subjectFactsOf` adds `serviceFilter`, `dailyRoles`, `clientRole`.
- `PAYMENT_REMINDER_LAST_DAY` used inside `fireTimes` becomes `REMINDER_LAST_DAY = 30` (same value; the payment constant stays as an alias so nothing else moves).
- `AUDIT_FIELD_ALLOW_LIST` for rule actions gains `serviceIds`.

Part B:

- `CLIENT_RECIPIENT_ROLES` gains `CLIENT_DOCUMENT_CONTACTS`; `orderedRoles` gains it. `subjectLink` etc. gain `documentRequestId`.
- **Client message union.** `ClientReminderBlock` becomes `PaymentClientBlock` (today's shape, `kind: 'DUE' | 'OVERDUE'`) and `ClientReminderMessage` becomes `{ template: 'PAYMENT_REMINDER'; company; replyTo; blocks: PaymentClientBlock[] } | { template: 'DOCUMENT_REQUEST'; company; replyTo; blocks: DocumentRequestBlock[] }`. `ClientCheckedItem.block` is the matching union. `ClientEmailChannel.send` switches on `template` (exhaustive) to `paymentReminderEmail` or `documentReminderEmail`. The payment resolver sets `template: 'PAYMENT_REMINDER'`; nothing else in billing changes.
- **One a day on any subject.** `markSendStarted` looks for other events of the same contact and the same subject link column (from `subjectLink(event.subject, subjectId)`, not the hard-coded `billingCycleId`), `SENT` or `sendStartedAt` set, on the same company day. Lock key unchanged (`client-reminder:{contactId}:{subjectId}`).
- **Rule checks.** The documents schedule is created under the existing company advisory lock; the partial unique index is the backstop (P2002 → 409 of 4.4). `isClientSchedule` stays "has a client role"; the Settings page finds the row per subject.
- **History.** `ReminderHistoryService.forDocumentRequests(companyId, requestIds)` returns the same `ClientEventFact` list as `forBillingCycle`; `clientEmailedBetween(companyId, requestIds, from, to)` answers the ask's "already emailed today" check (`SENT` or `sendStartedAt` set). Still the only readers of `ReminderEvent` outside the engine.

"Reminder and notification fan-out is idempotent through `(userId, dedupeKey)`" stays true for staff; for contacts the `dedupeKey` unique index, `sendStartedAt` and the one-a-day check give at most one email per contact per request per day, and the ask's own check (4.4) extends that to per contact per piece of work per day.

### 5.10 Document requests: who, when, what stops them (Part B)

**Who is asked** **(Q8)**: the account's contacts marked **Sends documents**, not archived, with an email, at most 10; when none is marked, the primary contact if it has an email; nobody else. Billing contacts are not used (they pay; they often do not hold the bank statements and invoices). The first email goes to all of them in one email (as the proforma email, plan 20); reminders go to each in their own email (as plan 23).

**What starts it** **(Q9)**: only the deliberate action **Ask the client for documents**, with a short message in the staff member's own words. Moving work to Waiting for documents by drag or menu sends nothing by itself; after such a move the app offers "Ask the client for documents?" (6.3). Asking moves the work to Waiting for documents if it is not there.

**Repeat schedule** (the documents schedule, one per company): `DAYS_AT_TIME` (default 3, 7, 14 days after asking) or `DAILY` (every working day from a chosen day), days 1 to 30 counted from the company day of `requestedAt`, at `sendTime` company time. Client rules of plan 23 apply: a day on a day off moves to the next working day (specific days) or is skipped (every day); days that land together count once; nothing after day 30.

**What stops it**: the work leaves Waiting for documents (request closed `WORK_MOVED`, including Done and Skipped); **Stop reminders** (`STOPPED`); **Ask again** (`REPLACED`, the new request starts its own schedule); the service paused or ended, or the company no longer an active client or archived (send-time check); the documents schedule switched off or deleted (engine).

**Ask on a day off** **(Q15)**: allowed; the first email is a person's deliberate send (as a proforma send), so it goes at once. Follow-ups never go on a day off.

### 5.11 Document request plan facts and send-time check (Part B)

`openIds`: open requests (`closedAt` null) whose work is `WAITING_DOCUMENTS` and `requestedAt` within the last 31 days, ordered by id. `planFacts(requestId)`: the same plus service `ACTIVE` and account `ACTIVE` and not archived; `dueAt` = the company day of `requestedAt` at 00:00; recipients `CLIENT_DOCUMENT_CONTACTS` = `documentContactIds`. `dayRange('CLIENT')` = 1..30; `dayRange('STAFF')` = null; `recipientRoles` (staff) empty; `timings` `DAYS_AT_TIME`, `DAILY`; `groupFamily = 'DOCUMENT_REQUEST'` (one email per contact per moment covering every open request of that client).

`checkContact(event, contact, now)`, first "no" wins:

1. Request gone or closed; work not `WAITING_DOCUMENTS`; service not `ACTIVE`; account not `ACTIVE` → `SUBJECT_CLOSED`. Account archived → `RECORD_ARCHIVED`.
2. `fireAt` not among the fire times worked out again from `requestedAt`, the rule and the days off → `STALE`.
3. Contact missing, of another account, archived, without an email, or no longer in `documentContactIds` → `STALE`.
4. The request's first email was not sent (`emailedAt` null) → `NO_DOCUMENT` (words: "The first request did not go out", so the client is never told "we asked you on …" when they were not asked).
5. Another email to this contact about this request today → `ALREADY_TODAY` (engine, 5.9).
6. Today is not the day of `fireAt` → `LATE`.
7. Mail not configured → `MAIL_OFF` (engine).

At most once: `sendStartedAt`, `mailOutcome` and `MAIL_UNKNOWN` exactly as plan 23 5.9.

### 5.12 Touched work (plan 24 5.3 amended, Part B)

Work with any `DocumentRequest` is touched: `isTouched`, `startedWorkUntil` and `removeUntouchedWithin` (which already filters `attachments: { none: {} }`) also require `documentRequests: { none: {} }`, so the `Restrict` foreign key is never hit by an end, a frequency change or `endAllWithin`. Untouched work deleted there takes its staff reminder events with it (Cascade).

### 5.13 The first email (Part B)

After the ask's transaction commits, still inside the request (the person sees the outcome, as with a proforma send):

1. Load recipients again (`documentContactIds`); none now → `emailError 'NOT_SENT'`, nothing sent.
2. Mail not configured → `emailError 'MAIL_OFF'`; the request stays open and the work stays waiting; the sheet says "Email is not set up, so the client was not emailed" with **Send again** once it is.
3. Guarded write `emailStartedAt = now() WHERE id AND emailStartedAt IS NULL AND closedAt IS NULL` (0 rows → stop, someone else is sending).
4. One email: `to` all recipients, `replyTo` the requester when active (else the work's assignee when active, else the company profile email), subject and body from the template (5.14). Nothing attached.
5. Success → `emailedAt = now()`, `emailError = null`. Throw → `mailOutcome`: `NOT_SENT` clears `emailStartedAt` and sets `emailError 'NOT_SENT'` (Send again allowed); `REFUSED` → `'REFUSED'`; `UNKNOWN` → `'MAIL_UNKNOWN'` (never sent again, shown "May not have arrived").

**Send again** runs steps 1 to 5 for the open request when `emailStartedAt` is null and `emailedAt` is null, after the same "already emailed today" check. Logs: `[client-services:documents] request=<id> outcome=<code> contacts=<n>`; never an address, a name or the message.

### 5.14 Client email wording (fixed, Part B) (Q12)

`mail/templates/document-request.template.ts`, plain text and escaped HTML; the staff message keeps its line breaks and is escaped; no URLs are added and none are made clickable. Greeting: "Dear {name}," for one contact, "Hello," when the first email goes to several.

| Case | Subject | Body |
| --- | --- | --- |
| First email | "Documents needed for your {service} ({period})" | "{greeting} To prepare your {service} for {period}, we need the following from you:" / the message / "Please send them by {sendBy}." (only when set) / "You can reply to this email with the documents attached." |
| Reminder, one request | "Reminder: documents needed for your {service} ({period})" | "Dear {name}, on {asked date} we asked you for documents for your {service} for {period}, and we have not received them yet:" / the message / send-by line / reply line |
| Reminder, several | "Reminder: documents needed by {company}" | "Dear {name}, we are still waiting for documents for {n} services:" then one block each ("{service} for {period}, asked on {date}:" / the message / send-by line), then the reply line |

Footer: "If you have already sent these, thank you, and please ignore this message." then "{requester name}" (first email) and "{company legal name}". Reply-to for reminders: the work's assignee when active and every block shares one, else the company profile email. Nobody in copy.

### 5.15 Invariants that apply

- "Reminder events are deduplicated by `dedupeKey` and re-validated at send time; paid or completed subjects never send. The dispatcher has no current user, so each recipient is loaded and checked as that user (`UsersService.recipientFor`, same access as a sign-in) before anything is sent or named." (5.4, 5.6)
- "Reminders to clients go only to contacts flagged as billing/primary contacts and use approved templates." Amended for documents: contacts flagged Sends documents, else the primary contact; the template file is the approved text (Q8, Q12; CLAUDE.md row).
- "Reminder and notification fan-out is idempotent through `(userId, dedupeKey)`." (5.9)
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter." The ask, send again, stop and detail routes use plan 24's work scope (`ownerScope(user, CLIENT_SERVICES, 'assigneeId')`); the system paths act per row with its `companyId`.
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." / "Controllers contain no Prisma calls and no business logic."
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." Resolvers live in client-services; only reminders reads and writes `ReminderEvent` (history through `ReminderHistoryService`); only client-services writes `DocumentRequest` and `ServiceCycle`; contacts through `ContactsService`; users through `UsersService`.
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request." (5.13)
- "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion." Requests are closed, never deleted.
- Code standards: "Every scheduled/BullMQ processor is idempotent and safe to run twice"; exhaustive switches with a `never` check for every new enum value; job and engine logs carry ids, counts and reasons only.
- "Money uses `Decimal`": no money in this feature.

### 5.16 Domain events

None emitted or consumed. Planning uses the change feeds of 5.3 and the 6-hour full pass (feature 17, 21 to 24 decisions in `CLAUDE.md`). Architecture's `service-cycle.due-changed` stays replaced by the feed.

### 5.17 Audit

| Action | Entity | Payload |
| --- | --- | --- |
| `reminderrule.created` / `updated` / `deleted` (existing) | `REMINDER_RULE` | plus `serviceIds` |
| `servicecycle.documents_requested` (B) | `SERVICE_CYCLE` | `after`: `requestId`, `sendBy`, `contacts` (count), `replaced` (bool). Never the message |
| `servicecycle.documents_stopped` (B) | `SERVICE_CYCLE` | `requestId` |
| `servicecycle.status_changed` (existing) | `SERVICE_CYCLE` | written when asking moves the work; the automatic close on a move adds `documentsRequestClosed: true` |
| `contact.updated` (existing) | `CONTACT` | `isDocumentsContact` before/after |

Same transaction as the change, the user as actor. The work's History shows "Asked the client for documents" and "Stopped document reminders" (no text). Sending, skipping and email outcomes write no audit row; the request and event rows are the record. No contact name, address or message text in any log or audit payload.

### 5.18 Constants (`common/constants.ts`)

`REMINDER_LAST_DAY = 30` (and `PAYMENT_REMINDER_LAST_DAY = REMINDER_LAST_DAY`), `REMINDER_SERVICE_FILTER_MAX = 20`, `SERVICE_REMINDER_WINDOW_DAYS = 31`, `DOCUMENT_REQUEST_MESSAGE_MAX = 1000`, `DOCUMENT_REQUEST_SEND_BY_MAX_DAYS = 365`, `DOCUMENT_REQUEST_OPEN_DAYS = 31`. Reused: `REMINDER_ADMINS_MAX`, `REMINDER_CLIENT_CONTACTS_MAX`, `REMINDER_DAYS_LIST_MAX`, `CLIENT_EMAIL_HISTORY_MAX`. No new dependency, no new environment variable.

## 6. Frontend contract

Paths under `client/src/`. Calm look (developer, 2026-12-22): one blue for actions, greys elsewhere, colour only for meaning; rounded, generous padding, few lines; dense full-width lists on desktop; 40 px controls and 44 px targets on phones; plain words; uncrowded dialogs; shadcn components only, Hugeicons; `components/ui/*` and the theme untouched; no raw colours.

### 6.1 RTK Query

| Slice | Endpoint | Tags |
| --- | --- | --- |
| `remindersApi` | existing rule endpoints (body and item gain `serviceIds`) | unchanged (`ReminderRule` `LIST` and id; `SUBJECTS`) |
| `catalogApi` | existing services list (for **Only for**), only with `CATALOG.view` | unchanged |
| `clientServicesApi` (B) | `askForDocuments({ id, body, ifMatch })` | invalidates `{ ServiceCycle, id }`, `{ ServiceCycle, 'LIST' }`, `'BOARD'`, `'SUMMARY'`, `{ ClientService, clientServiceId }` |
| `clientServicesApi` (B) | `sendDocumentRequestAgain({ id, ifMatch })`, `stopDocumentRequest({ id, ifMatch })` | same as above |
| `clientServicesApi` | `getServiceCycle(id)` (existing) | unchanged tags; after an ask the sheet polls with `usePollWhileVisible` (every 10 s, 2 minutes) so planned reminders appear |
| `contactsApi` (B) | existing create/update (body gains `isDocumentsContact`) | unchanged |

`notificationsApi` is unchanged; the new kinds arrive through the bell.

### 6.2 Routes

- `/settings/reminders`: Part A adds **Service work due** and **Service work overdue** after the payment rows; Part B adds **Asking clients for documents** after them.
- `/services?work={id}` (already read on load, plan 24) and `/services?due=OVERDUE|NEXT_7_DAYS|NEXT_30_DAYS` (the reminder links). The frontend agent confirms `due` is a URL filter key and adds it if not.

### 6.3 Components

New (registered in `ui-registry.md` when built):

| Part | Component | File | Notes |
| --- | --- | --- | --- |
| A | `ServiceFilterField` | `components/settings/reminders/ServiceFilterField.tsx` | **Only for** in `ReminderRuleDialog` for service subjects: `MultiFilterSelect` (label "Only for", all label "All services", `max` 20) over the catalog services list. Without `CATALOG.view` it is read-only text ("3 services" or "All services"). Muted hint "Leave as All services to remind about every service" |
| B | `AskForDocumentsDialog` | `components/services/AskForDocumentsDialog.tsx` | `Dialog` "Ask the client for documents". Read-only line "To: Sara Ahmed, Omar Ali" (visible names) or "To: the client's main contact" / "To: 2 contacts at this client"; when `askTo` is null or count 0, an inline `Alert` "Nobody at this client can be asked…" and Send disabled. **What do you need?** `Textarea` (required, 1000, muted counter, placeholder "For example: bank statements for January to March, and all sales invoices"). **Please send by** `DatePicker` (optional). Muted line from the documents schedule: "If they don't reply, they are reminded 3, 7 and 14 days after asking, at 9:00 AM, until this work moves on. Replies come to you." (or "They are not reminded" when the schedule is off). Footer Cancel / solid **Send**, disabled while sending. On ask again, prefilled with the open request's text and the title "Ask again". Result toast: "Sent to 2 contacts", or a warning toast with the email state words |
| B | `WorkDocumentRequest` | `components/services/WorkDocumentRequest.tsx` | Work sheet section **Documents from the client**. Open request: "Asked on 3 Feb by Sara" (muted), the message (`whitespace-pre-wrap`, `text-sm`), "Please send by 20 Feb" when set, the email state when not sent ("Email is not set up, so the client was not emailed" / "Could not be sent" / "May not have arrived"), "Next reminder 6 Feb, 9:00 AM". Actions in a `ButtonGroup` per `actions`: **Ask again**, **Send again**, **Stop reminders** (`AlertDialog` "Stop reminding the client? The work stays in Waiting for documents."). No request: muted line "The client has not been asked for documents for this work." and **Ask the client for documents** (with `actions.ask`). A closed request shows one muted line "Asked on 3 Feb · closed when the work moved on" |
| B | `ClientEmailRows` | `components/common/ClientEmailRows.tsx` | The rows part of plan 23's `ClientEmailList`, extracted: labels per kind ("Proforma", "Reminder", "Overdue reminder", "Request for documents", "Reminder about documents"), states and notes, muted `text-sm`, `divide-y divide-border/60`; empty text as a prop. `ClientEmailList` keeps its props and renders `ClientEmailRows` (billing unchanged). The work sheet shows it under **Emails to the client** with empty text "The client has not been emailed about this work." |
| B | `DocumentScheduleDialog` | `components/settings/reminders/ClientReminderDialog.tsx` generalised | `ClientReminderDialog` gains a `subject` prop (`PAYMENT_DUE` or `DOCUMENT_REQUEST`) choosing the title, day chips, read-only lines and defaults. Documents: title "Reminders to clients about documents"; `ReminderDaysField` with "1, 2, 3, 5, 7, 10, 14, 21, 30 days after asking"; **Send at** (default 09:00); read-only line "By email, to the contacts marked Sends documents (or the main contact when none is marked). One email a day at most. Not on days off. Stops when the work moves on." No separate component file |

Changed:

- `lib/reminders.ts` (A, B): subjects, labels ("Service work due", "Service work overdue", "Asking clients for documents"), hints, per-subject day chips ("30, 14, 7, 3, 2, 1 days before, On the due day"; "1, 2, 3, 5, 7, 10, 14, 21, 30 days late"; "… days after asking"), role labels for service subjects ("The person doing the work", "Their manager", "Admins (everyone who sees all service work)"), fallback facts, `describeRule` ("7 and 3 days before, and on the due day, at 8:30 AM"; "Every working day from 1 day late, at 8:30 AM"; "3, 7 and 14 days after asking, at 9:00 AM"), `describeAudience` adds "· only for VAT return filing, Corporate tax return" (names from the catalog when readable, else "· only for 2 services"). `isPaymentSubject` becomes `usesDayList(subject)`.
- `ReminderDaysField` (A): day lists from `lib/reminders.ts` per subject and kind; "Every day" offered only when the chosen roles are all in `dailyRoles` (otherwise a muted line "Every day can go to the person doing the work and their manager").
- `ReminderRuleDialog` (A): service subjects use `ReminderDaysField` and `ServiceFilterField`; **Send to** from subject facts. Field errors under each field (`role="alert"`).
- `RemindersManagement` (A, B): hints "Reminders for the person doing the work, counted from the work's due date." / "After the due date, until the work is done or skipped. Add their manager and admins here to escalate." / "Emails to the client after someone asks for documents from a piece of work. Never more than 30 days after asking, never on days off, one email a day at most."; the client rows found per subject (`isClientSchedule && subject === …`), each with its own dialog state; empty client row "Clients are not reminded about documents. Set up reminders" (button only with configure).
- `ReminderRuleRow` (A): the service filter in the audience line.
- Bell (A): wherever `NotificationKind` is mapped to an icon or label, add `SERVICE_DUE` and `SERVICE_OVERDUE` (an unused Hugeicons task or calendar icon) and `DOCUMENT_REQUEST` (never shown; mapped for exhaustiveness).
- `ServiceWorkSheet` (B): `WorkDocumentRequest` after the status and due rows, `ClientEmailRows` after it; the header `ButtonGroup` gains **Ask the client** when `actions.ask`.
- `ServiceWorkActionsMenu` (B): "Ask the client for documents…" per `actions.ask`.
- `ServicesManagement` / `useMoveServiceWork` (B): after a successful move into Waiting for documents of a card with `actions.ask` and no open request, a `sonner` toast "Moved to Waiting for documents" with the action **Ask the client** (opens the dialog). Nothing is sent without the dialog.
- `ServiceBoardCard` (B): in the Waiting for documents column, a muted caption "Asked 3 Feb" from `documentsAskedOn`, or "Not asked yet".
- `ContactFormSheet` (B): a third `Checkbox` in the roles fieldset, **Sends documents**, hint in `role="status"` "Asked for documents for service work. When nobody is marked, the main contact is asked." Same rules as the billing flag (needs a company and `ACCOUNTS.view`; changing the company unticks it).
- `ContactRoleBadges` (B): "Documents" as `Badge variant="outline"`, no colour.
- `lib/permission-modules.ts` (B): `CLIENT_SERVICES` hint gains "Send asks clients for documents by email".

shadcn primitives: none to install (`dialog`, `alert-dialog`, `textarea`, `checkbox`, `button-group`, `badge`, `alert`, `skeleton`, `combobox` are installed).

### 6.4 States and access

- Settings > Reminders: existing loading, error and empty states; empty for a service subject "No reminders. Nobody is reminded about service work due." Without configure: read-only lines, no Change, switches disabled.
- Work sheet section: part of the sheet's skeleton and error state; mutation errors inline in the dialog (field errors under fields; 409 above the footer; 412 "Someone changed this. Reload" with **Reload**).
- `PermissionGate` (presentation only; the server decides): rule actions and the documents dialog (`REMINDERS.configure`); Ask, Ask again, Send again (`actions.ask` / `actions.askAgain` / `actions.sendAgain`); Stop (`actions.stop`).
- Phones: dialogs full width, the textarea at least 6 rows, every button 44 px; the toast action is a 44 px target.

## 7. Tests

Lean testing (developer decision): backend-api and frontend-ui write pure unit specs with their code; no `test-writer` run; DB and e2e tests go to the combined test pass. The orchestrator verifies with rolled-back scenario runs on the local dev DB.

**Unit specs, Part A**

- `reminders/reminder-plan.spec.ts`: a rule with `serviceIds` plans only for its services; empty plans for all; `SERVICE` group family merges due and overdue into one key; planning twice inserts nothing; `fireTimes` for `SERVICE_DUE` [−7, −3, 0] and `SERVICE_OVERDUE` [1, 3, 7] with days off (later days wait and merge; the due day stays); nothing past day 30; follow-up, quotation and payment results unchanged.
- `reminders/reminder-rules.spec.ts`: `serviceIds` on a non-service subject → 400; unknown service id → 400; 21 ids → 400 (DTO); day ranges and messages per subject; `DAILY` with `ADMINS` on a service subject → 400 (and allowed on payment subjects); same reminder compares `serviceIds` as a set.
- `client-services/service-reminders.resolver.spec.ts` (fakes): open set (four open statuses; not Done, Skipped, paused or ended service, inactive or archived account; the ±31-day window in `openIds`); recipients per role (no manager → none; admins from `moduleAdminIds`); check order of 5.4: Done → `SUBJECT_CLOSED`, paused service → `SUBJECT_CLOSED`, archived account → `RECORD_ARCHIVED`, changed due date → `STALE`, reassigned → `STALE`, manager changed → `STALE`, Sales recipient on someone else's work → `NO_ACCESS`, yesterday's event → `LATE`.
- `client-services/service-reminder-text.spec.ts`: lines for assignee, manager (assignee name first, "(inactive)"), hidden client name; titles for one and several, due soon, today, late, mixed; links (one → `?work=`, several → `?due=OVERDUE` / `NEXT_7_DAYS` / `NEXT_30_DAYS`); "waiting for documents".
- `users/users.service.spec.ts`: `moduleAdminIds` for `CLIENT_SERVICES` (Company view only, Super Admin included, inactive excluded); `billingAdminIds` unchanged.
- Guard metadata: the rule routes unchanged.

**Unit specs, Part B**

- `client-services/document-requests.service.spec.ts` (mocks): ask refusals in 4.4 order; ask moves the work and replaces an open request in one transaction; "already emailed today" from the history port; first email steps of 5.13 for each `mailOutcome` (NOT_SENT allows Send again; UNKNOWN never resends); mail off saves the request; move out of Waiting closes the request; stop closes it; work with a request counts as touched.
- `client-services/document-request.resolver.spec.ts` (fakes): open set; recipients (documents contacts, primary fallback, cap 10, billing contacts never); check order of 5.11, including `NO_DOCUMENT` when the first email did not go out.
- `client-services/document-request-text.spec.ts` and `mail/templates/document-request.template.spec.ts`: first email for one and several recipients; reminder for one and several requests; send-by line only when set; HTML escaped, line breaks kept, no URL added; reply-to choice.
- `client-services/document-email-rows.spec.ts`: rows from the request and events, notes per skip reason, no names.
- `reminders/reminder-dispatcher-contact.spec.ts` additions: a `DOCUMENT_REQUEST` contact event goes through the client channel with the documents template; the one-a-day check uses the request link, not `billingCycleId`; payment contact events unchanged.
- `reminders/reminder-rules-client-schedule.spec.ts` additions: a second documents schedule → 409; the documents schedule with a staff role → 400; `CLIENT_DOCUMENT_CONTACTS` on `PAYMENT_DUE` → 400; the payment schedule and the documents schedule can both exist.
- DTO specs: `AskForDocumentsDto` (empty after trim, 1001 characters, bad date); contacts `isDocumentsContact`.
- Guard metadata: the three new routes carry exactly the guards of 4.1.

**Rolled-back dev DB run (orchestrator)**

- Part A guards per built-in role: `GET /reminder-rules?subject=SERVICE_DUE` 200 for Super Admin, Admin, Manager, 403 for Sales and Service staff; creating a service rule 403 for Manager.
- Part A invariants: migration CHECKs (`_day_list_timing`, `_service_offsets`, `_service_filter`, `ReminderEvent_one_subject`); four default rules once per company; on a client with work due in 3 days, the planner creates the assignee's events and none for passed moments; marking the work Done skips them (`SUBJECT_CLOSED`); reassigning moves future events to the new person; changing the due date re-plans; pausing the service skips; ending the service deletes untouched work and its events (cascade); a rule with **Only for** VAT plans nothing for bookkeeping; planning twice inserts nothing; row counts unchanged after rollback.
- Part B guards: ask 201 for Admin, Manager on team work, Sales on own work (after Q11's migration); Sales on someone else's work → 404; a custom role with `edit` and no `send` → 403; stop 200 with `edit`.
- Part B invariants: the CHECKs and both partial unique indexes; asking twice the same day → 409; moving the work to In progress closes the request and the pending reminders are skipped at send time; a work with a request survives ending its service; the default documents schedule present once; with SMTP unset the request is saved with `MAIL_OFF` and follow-ups are skipped `NO_DOCUMENT`.

**Deferred to the combined test pass**: every new route per built-in role and scope with real users; other-tenant ids; two servers dispatching; a crash between send and the `SENT` write (client and first email); real SMTP to a client address and the reply landing in the assignee's mailbox; a daylight-saving change; volume (a few hundred open pieces of work in every-day mode); `test:db` and e2e for the new suites.

**Manual test** (build-plan 25: "`SERVICE_DUE` / `SERVICE_OVERDUE` with escalation per rules; document-request reminder to client"). Tip: set the send time two minutes ahead; use a Sales user as the person doing the work; put your own address on the client's contact.

Part A:

1. Settings > Reminders shows **Service work due** ("7 and 3 days before, and on the due day, at 8:30 AM · in the app and by email · to the person doing the work") and **Service work overdue** (three reminders: the person on 1, 3 and 7 days late; their manager on day 3; admins on day 7). As Manager the page is read-only; as Sales there is no Reminders tab.
2. Give a Sales user (with a reporting manager) a piece of work due today. Change **Service work due**'s time to two minutes ahead: the Sales user gets one bell message and one email "VAT return filing for Acme Trading is due today"; the link opens the work's sheet.
3. Give the same person two more pieces of work due today: the next moment brings one message "3 pieces of work due today".
4. Change a piece of work's due date to 3 days ago (Change due date): with the overdue rules' time two minutes ahead, the person and their manager get "3 days late"; the manager's line starts with the person's name.
5. Mark the work Done before a reminder's time: nothing arrives.
6. Reassign a piece of work to another salesperson: the next reminder goes to the new person, not the old one.
7. Pause the service: no reminders for its open work. Resume: they come back from the next moment.
8. Add a rule **Only for** VAT return filing on Service work due: only VAT work gets it.
9. Switch **Service work overdue** for the person to **Every day** from 1 day late: one message per working day; trying **Every day** with Admins is refused with the plain message.
10. Restart the server twice before a reminder's time: it arrives once.
11. Without SMTP: bell messages still arrive; emails are skipped.

Part B (after A is accepted):

12. On the client's company, open a contact and tick **Sends documents** (the contact list shows the "Documents" badge).
13. As the Sales user, open a piece of work and press **Ask the client for documents**: the dialog says who it goes to; write what you need, pick a send-by date, press **Send**. The work moves to Waiting for documents; the contact gets one email with your words, replying goes to you; the sheet shows "Asked on … by …" and **Emails to the client** lists "Request for documents · sent · 1 contact".
14. Press **Ask again** the same day: refused ("already emailed today").
15. Set the documents schedule's **Send at** two minutes ahead and its first day to 1, then wait a day (or use a request made yesterday in a rolled-back setup): the reminder arrives once that day, quoting the asked date and the message.
16. Move the work to In progress: the request closes and the planned reminders show "Work moved on before the reminder".
17. Drag another piece of work to Waiting for documents: nothing is emailed; a toast offers **Ask the client**.
18. Untick **Sends documents** everywhere: the dialog says it goes to the main contact. Remove the main contact's email: **Send** is disabled with the plain message.
19. Without SMTP: the request is saved, the sheet says the client was not emailed, and **Send again** works once SMTP is set.
20. Press **Stop reminders**: the work stays waiting; no more reminders.
21. A phone at 390 px: the ask dialog, the work sheet's documents section, the documents schedule dialog, the contact form checkbox.

## 8. Work split

Part A first (smaller and safer: nothing leaves the firm), then Part B after the developer has seen A. Feature 24 is still `[~]` until the developer's browser test; per `CLAUDE.md`, building 25 waits for that test (see section 9, "Not decided here").

**Part A**

1. `db-schema`: migrations 3.1 and 3.2 (enums, `ReminderEvent.serviceCycleId`, `ReminderRule.serviceIds`, CHECKs, default rules), `schema.prisma`, `seedReminderRules`; apply with `migrate deploy`; CHECK checks in a rolled-back run; `migrate diff`.
2. Then in parallel (sections 3 to 6 are complete for the recommended answers):
   - `backend-api`: engine changes of 5.9 (Part A list) with their specs; `UsersService.moduleAdminIds`; the two service resolvers and texts in `client-services/`; module imports; audit allow list.
   - `frontend-ui`: types; `lib/reminders.ts`; `ReminderDaysField`, `ReminderRuleDialog`, `ReminderRuleRow`, `RemindersManagement`; `ServiceFilterField`; the bell kinds; `/services?due=` if missing.
3. Orchestrator: typecheck, lint, build, unit tests; the rolled-back DB run; the developer's manual test 1 to 11.
4. `invariant-reviewer` on the diff (focus: 5.4 order, scope at send time, the service filter, group family, no PII in logs).
5. `docs-keeper`: `build-plan.md`, `progress-tracker.md`, `ui-registry.md`; the orchestrator adds the agreed `CLAUDE.md` rows.

**Part B**

1. `db-schema`: migrations 3.3, 3.4 and 3.5, schema, seed; apply; checks; `migrate diff`.
2. Then in parallel:
   - `backend-api`: engine changes of 5.9 (Part B list); `ContactsService.documentContactIds` and the contact flag; the template; `DocumentRequestsService` and routes; the move-closes-request hook; touched-work change (5.12); `DocumentRequestResolver`, texts, email rows; detail and card additions; audit; specs.
   - `frontend-ui`: types; `clientServicesApi` endpoints; `AskForDocumentsDialog`, `WorkDocumentRequest`, `ClientEmailRows` (and `ClientEmailList` on top of it); `ClientReminderDialog` generalised; sheet, menu, board caption, toast; contact form and badge; permission hint.
3. Orchestrator, reviewer (focus: at most once for the first email and reminders, one a day per piece of work, recipients, wording, module boundaries), docs-keeper, as Part A.

No `test-writer` run (lean testing).

## 9. Open questions

### For the developer (plain words, each with a recommended answer)

1. **Default staff reminders.** Recommended: the person doing the work 7 days before, 3 days before and on the due day, at 8:30 in the app and by email; if late, the person on 1, 3 and 7 days late, their manager on day 3 and the admins on day 7 (all switched on). Admins can change all of it in Settings > Reminders.
2. **Who are "admins" for service work?** Recommended: everyone whose role sees all service work in the company (Client services: View, whole company), as payments use everyone who sees all billing.
3. **Keep reminding staff while work waits for the client's documents?** Recommended: yes; the deadline does not move because the client is slow, and the message says "waiting for documents". (Other choice: no staff reminders while waiting.)
4. **Paused or ended services, clients no longer active.** Recommended: no reminders at all (staff or client); their open work stays on the board.
5. **How long after the due date?** Recommended: at most 30 days late, as payments; after that the Services page's Overdue filter is the list.
6. **"Only for these services" on a reminder.** Recommended: yes, an optional list per reminder (empty = every service), so VAT and corporate tax deadlines can be reminded earlier and harder than bookkeeping.
7. **"Every day" reminders to admins.** Recommended: not allowed for service work (it could send hundreds of messages a day); every day is for the person doing the work and their manager. Payments keep today's rule.
8. **Who at the client is asked for documents?** Recommended: contacts marked with a new **Sends documents** tick on the contact form; when nobody is marked, the main contact. Billing contacts are not used. (Other choices: always the main contact, with no new tick; or a contact chosen per service.)
9. **How does a request start?** Recommended: only when someone presses **Ask the client for documents** and writes what is needed; the first email goes at once. Moving a card to Waiting for documents sends nothing by itself, but offers to ask. (Other choice: email automatically on every move to Waiting, with a fixed text and no list of what is needed.)
10. **When is the client reminded after being asked?** Recommended: 3, 7 and 14 days after asking at 9:00, switched on; never on days off, at most one email a day, never more than 30 days after asking, and it stops when the work moves on or someone presses Stop reminders. Admins can change it to other days or every working day.
11. **Who may email a client from a piece of work?** Recommended: use the "Send" right of Client services, and turn it on for the built-in Admin, Manager, Sales and Service staff roles (only where an admin has not changed those roles). An admin can turn it off per role in Settings > Roles. (Other choice: anyone who may edit the work, with no separate right.)
12. **Email wording.** Recommended: the fixed wording in 5.14 (first email and reminders), no attachment, no link, replies to the person who asked (reminders: the person doing the work), no settings screen yet. Please read and approve or edit the sentences.
13. **Show contact names in the ask dialog?** Recommended: yes, but only names the asker may already see; otherwise "2 contacts at this client".
14. **"Please send by" date.** Recommended: optional, chosen by the person asking; printed in the emails only when set. The work's own due date is never shown to the client.
15. **Asking on a day off.** Recommended: allowed (a person chose to send it); automatic reminders never go on days off.
16. **Email not set up.** Recommended: the request is saved and the work moves to Waiting, the sheet says the client was not emailed, and **Send again** works once email is set up.

### Conflicts in the docs (proposed rows for the `CLAUDE.md` table)

| Docs say | Use |
| --- | --- |
| architecture: first payment → client-services listener; reminders planner schedules `SERVICE_*`; event `service-cycle.due-changed` | Plan 25: no events; a change feed on `ServiceCycle` and `ClientService` `updatedAt` (documents: plus `DocumentRequest` and the account's `Contact`), plus the 6-hour full pass |
| db-schema `ReminderRule`: "The service/package filter and `templateKey` come with feature 25" | Plan 25: `ReminderRule.serviceIds` (service subjects only, empty = all, at most 20); no package filter; no `templateKey` (one fixed template file per client subject) |
| architecture recipient roles "Later: … `CLIENT_PRIMARY_CONTACT`"; invariant "Reminders to clients go only to contacts flagged as billing/primary contacts" | Plan 25: `CLIENT_DOCUMENT_CONTACTS` = contacts with `Contact.isDocumentsContact`, else the primary contact; billing contacts never get document requests |
| Plan 23: `ADMINS` = active users with `BILLING.view` at Company scope | Plan 25: `ADMINS` means the subject module's Company-scope viewers: `BILLING` for payment subjects, `CLIENT_SERVICES` for service subjects |
| Plan 23: `DAYS_AT_TIME` / `DAILY` are for payment subjects; one client schedule per company on `PAYMENT_DUE` | Plan 25: also `SERVICE_DUE` (days −30 to 0), `SERVICE_OVERDUE` (1 to 30) and `DOCUMENT_REQUEST` (1 to 30 days after asking); a second client schedule per company on `DOCUMENT_REQUEST`; `DAILY` not allowed with `ADMINS` on service subjects |
| db-schema `ReminderEvent` typed subject links "`serviceCycleId` comes with 25" | Plan 25: `serviceCycleId` for `SERVICE_*`, `documentRequestId` for `DOCUMENT_REQUEST`; CHECK exactly one of five links |
| architecture subject `DOCUMENT_REQUEST`; project-overview "clients can be reminded to send documents" | Plan 25: table `DocumentRequest` (one open per work); the first email is sent by staff with **Ask the client for documents** (`CLIENT_SERVICES.send`); follow-ups by the documents schedule until the work leaves Waiting for documents |
| architecture: client-facing emails use templates from `/settings/templates` | Plan 25: a fixed approved file `mail/templates/document-request.template.ts`; editable wording later |
| Plan 23: at most one client email per contact per period per day | Plan 25: documents: at most one per contact per piece of work per day, the first email included |
| Plan 24 5.3: touched work = moved, note, reference, hand-set due date, file | Plan 25: also any document request |
| Plan 24 answer: Sales `CLIENT_SERVICES` View and Edit at Own scope | Plan 25 (if Q11 is accepted): Admin, Manager, Sales and Service staff also get `CLIENT_SERVICES` Send |

### Not decided here

- Feature 24: settled 2026-12-23. The developer tested part of it in the browser, found it working, and asked for it to be marked tested and for this feature to start.
- No package outside the approved list is needed; no new environment variable.
- Progress-tracker Open decisions touching this feature stay open: "Feature 17 go-live … `SMTP_*` must be set"; "Feature 17 open items: … an email can arrive twice after a crash" (still true for staff email; client emails stay at most once); the feature 24 Part B question whether salespeople may delete their own uploads (not affected here).
- The later document-reading (OCR) and transaction-allowance features get their own plans; this plan only leaves room (a future reminder subject, and a document-type list on `DocumentRequest`).

### Answered 2026-12-23

- Questions 1 to 16: all as recommended. This includes question 11 (the built-in Admin, Manager, Sales and Service staff roles get `CLIENT_SERVICES` Send) and question 12 (the fixed email wording in 5.14 is approved as written).
- The eleven proposed rows are in the `CLAUDE.md` conflicts table as of this date.
- Feature 24 is marked tested at the developer's request, so Part A starts now. Part B still starts only after the developer has seen Part A.
