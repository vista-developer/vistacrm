# 17 Reminder Engine Core

Written 2026-12-18 against the committed tree (`a80dee5`), with features 15 and 16 as built. Where docs lag, the code is right. Section 9 has the questions for the developer; the plan is written with each recommended answer and says where an answer would change it.

## 1. Goal

Staff are reminded about their open follow-ups without any outside tool. At 8:30 on the day a follow-up is due, the person it is assigned to gets one message in the app and by email that lists everything due that day, and what is still open from yesterday. A follow-up with a time also gives a reminder in the app 15 minutes before. A **bell in the header** shows how many are unread, opens the list, and marks them read; a new one pops up as a small message while the app is open. Under **Settings > Reminders** an admin sees these reminders as rows and can add, change, switch off or delete them. A reminder is never sent for a follow-up that was finished, cancelled, moved or given to someone else, or to someone who can no longer see it.

## 2. Scope

**In**

- `ReminderRule`, `ReminderEvent` and `Notification` tables; default rules for follow-ups.
- The engine in `server/src/reminders/`: rule CRUD, resolver registry, planner, dispatcher, `InAppChannel`, `EmailChannel` through `MailService`, send-time checks, retries.
- One subject: `FOLLOW_UP_DUE`, `OPEN` follow-ups only. Its resolver lives in `follow-ups/`.
- `server/src/notifications/`: read, count, mark read, mark all read for the signed-in person.
- `/settings/reminders` and the header bell with its list.
- `enableShutdownHooks()` in `main.ts`, so the job timers stop cleanly (the open nit from feature 16).

**Out**

- Other subjects: quotations (19), payments (23), services and document requests (25). Their enum values, recipient roles (`OWNER`, `ADMINS`, client contacts), the service and package filter, and `templateKey` come with them.
- Reminders to clients and `/settings/templates`.
- Notifications that are not reminders: "you were given a lead", a deal moved by someone else (question 8).
- Live push over Socket.IO, browser or phone push, WhatsApp, SMS.
- A full `/notifications` page, deleting notifications, per-person reminder preferences, quiet hours.
- Redis and BullMQ (question 1). Removing old events and notifications (28).
- Dashboard figures (26).

## 3. Prisma changes

```prisma
enum ReminderSubject       { FOLLOW_UP_DUE }        // later features add values
enum ReminderTiming        { DAY_AT_TIME BEFORE_TIME }
enum ReminderChannel       { IN_APP EMAIL }
enum ReminderRecipientRole { ASSIGNEE REPORTING_MANAGER }
enum ReminderEventStatus   { PENDING SENT SKIPPED FAILED }
enum ReminderSkipReason {
  SUBJECT_CLOSED     // no longer open, or gone
  STALE              // date, person or rule changed since it was planned
  RECORD_ARCHIVED
  RULE_CHANGED
  RECIPIENT_INACTIVE
  NO_ACCESS          // the person can no longer see it
  LATE               // the moment has passed (server was down)
  MAIL_OFF           // SMTP not configured
}
enum NotificationKind { FOLLOW_UP_DUE }
// AuditEntity: add REMINDER_RULE

model ReminderRule {
  id             String                  @id @default(uuid()) @db.Uuid
  companyId      String                  @db.Uuid
  subject        ReminderSubject
  timing         ReminderTiming
  // DAY_AT_TIME: the due day plus offsetDays (negative = before), at sendTime in company time.
  offsetDays     Int?
  sendTime       String?                 // "HH:mm"
  // BEFORE_TIME: minutes before the subject's own time; subjects without a time are not reminded.
  minutesBefore  Int?
  channels       ReminderChannel[]
  recipientRoles ReminderRecipientRole[]
  // DAY_AT_TIME only: one message per person for everything that fires at the same moment.
  grouped        Boolean                 @default(false)
  isActive       Boolean                 @default(true)
  // Raised by every change; plannedVersion is the version the planner has fully applied.
  version        Int                     @default(1)
  plannedVersion Int                     @default(0)
  createdById    String?                 @db.Uuid // null: a default rule
  createdAt      DateTime                @default(now()) @db.Timestamptz(3)
  updatedAt      DateTime                @updatedAt @db.Timestamptz(3)

  company   Company         @relation(fields: [companyId], references: [id], onDelete: Restrict)
  createdBy User?           @relation("ReminderRuleCreator", fields: [createdById], references: [id], onDelete: Restrict)
  events    ReminderEvent[]

  @@index([companyId, subject])
}

model ReminderEvent {
  id            String               @id @default(uuid()) @db.Uuid
  companyId     String               @db.Uuid
  ruleId        String?              @db.Uuid // null after the rule was deleted
  ruleVersion   Int
  subject       ReminderSubject
  // Typed subject links, exactly one (CHECK). Later features add quotationId, billingCycleId, serviceCycleId.
  followUpId    String?              @db.Uuid
  recipientId   String               @db.Uuid
  channel       ReminderChannel
  fireAt        DateTime             @db.Timestamptz(3)
  status        ReminderEventStatus  @default(PENDING)
  attempts      Int                  @default(0)
  // When the dispatcher may take it next: fireAt at first, then lease and back-off.
  nextAttemptAt DateTime             @db.Timestamptz(3)
  // Grouped rules: recipient + channel + subject + fireAt. Null for single reminders.
  groupKey      String?
  dedupeKey     String               @unique
  skipReason    ReminderSkipReason?
  lastError     String?              // a short code or described error, never an address or name
  sentAt        DateTime?            @db.Timestamptz(3)
  createdAt     DateTime             @default(now()) @db.Timestamptz(3)
  updatedAt     DateTime             @updatedAt @db.Timestamptz(3)

  company   Company       @relation(fields: [companyId], references: [id], onDelete: Restrict)
  rule      ReminderRule? @relation(fields: [ruleId], references: [id], onDelete: SetNull)
  followUp  FollowUp?     @relation(fields: [followUpId], references: [id], onDelete: Cascade)
  recipient User          @relation("ReminderRecipient", fields: [recipientId], references: [id], onDelete: Restrict)

  @@index([followUpId, status])
  @@index([ruleId, status])
  @@index([recipientId, createdAt])
  @@index([groupKey])
}

model Notification {
  id        String           @id @default(uuid()) @db.Uuid
  companyId String           @db.Uuid
  userId    String           @db.Uuid
  kind      NotificationKind
  title     String           // max 200
  body      String           // max 1000
  link      String?          // an app path such as "/follow-ups"
  dedupeKey String
  readAt    DateTime?        @db.Timestamptz(3)
  createdAt DateTime         @default(now()) @db.Timestamptz(3)

  company Company @relation(fields: [companyId], references: [id], onDelete: Restrict)
  user    User    @relation("NotificationUser", fields: [userId], references: [id], onDelete: Restrict)

  @@unique([userId, dedupeKey])
  @@index([userId, createdAt])
}

// FollowUp: add  reminderEvents ReminderEvent[]  and  @@index([updatedAt])  (the planner's change feed, 5.3)
// User: add the three back-relations. Company: add reminderRules, reminderEvents, notifications.
```

`ReminderEvent.followUpId` is `Cascade` on purpose: follow-ups can be deleted (`TASKS.delete`, and a lead back to New deletes its plan steps, plan 15 5.5), and their events mean nothing afterwards. Every other new foreign key is `Restrict` or `SetNull` as shown.

One hand-written migration, `20261218090000_add_reminders_and_notifications`, applied with `migrate deploy`. Never `migrate reset` or `db push`. Raw SQL after the tables:

```sql
ALTER TABLE "ReminderRule"
  ADD CONSTRAINT "ReminderRule_timing" CHECK (
    CASE "timing"
      -- IS NOT NULL is needed: a CHECK that evaluates to NULL passes.
      WHEN 'DAY_AT_TIME' THEN "offsetDays" IS NOT NULL AND "offsetDays" BETWEEN -30 AND 30
        AND "sendTime" IS NOT NULL AND "sendTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "minutesBefore" IS NULL
      ELSE "offsetDays" IS NULL AND "sendTime" IS NULL
        AND "minutesBefore" IS NOT NULL AND "minutesBefore" BETWEEN 5 AND 1440 AND NOT "grouped"
    END),
  ADD CONSTRAINT "ReminderRule_lists" CHECK (
    cardinality("channels") >= 1 AND cardinality("recipientRoles") >= 1),
  ADD CONSTRAINT "ReminderRule_version" CHECK (
    "version" >= 1 AND "plannedVersion" BETWEEN 0 AND "version");

ALTER TABLE "ReminderEvent"
  ADD CONSTRAINT "ReminderEvent_one_subject" CHECK (num_nonnulls("followUpId") = 1),
  ADD CONSTRAINT "ReminderEvent_skip" CHECK (("status" = 'SKIPPED') = ("skipReason" IS NOT NULL)),
  ADD CONSTRAINT "ReminderEvent_sent" CHECK (("status" = 'SENT') = ("sentAt" IS NOT NULL)),
  ADD CONSTRAINT "ReminderEvent_attempts" CHECK ("attempts" >= 0);
-- What the dispatcher polls.
CREATE INDEX "ReminderEvent_due" ON "ReminderEvent"("nextAttemptAt") WHERE "status" = 'PENDING';

ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_title" CHECK (btrim("title") <> '' AND char_length("title") <= 200),
  ADD CONSTRAINT "Notification_body" CHECK (char_length("body") <= 1000),
  ADD CONSTRAINT "Notification_link" CHECK ("link" IS NULL OR ("link" LIKE '/%' AND "link" NOT LIKE '//%'));
CREATE INDEX "Notification_unread" ON "Notification"("userId") WHERE "readAt" IS NULL;
```

`ALTER TYPE "AuditEntity" ADD VALUE 'REMINDER_RULE'` goes in the same file; nothing in it uses the value. `db-schema` then checks that `migrate diff` shows only the known raw constraints and indexes.

**Default rules** (question 2), inserted by the migration for every existing company and by `runSeed` for a company it creates. Never again afterwards, so deleted defaults stay deleted. `createdById` null, `version` 1, `plannedVersion` 0, so the planner applies them on its first run.

| # | Timing | When | Channels | To | Grouped | Active |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `DAY_AT_TIME` | offset 0, 08:30 | In-app, Email | Assignee | yes | yes |
| 2 | `BEFORE_TIME` | 15 minutes | In-app | Assignee | no | yes |
| 3 | `DAY_AT_TIME` | offset 1, 08:30 | In-app, Email | Assignee | yes | yes |
| 4 | `DAY_AT_TIME` | offset 2, 08:30 | In-app | Reporting manager | yes | **no** |

No role changes: `REMINDERS` already exists, seeded Admin `V C E D Cf`, Manager `V`, Sales and Service staff none. No dev seed: the manual test uses real follow-ups.

## 4. API contract

Ids are v4 UUIDs, lower-cased. Fixed paths come before `:id`.

| Route | Permission | Request | `data` |
| --- | --- | --- | --- |
| `GET /reminder-rules` | `REMINDERS`, view | `ListReminderRulesDto` | `Paginated<ReminderRuleItem>` |
| `POST /reminder-rules` (201) | `REMINDERS`, configure | `CreateReminderRuleDto` | `ReminderRuleItem` |
| `PATCH /reminder-rules/:id` | `REMINDERS`, configure | `UpdateReminderRuleDto` | `ReminderRuleItem` |
| `DELETE /reminder-rules/:id` (200) | `REMINDERS`, configure | `VersionDto` | `{ id: string }` |
| `GET /notifications` | `@AuthenticatedOnly()` | `ListNotificationsDto` | `Paginated<NotificationItem>` |
| `GET /notifications/unread-count` | `@AuthenticatedOnly()` | none | `UnreadNotifications` |
| `POST /notifications/read-all` (200) | `@AuthenticatedOnly()` | `EmptyBodyDto` | `{ count: number }` |
| `POST /notifications/:id/read` (200) | `@AuthenticatedOnly()` | `EmptyBodyDto` | `NotificationItem` |

Notifications are always the caller's own (`userId = user.id`, `companyId = user.companyId`); there is no scope beyond that and no permission row. Rules use `configure` for every write, like lead sources and tags use `LEADS.configure`.

**DTOs**

| DTO | Field | Rules |
| --- | --- | --- |
| `ListReminderRulesDto` | `subject` | optional, `IsEnum(ReminderSubject)` |
| | `page`, `limit` | optional, `IsInt`; `page` `Min(1)` default 1; `limit` 1 to 50, default 50 |
| `CreateReminderRuleDto` | `subject` | `IsEnum(ReminderSubject)` |
| | `timing` | `IsEnum(ReminderTiming)` |
| | `offsetDays` | `ValidateIf(timing = DAY_AT_TIME)`, `IsInt`, `Min(-30)`, `Max(30)` |
| | `sendTime` | `ValidateIf(timing = DAY_AT_TIME)`, `Matches(/^([01]\d\|2[0-3]):[0-5]\d$/)` |
| | `minutesBefore` | `ValidateIf(timing = BEFORE_TIME)`, `IsInt`, `IsIn(REMINDER_MINUTES_BEFORE = [5, 10, 15, 30, 60, 120])` |
| | `channels` | `IsArray`, `ArrayNotEmpty`, `ArrayUnique`, each `IsEnum(ReminderChannel)` |
| | `recipientRoles` | `IsArray`, `ArrayNotEmpty`, `ArrayUnique`, each `IsEnum(ReminderRecipientRole)` |
| | `grouped` | `IsBoolean` |
| | `isActive` | optional, `IsBoolean`, default true |
| `UpdateReminderRuleDto` | `timing`, `offsetDays`, `sendTime`, `minutesBefore`, `channels`, `recipientRoles`, `grouped`, `isActive` | as above, all optional. The subject never changes |
| | `version` | `IsInt`, `Min(1)`, required: the version last read |
| `VersionDto` | `version` | as above |
| `ListNotificationsDto` | `page` | optional, `IsInt`, `Min(1)`, default 1 |
| | `limit` | optional, `IsInt`, 1 to 50, default 20 |

Checks in the service, as `fieldError` 400s. On update they run on the merged rule:

- A field of the other timing is sent: 400 on that field, "Not used for this kind of reminder".
- The subject has no time of its own and `timing` is `BEFORE_TIME`: 400 on `timing`. (`FOLLOW_UP_DUE` allows both; later date-only subjects will not.)
- A role the subject does not support (the resolver's `recipientRoles`): 400 on `recipientRoles`, "This reminder can't go to that person".
- `grouped` with `BEFORE_TIME`: 400 on `grouped`.

**Types** (mirrored in `client/src/types/index.ts`)

```ts
type ReminderRuleItem = {
  id: string;
  subject: ReminderSubject;
  timing: ReminderTiming;
  offsetDays: number | null;
  sendTime: string | null;      // "HH:mm", company time
  minutesBefore: number | null;
  channels: ReminderChannel[];
  recipientRoles: ReminderRecipientRole[];
  grouped: boolean;
  isActive: boolean;
  isDefault: boolean;           // createdById is null
  version: number;
  updatedAt: string;
  actions: { edit: boolean; delete: boolean }; // both = REMINDERS.configure
};

type NotificationItem = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};

type UnreadNotifications = {
  count: number;
  /** The newest unread one, for the pop-up message (6.4). */
  latest: Pick<NotificationItem, 'id' | 'title' | 'link' | 'createdAt'> | null;
};
```

Order: rules by subject, then timing (`BEFORE_TIME` first), then `offsetDays`, `sendTime`, `minutesBefore`, `id`. Notifications newest first, then `id`. `dedupeKey`, `groupKey` and event rows are never returned.

**Errors**

| Case | Answer |
| --- | --- |
| No permission on the route | 403, the standard message |
| Rule missing or in another tenant | 404 "Reminder not found" |
| Notification missing, another person's or another tenant's | 404 "Notification not found". One message for all |
| `version` differs from the stored one | 409 "This reminder was just changed. Reload and try again" |
| More than `REMINDER_RULES_PER_SUBJECT_MAX` (10) rules for the subject | 409 "A subject can have up to 10 reminders" |
| Another rule with the same subject, timing, day, time or minutes, roles and channels | 409 "The same reminder already exists" |
| Second deadlock, P2002, P2003 | 409 "This reminder was just changed. Reload and try again" |
| Marking read one that is already read | 200, unchanged (idempotent) |

## 5. Service rules

### 5.1 Pieces and where they live

| Piece | Module | Job |
| --- | --- | --- |
| `ReminderRulesService`, controller, DTOs | `reminders/` | Rule CRUD, audit |
| `ReminderRegistry` | `reminders/` | Holds one resolver per subject. A second registration of a subject throws at start |
| `ReminderResolver` interface | `reminders/reminder.types.ts` | 5.2 |
| `reminder-plan.ts` | `reminders/` | Pure functions: fire times, desired events, keys, the diff (5.3) |
| `ReminderPlannerService` | `reminders/` | Writes events (5.3) |
| `ReminderDispatcherService` | `reminders/` | The job: plans, then sends (5.4) |
| `NotificationChannel` interface, token `NOTIFICATION_CHANNELS` | `reminders/channels/` | `send(message, recipient): Promise<void>`. `InAppChannel`, `EmailChannel` |
| `NotificationsService`, controller | `notifications/` | The only reader and writer of `Notification` |
| `FollowUpReminderResolver` | `follow-ups/follow-up-reminders.resolver.ts` | The `FOLLOW_UP_DUE` resolver, registered in `onModuleInit` |
| `reminderEmail(...)` | `mail/templates/reminder.template.ts` | Plain text and escaped HTML from a `ReminderMessage` |
| `UsersService.recipientFor(companyId, userId)` | `users/` | `{ id, name, email, isActive, access }` or null. `access` is built with the same code as `loadAuthUser` (move the shared part to `common/authorization/load-access.ts`), so a recipient is checked exactly like a signed-in person |

`FollowUpsModule` imports `RemindersModule` (which exports only `ReminderRegistry`). `RemindersModule` imports Prisma, Mail, Notifications, Settings, Users and Audit, and never follow-ups. So the reminders module never reads `FollowUp`; only the resolver does. A new subject is one enum value and one resolver class in its own module (extensibility rule 2).

### 5.2 The resolver

```ts
interface ReminderResolver {
  readonly subject: ReminderSubject;
  readonly recipientRoles: readonly ReminderRecipientRole[]; // FOLLOW_UP_DUE: ASSIGNEE, REPORTING_MANAGER
  readonly hasOwnTime: boolean;                              // FOLLOW_UP_DUE: true (BEFORE_TIME allowed)
  /** Ids changed at or after `since`, oldest first, for the change feed. */
  changedSince(since: Date, after: string | null, limit: number): Promise<{ id: string; changedAt: Date }[]>;
  /** All ids that may need reminders now, paged by id, for a full replan. */
  openIds(companyId: string, after: string | null, limit: number): Promise<string[]>;
  /** What planning needs, or null when nothing should be reminded. */
  planFacts(id: string): Promise<PlanFacts | null>;
  /** Send-time check for one recipient; never throws for an expected "no". */
  check(event: EventRef, recipient: Recipient, now: Date): Promise<CheckResult>;
  /** One message for one or more checked items of the same recipient and channel. */
  render(items: CheckedItem[], recipient: Recipient, channel: ReminderChannel): ReminderMessage;
}

type PlanFacts = {
  companyId: string;
  timeZone: string;
  dueAt: Date;
  hasTime: boolean;                       // FOLLOW_UP_DUE: !allDay
  recipients: Partial<Record<ReminderRecipientRole, string>>;
};
type CheckResult = { ok: true; item: CheckedItem } | { ok: false; reason: ReminderSkipReason };
type ReminderMessage = { title: string; lines: string[]; link: string; more: number };
```

**`FOLLOW_UP_DUE` facts.** `planFacts` returns null unless the follow-up is `OPEN`. `WAITING` plan steps are not reminded; they are planned the moment they become `OPEN` (that write bumps `updatedAt`). Archived records still get planned, so an unarchive before the reminder still sends; the check skips them while archived. Recipients: `ASSIGNEE` is `assigneeId`; `REPORTING_MANAGER` is the assignee's `reportingManagerId`, if any.

### 5.3 Planning

**Fire time** (pure, `reminder-plan.ts`, company time zone from `Company.timezone`, helpers from `common/company-time.ts`):

| Timing | Fire time |
| --- | --- |
| `DAY_AT_TIME` | `day = companyDay(dueAt) + offsetDays`. If `offsetDays > 0` and `day` is a day off, move on to the next day that is not (question 6). Then `zonedToInstant(day, sendTime)` |
| `BEFORE_TIME` | Only when `hasTime`: `dueAt - minutesBefore`. All-day follow-ups get none |

Days off are the `daysOff` of the `FOLLOW_UP_PLAN` setting, read through `SettingsService` (no row: Saturday and Sunday). An all-day follow-up's company day is its date (it is stored as 23:59 company time).

**Desired events** for one subject: for each active rule of the subject, each role in the rule, each distinct active-or-not recipient id the facts give for that role, and each channel: one event, unless its fire time is before `now - REMINDER_PLAN_GRACE_MS` (5 minutes). A follow-up added at 10:00 for today therefore gets no 8:30 message, but does get "15 minutes before" and the next morning's one.

**Keys.**

- `dedupeKey = <subject>:<subjectId>:<ruleId>:v<ruleVersion>:<recipientId>:<channel>:<fireAt ISO>`.
- `groupKey` (grouped rules only) `= <subject>:<recipientId>:<channel>:<fireAt ISO>`. Rules 1 and 3 fire at the same 8:30, so one person gets one morning message with both "due today" and "still open".

**Writing them**, `ReminderPlannerService.planSubject(subject, id)`, one transaction with `DEFAULT_TX_OPTIONS`:

1. `pg_advisory_xact_lock(hashtext('reminders:' || subject || ':' || id))`, so two planners for one subject never interleave.
2. Read the `PENDING` events of the subject.
3. Delete those with `attempts = 0` whose key is not desired. Those with `attempts > 0` (taken by the dispatcher) are left; the send-time check skips them if they are no longer right.
4. Insert the desired ones with `createMany({ skipDuplicates: true })`. A key that exists in any status (also `SENT`) is never inserted twice.

So planning twice gives nothing new, a moved follow-up loses its old pending reminders and gets new ones, and a reminder already sent is never sent again for the same moment.

**When it runs.** No domain events (5.7). Each run of the job (5.4) starts with planning:

| Source | What |
| --- | --- |
| **Change feed** | `resolver.changedSince(watermark - REMINDER_FEED_OVERLAP_MS)`, 10 minutes of overlap, in pages of 200, then `planSubject` for each. The watermark is in memory and moves to the newest `changedAt` seen. Every follow-up write goes through the Prisma client, which sets `updatedAt` (checked: create, edit, finish, cancel, reopen, plan start, stop and spacing, convert, undo, reassign, handover). Deletes cascade |
| **Rule changes** | Rules with `plannedVersion < version`: for every company subject id from `openIds`, plan that rule only (same lock and diff, limited to the rule), then set `plannedVersion = version` where `version` is still the same. Crash-safe: an unfinished pass runs again |
| **Start** | On start the watermark is empty, so the first run is a full pass over `openIds` for all subjects. Nothing changed while the server was down is missed |

A change shows in the plan within one run (at most a minute).

**Rule writes** (`ReminderRulesService`), one transaction, one retry on deadlock, audit inside:

1. Lock the rule `FOR UPDATE`, compare `version`: 409.
2. Write the change with `version + 1`.
3. Delete its `PENDING` events with `attempts = 0`. `SENT`, `SKIPPED`, `FAILED` and taken events are not touched.
4. Audit.

The next run plans the rule again from the current follow-ups. Delete does steps 1, 3 and 4 and removes the row; its remaining events keep their history with `ruleId` null. Switching a rule off is an ordinary change: nothing is planned for an inactive rule. Creating needs no lock beyond the per-company advisory lock for the count and duplicate checks.

### 5.4 Sending: `ReminderDispatcherService`

A plain timer, like `FileCleanupService`: first run `REMINDER_FIRST_RUN_MS` (15 s) after start, then every `REMINDER_POLL_INTERVAL_MS` (60 s); not awaited, `unref`, one run at a time, stopped on shutdown, never started in tests. Each run: plan (5.3), then send.

**Taking events.** One short transaction: `SELECT … FROM "ReminderEvent" WHERE status = 'PENDING' AND "nextAttemptAt" <= now() ORDER BY "fireAt" LIMIT REMINDER_BATCH (100) FOR UPDATE SKIP LOCKED`, plus every other `PENDING` event with the same `groupKey` (also `SKIP LOCKED`), so a group is sent whole. Set `attempts + 1` and `nextAttemptAt = now + REMINDER_LEASE_MS` (5 minutes). Commit. Nothing is sent while a row is locked. Two servers or a slow run never take the same event.

**Checking each event** at send time, in this order; the first "no" marks it `SKIPPED` with that reason:

1. Its rule exists, is active, and `rule.version = event.ruleVersion`: else `RULE_CHANGED`.
2. `UsersService.recipientFor`: missing or another company is `NO_ACCESS`; `isActive` false is `RECIPIENT_INACTIVE`.
3. `resolver.check`, for `FOLLOW_UP_DUE`:
   - Follow-up gone or not `OPEN`: `SUBJECT_CLOSED`.
   - The fire time worked out again from today's `dueAt`, `allDay` and rule is not `event.fireAt`, or the recipient is no longer the assignee (or their reporting manager): `STALE`. The change feed has already planned the right one.
   - Its record is archived: `RECORD_ARCHIVED`.
   - The recipient fails `canSeeFollowUp(access, …)` from `follow-up-access.ts` (`TASKS.view` and the assignee in their TASKS scope, or the record visible to them): `NO_ACCESS`.
   - `BEFORE_TIME` and now is at or after `dueAt`; `DAY_AT_TIME` and now is no longer the company day of `fireAt`: `LATE`.
4. `EMAIL` and `MailService.isConfigured()` is false: `MAIL_OFF`. In development the event is logged by id only.

**Sending.** The events that pass are sent per `groupKey` (or alone): `resolver.render(items, recipient, channel)`, then the channel.

- **In-app:** `NotificationsService.create({ userId, kind, title, body, link, dedupeKey })` with `ON CONFLICT ("userId", "dedupeKey") DO NOTHING`. `dedupeKey` is the `groupKey`, or the event's own key. A retry can never make a second notification.
- **Email:** `MailService.send` to the recipient's login email, with `reminderEmail(message, recipient.name)` and the link as `CLIENT_URL + link`. Wrapped in try/catch.

**After sending**, each event is updated only `WHERE id = ? AND status = 'PENDING' AND attempts = <taken attempts>`, so a late answer never overwrites a newer take:

| Result | Write |
| --- | --- |
| Sent | `SENT`, `sentAt` |
| Check said no | `SKIPPED`, `skipReason` |
| Channel threw, `attempts < REMINDER_MAX_ATTEMPTS` (5) | stays `PENDING`, `nextAttemptAt = now + min(1 min × 2^(attempts-1), 1 h)`, `lastError` |
| Channel threw, last attempt | `FAILED`, `lastError` |

One failure never stops the rest of the run. In-app is at most once per key. Email is at least once: if the server stops between the mail server's answer and the `SENT` write, that one email can go twice. This is accepted.

**Logs** carry counts, ids, subjects, channels and reasons only: `[reminders:dispatch] sent=4 skipped=1 failed=0`. Never a title, record name, email address or message text. `lastError` comes from `describeMailError` / `describeError`, which leave addresses out.

### 5.5 What the messages say

Rendered by the resolver at send time, for that recipient, so they only ever name what the recipient may see at that moment.

- **An item line:** type, title (or the type's label), the record as "Lead Ahmed Khan" only when `recordVisible(access, entity, ownerId)` is true, otherwise "a record hidden from you"; and for a follow-up with a time, "2:30 PM" in company time. For a reporting manager the assignee's name comes first: "Sara: Call · Lead Ahmed Khan".
- **Grouped:** title "3 follow-ups due today", "2 follow-ups still open from yesterday", or both: "5 follow-ups: 3 due today, 2 still open". Up to `REMINDER_DIGEST_LINES` (5) lines in the app and 20 in an email, then "and 4 more". Link `/follow-ups`. For a manager: "Sara has 2 follow-ups still open", link `/follow-ups?view=DUE&assignee=<id>`.
- **Single (`BEFORE_TIME`):** title "Call at 2:30 PM", body the item line, link to the record when visible, otherwise `/follow-ups`.
- **Email:** subject = title; the lines; a button "Open Vista CRM" with the link; a footer "You get this because the reminder is set up under Settings > Reminders." No notes, no phone numbers or email addresses of customers.
- A notification keeps the words it was sent with, like an email. Opening its link checks access again, as every page does.

### 5.6 What happens when things change

| Event | Effect |
| --- | --- |
| Follow-up moved, type or time changed, all day switched | New fire times planned; old pending ones removed (change feed) |
| Given to someone else, reassigned with its record, handed over | The old person's pending ones removed, the new person's planned |
| Finished, cancelled | Pending ones removed; any already taken are skipped (`SUBJECT_CLOSED`) |
| Reopened | Planned again; fire times already past are not |
| Deleted, or plan steps deleted (lead back to New) | Events deleted with it (`Cascade`) |
| Plan steps spaced; the next step opens | Planned when it becomes `OPEN`; `WAITING` ones get nothing |
| Lead Qualified, Unqualified, Junk, converted | Plan steps cancelled (plan 15): removed. Manual ones moved to the deal keep their reminders |
| Undo conversion | Moved back; still reminded |
| Record archived | Stays planned, skipped at send time while archived (`RECORD_ARCHIVED`). Unarchived before the time: sent |
| Deal Won or Lost | Open follow-ups stay open and are still reminded |
| Person deactivated | Skipped (`RECIPIENT_INACTIVE`). Nothing goes to their manager. Handover moves the follow-ups and the new person gets them |
| Person's role loses Follow-ups view, or the record leaves their scope | Skipped, or the record is named "a record hidden from you" |
| Reporting manager changed | The old manager's pending ones are skipped (`STALE`); the new manager is planned at the follow-up's next change only. Known limit, since rule 4 is off by default |
| Rule changed, switched off, deleted | Only `PENDING` events change (5.3) |
| Company time zone | There is no screen to change it; a change would need a full replan by restart |

**After the review (2026-12-18):** every open subject is planned again every 6 hours (`REMINDER_FULL_PASS_MS`), so a change of days off reaches pending reminders within 6 hours. A grouped in-app message is keyed by the group key plus the smallest event key of the set sent, so a later part of a group (a follow-up added in the grace time, a split retry) is shown instead of dropped. Rule edits also take the company advisory lock and lock the rule `FOR NO KEY UPDATE`; deletes `FOR UPDATE`. On shutdown a planning pass stops early and is not marked done.

### 5.7 Transactions, locks and the invariants that apply

- Rule writes: one transaction, `DEFAULT_TX_OPTIONS`, one retry on deadlock, audit inside. Lock order: company advisory lock (create only), `ReminderRule`, `ReminderEvent`.
- Planner: one short transaction per subject under its advisory lock. It never locks `FollowUp` rows, so it never waits on, or blocks, a follow-up write.
- Dispatcher: the take is one short transaction; sending is outside any transaction.

Quoted from `architecture.md`:

- "Reminder events are deduplicated by `dedupeKey` and re-validated at send time; paid or completed subjects never send."
- "Reminder and notification fan-out is idempotent through `(userId, dedupeKey)`."
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter." The dispatcher has no current user; each recipient is checked as that user (5.4).
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request."
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." The resolver and `NotificationChannel` are provider interfaces.
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." and "Controllers contain no Prisma calls and no business logic."
- "Every RTK Query mutation defines correct `invalidatesTags`."
- Code standards: "Every scheduled/BullMQ processor is idempotent and safe to run twice."; "New subjects, statuses and enums are added to the shared enum and every `switch` over them must be exhaustive (use a `never` check)."

**Why no domain events.** Events in this codebase would be emitted inside the transactions that change follow-ups, several of them owned by other modules (plan start inside `LeadsService`, conversion, ownership). An event sent before the commit can plan from data that is then rolled back; one sent after can be lost in a crash. The change feed reads only committed data, needs no change in any other module, and is safe to run twice. `@nestjs/event-emitter` stays unused until a feature needs it.

### 5.8 Audit

| Action | Entity | Payload |
| --- | --- | --- |
| `reminderrule.created` | `REMINDER_RULE` | `after`: subject, timing, offsetDays, sendTime, minutesBefore, channels, recipientRoles, grouped, isActive |
| `reminderrule.updated` | `REMINDER_RULE` | the changed fields of that list, before and after |
| `reminderrule.deleted` | `REMINDER_RULE` | `before`: the full list |

The actor is the signed-in person. Sending, skipping and reading notifications write no audit row; the event and notification rows are their own record. No title, record name or message text enters an audit row or a log. `AUDIT_FIELD_ALLOW_LIST` gains the three actions.

### 5.9 Constants (`common/constants.ts`)

`REMINDER_POLL_INTERVAL_MS = 60_000`, `REMINDER_FIRST_RUN_MS = 15_000`, `REMINDER_BATCH = 100`, `REMINDER_LEASE_MS = 300_000`, `REMINDER_MAX_ATTEMPTS = 5`, `REMINDER_RETRY_MAX_MS = 3_600_000`, `REMINDER_PLAN_GRACE_MS = 300_000`, `REMINDER_FEED_OVERLAP_MS = 600_000`, `REMINDER_FEED_PAGE = 200`, `REMINDER_RULES_PER_SUBJECT_MAX = 10`, `REMINDER_MINUTES_BEFORE = [5, 10, 15, 30, 60, 120]`, `REMINDER_DIGEST_LINES = 5`, `REMINDER_EMAIL_LINES = 20`, `NOTIFICATION_TITLE_MAX_LENGTH = 200`, `NOTIFICATION_BODY_MAX_LENGTH = 1000`.

## 6. Frontend contract

Paths are `client/src/...`. All primitives needed are installed (`popover`, `switch`, `checkbox`, `dialog`, `alert-dialog`, `badge`, `skeleton`, `dropdown-menu`, `sonner`). No `dark:` classes, no raw colours, no gradients, `components/ui` not edited.

### 6.1 RTK Query

**`store/api/remindersApi.ts`**

| Endpoint | Tags |
| --- | --- |
| `listReminderRules({ subject })` | provides `ReminderRule` `LIST` and each id |
| `createReminderRule`, `updateReminderRule`, `deleteReminderRule` | invalidate `ReminderRule` `LIST` and the id |

**`store/api/notificationsApi.ts`**

| Endpoint | Tags |
| --- | --- |
| `getUnreadNotifications` | provides `Notification` `COUNT`; polled (6.4) |
| `listNotifications({ page, limit })` | provides `Notification` `LIST`; `refetchOnMountOrArgChange: true` |
| `markNotificationRead(id)` | invalidates `Notification` `COUNT` and `LIST`; optimistic `readAt` in the cached list |
| `markAllNotificationsRead()` | invalidates `Notification` `COUNT` and `LIST` |

Both tag types already exist in `TAG_TYPES`.

### 6.2 `/settings/reminders`

- `SETTINGS_ITEMS` gains **Reminders**, `/settings/reminders`, `Notification03Icon`, `requires: { module: "REMINDERS", action: "view" }`, after Follow-ups. `PAGE_META` entry "Reminders".
- Page: `PermissionGate module="REMINDERS" action="view"` with `AccessDenied`, one `ContentSurface`, `RemindersManagement`.
- Move `SettingRow` out of `FollowUpPlanForm` to `components/common/SettingRow.tsx` (the registry asks for this once a second page needs it) and use it on both pages.

**Layout** (settings as rows, dense, few borders). One `SettingRow` per subject; today only **Follow-ups**:

- Left: "Follow-ups" and the hint "Reminders about follow-ups that are still open. Done or cancelled ones are never reminded."
- Right: the rules as a `divide-y divide-border/60` list, then a small outline **Add reminder** button with icon (configure only).

**A rule line** (`ReminderRuleRow`):

- Main text `text-sm font-medium`, from `describeRule` in `lib/reminders.ts`: "On the day at 8:30 AM", "1 day after, at 8:30 AM", "2 days before, at 9:00 AM", "15 minutes before its time".
- Muted line: "In the app and by email · to the assigned person · one message per person", or "… to their manager".
- Right: a `Switch` labelled "Reminder on: <main text>" (`aria-label`), then a menu (`ghost icon-sm`, "Actions for <main text>") with **Edit** and **Delete** (`destructive`).
- An inactive rule's text is `text-muted-foreground`.
- Without configure: no Add, Switch disabled, no menu, and one muted line under the list: "You can see these reminders. Ask an admin to change them."

Muted footnote under the rows: "Changes apply only to reminders not sent yet. Overdue reminders that fall on a day off wait for the next working day (days off are set under Follow-ups)."

**Switching** sends `PATCH { isActive, version }`, optimistic, undone on error. A 409 shows the toast "This reminder was just changed" with **Reload**.

### 6.3 `ReminderRuleDialog` (add and edit)

`Dialog`, title "Add reminder" or "Edit reminder", subtitle "Follow-ups". Fields, each with a visible label and its error under it (`role="alert"`):

1. **When** — `ChoiceButtons`: **On a set day** (default), **Before its time**. Under the second, muted: "Only for follow-ups with a time."
2. On a set day: **Day** — `OptionSelect`: 3, 2, 1 days before; On the due day (default); 1, 2, 3, 5, 7 days after. **At** — `Input type="time"`, default 08:30. A rule from the server with another offset shows it as an extra option.
   Before its time: **How long before** — `OptionSelect`: 5, 10, 15 (default), 30 minutes, 1 hour, 2 hours.
3. **Send to** — checkboxes **The assigned person** (default ticked), **Their manager**. At least one.
4. **How** — checkboxes **In the app** (default ticked), **By email**. At least one. With email ticked, muted: "Sent to their login email."
5. **One message per person** — `Switch`, on a set day only, default on. Hint: "Everything due at this time goes in one message."
6. Footer: **Cancel** and a solid blue **Save**, disabled until something changed (edit) and while saving.

Edit sends only changed fields plus `version`; changing **When** sends the fields of the new timing. A 409 closes nothing: it shows the message above the footer with **Reload**.

**`DeleteReminderRuleDialog`** (`AlertDialog`): "Delete this reminder?" / "Reminders not sent yet are cancelled. Ones already sent stay." Cancel, destructive **Delete**.

### 6.4 The bell: `components/notifications/`

| Component | Job |
| --- | --- |
| `NotificationBell` | Header button, count, popover, pop-up messages |
| `NotificationList` | The list inside the popover |
| `NotificationRow` | One notification |

**Placement.** In `AppHeader` between the title and `ThemeToggle`, on every protected page and on phones.

**Button.** `Button variant="ghost" size="icon"` with `Notification01Icon`. `aria-label` "Notifications" or "Notifications, 3 unread". When `count > 0`, a small solid `Badge` on the corner with the count, "9+" above 9 (`tabular-nums`, `aria-hidden`; the label carries it).

**Count.** `getUnreadNotifications` with `pollingInterval: 60_000` and `skipPollingIfUnfocused: true`. It also refetches on window focus.

**Pop-up message.** When a poll brings a `latest` with an id not seen before, created after the page was opened, and the popover is closed: one sonner toast with the title and **Open** (marks it read and follows the link). At most one toast per poll. Nothing on the first load, so a reload never replays old ones. Toasts are announced by sonner's live region.

**Popover.** `PopoverContent align="end"`, `w-[calc(100vw-2rem)] sm:w-96`, `p-0`.

- Header row: "Notifications" `text-sm font-semibold` and a ghost `sm` **Mark all as read**, disabled with 0 unread.
- List `max-h-[70svh] overflow-y-auto divide-y divide-border/60`, 20 per page, **Show more** at the bottom while there are more.
- Row: a button over the whole row. Unread: a small `bg-primary` dot and `font-medium` title, with sr-only "Unread". Title `text-sm`, body `text-sm text-muted-foreground line-clamp-2`, time `text-xs text-muted-foreground` ("2 hours ago"; over a week, the date in company time). Click: mark read (optimistic), close, `router.push(link)` when there is a link.
- Loading: three `Skeleton h-12`. Error: "Notifications could not be loaded" with Retry. Empty: "No notifications yet."

**Lib.** `lib/reminders.ts`: subject, timing, channel and role labels, `describeRule`, `DAY_OPTIONS`, `MINUTE_OPTIONS`. `lib/notifications.ts`: `formatNotificationTime`.

**Roles matrix** (`lib/permission-modules.ts`), `REMINDERS`: label "Reminders", hint "Reminder settings. Configure changes them; everyone gets their own reminders".

### 6.5 States

- Settings: loading, 3 `Skeleton h-11` rows; error with no data, a destructive `Alert` "Reminders could not be loaded" with Retry; error after data, the could-not-be-refreshed alert; empty, "No reminders. Nobody is reminded about follow-ups." with Add when allowed.
- Bell: as 6.4. A failed count poll shows nothing and tries again next minute.

## 7. Tests

Lean testing (developer decision): cheap pure unit specs, then the orchestrator's rolled-back run on the dev DB, then the manual test.

- `reminders/reminder-plan.spec.ts`:
  - Fire times: all-day and timed, offsets −3 to 7, 08:30 in Dubai and in a zone with daylight saving across the change.
  - `BEFORE_TIME` gives nothing for all-day ones; past fire times are not planned; days off move overdue ones only.
  - Keys are stable for the same input.
  - **Duplicate planning creates no duplicates:** the diff of a plan against its own result inserts and deletes nothing.
  - **Rule edit affects only pending events:** after a version change, pending events with `attempts = 0` are removed and new ones inserted; `SENT`, `SKIPPED`, `FAILED` and taken events are untouched.
  - A moved or reassigned follow-up swaps its pending events; a closed one gets no desired events.
- `reminders/reminder-dispatcher.spec.ts`, with a fake resolver, channels and clock:
  - **Completed subject is skipped** (`SUBJECT_CLOSED`) and nothing is sent.
  - Rule off or version changed is `RULE_CHANGED`; inactive person; `MAIL_OFF`.
  - Back-off times and `FAILED` after 5; a group is sent once with only the items that pass; one channel failing leaves the other; the guarded final write ignores a stale take.
- `follow-ups/follow-up-reminders.resolver.spec.ts`: `STALE` for a moved or reassigned follow-up; `RECORD_ARCHIVED`; `NO_ACCESS` without TASKS view and for a manager out of scope; a hidden record is "a record hidden from you"; `LATE` for both timings; the titles and lines of 5.5.
- `reminders/reminder-rules.spec.ts`: the field checks in section 4, the duplicate rule and the limit.
- `mail/templates/reminder.template.spec.ts`: HTML is escaped; the link is the only URL.
- `audit.spec.ts`: the three actions; no titles or names in payloads.

**Rolled back on the dev DB (orchestrator):** the planner twice on the same follow-up; a rule edit with one `SENT` and one `PENDING` event; a finished follow-up whose event is due; the migration's default rules; the CHECKs; the cascade on a deleted follow-up. Row counts unchanged afterwards.

**Manual (developer).** Tip for speed: add a reminder "On the due day" at a time two minutes from now.

1. Settings > Reminders shows the four default reminders, the manager one switched off.
2. Add a follow-up for today at a time 20 minutes from now: about 15 minutes before, a pop-up message appears and the bell shows 1. Clicking it opens the lead and the count goes.
3. With the test reminder two minutes ahead, have three follow-ups due today: one message lists all three, in the app and by email. The email names the leads and has a working link.
4. Finish one of them before the time, and move another to tomorrow: neither is in the message. (**Completed subject is skipped.**)
5. Give one to a colleague: the colleague is reminded, you are not.
6. Change the test reminder's time while some are waiting: they come at the new time, once. Reminders already sent stay in the bell and are not sent again. (**Rule edit affects only pending events.**)
7. Restart the server twice before a reminder's time: it still arrives once. (**Duplicate planning creates no duplicates.**)
8. Switch the manager reminder on, leave a follow-up open for two days (or use a short test reminder): the manager gets "Sara has 1 follow-up still open".
9. Deactivate a user with a waiting reminder: nothing is sent to them.
10. Archive a lead with a follow-up due: no reminder; unarchive it before the time: it comes.
11. As a manager: the Reminders page is read-only. As a salesperson: no Reminders tab, but the bell works.
12. Mark all as read. On a phone (390 px): the bell, the list and the reminder dialog.
13. Without SMTP in development: the in-app message comes, the email is skipped and the server log shows ids only.

**Deferred to the combined test pass:** every route per built-in role; other-tenant ids for rules and notifications; the database checks; two servers taking events at once; a crash between send and the `SENT` write; real time over midnight and a daylight-saving change; volume (a few thousand open follow-ups).

## 8. Work split

1. `db-schema`: enums, the three models, the `FollowUp`, `User` and `Company` relations and index, migration with raw SQL and default rules, the seed change, generate the client.
2. In parallel, both against sections 3 to 6:
   - `backend-api`, in this order: `UsersService.recipientFor` and the shared access loader; `notifications/`; `reminders/` types, registry, `reminder-plan.ts` with specs; rules service and controller with audit; planner; channels and the mail template; dispatcher; `FollowUpReminderResolver`; `enableShutdownHooks()`; specs.
   - `frontend-ui`: types, both slices, `SettingRow` move, `/settings/reminders` with the row, dialog and delete dialog, navigation, the bell in `AppHeader`, roles matrix text.
3. `test-writer`: not run.
4. Typecheck, lint, build and unit tests; the orchestrator's rolled-back DB run; the developer's manual test; one `invariant-reviewer` pass (focus: 5.3 to 5.6, recipient checks and logs).
5. `docs-keeper`: build plan, tracker, registry (`NotificationBell`, `ReminderRuleRow`, `ReminderRuleDialog`, `SettingRow` in common). The orchestrator updates `architecture.md`, `db-schema.md`, `code-standards.md`, `library-docs.md` and `ui-rules.md` for the conflicts below.

## 9. Open questions

Each has one recommendation; the plan is written with it.

1. **Do we need an extra server program (Redis) to send reminders on time?** The documents planned one, but nothing uses it today. **Recommended: no.** The database itself is checked every minute, the same way old files are cleaned up already. Reminders arrive within about a minute, survive restarts, and there is nothing extra to install, secure or back up. Redis can come later if imports or more servers need it; no new package is needed either way.
2. **Which follow-up reminders should be on from the start?** **Recommended:** a morning list at 8:30 on the due day (in the app and by email), a reminder 15 minutes before a follow-up with a time (in the app only), and a "still open from yesterday" message the next morning (app and email). A fourth, to the person's manager after 2 days, is ready but switched off. All can be changed under Settings > Reminders. Is 8:30 the right time?
3. **Who should get them?** **Recommended: only the person the follow-up is assigned to.** The manager reminder from question 2 is there to switch on if managers want it.
4. **Should the bell with the list of reminders come now?** Without it, in-app reminders have nowhere to show. **Recommended: yes, in this feature:** a bell in the header with the number unread, the list, mark as read, and a small pop-up when a new one arrives while the app is open. It checks once a minute; instant delivery and phone notifications come later.
5. **Who may change the reminder settings?** **Recommended: Admin and Super Admin** (the "Reminders" permission they already have). Managers can look but not change. Note that the follow-up plan settings stay Super Admin only.
6. **What about weekends?** **Recommended:** a reminder on the due day is sent even on a day off, because someone chose that date. A "still open" reminder that falls on a day off waits for the next working day. The days off are the ones already set under Settings > Follow-ups, so there is one list to keep.
7. **What may a reminder email contain?** **Recommended:** the kind of follow-up, its title, its time and the name of the lead or company, only when the person can still open that record at sending time. No notes, phone numbers or customer email addresses. Without names the email is much less useful; the price is that names leave the system in staff mailboxes.
8. **Should staff also be told when they are given a lead, company or follow-up by someone else?** The documents mention this for feature 17, but it is not a reminder. **Recommended: not now; a small feature 17a right after**, reusing this bell.
9. **When someone is deactivated, should their reminders go to their manager instead?** **Recommended: no.** Hand their work over (Settings > Users); the new person then gets the reminders.

### Developer answers (2026-12-18)

- Questions 1, 3, 4, 5, 6, 7 and 9: as recommended.
- Question 2: the four default rules as recommended, and reminders must be customizable in settings: under Settings > Reminders an admin adds, edits, switches off and deletes rules (day, time, minutes before, who, in the app and/or by email, one message per person), as in 6.2 and 6.3. The time is any time the admin types, not a fixed list.
- Question 8: not in 17 and no 17a now. "You were given a lead, company or follow-up" messages come with real-time (WebSocket) notifications, in a later feature.

### Settled here

- One reminder per rule, person, channel and moment; a morning list is one message, not one per follow-up.
- Only open follow-ups are reminded; waiting plan steps start being reminded when they become the current step.
- A follow-up added after a reminder's time gets no catch-up message for that time.
- A notification keeps its words, like an email; opening it checks access again.
- An email can arrive twice in the rare case of a crash at the wrong moment; a notification in the app never does.
- No per-person on/off for reminders yet.

### Conflicts in the docs

| Docs say | This plan |
| --- | --- |
| architecture stack and reminder flow, library-docs: "Repeatable BullMQ job" with Redis; code-standards: `REDIS_URL` | A database-polled timer like `FileCleanupService`; no Redis. `bullmq`, `@nestjs/bullmq` and `ioredis` stay installed and unused (question 1) |
| architecture: "Domain event … → ReminderPlanner"; extensibility rule 3 lists events | A change feed on `FollowUp.updatedAt` plus rule versions (5.3, 5.7). No events in 17 |
| db-schema `ReminderRule`: `offsetDays`, `sendTime` | Plus `timing`, `minutesBefore`, `grouped`, `version`, `plannedVersion`; no service, package or template fields until 25 |
| db-schema `ReminderEvent`: `leadId`, `quotationId`, `billingCycleId`, `serviceCycleId`; recipient "userId or contactId + email snapshot" | Only `followUpId` and `recipientId` now; one event per channel; the others come with their features |
| architecture: subjects `QUOTATION_*`, `PAYMENT_*`, `SERVICE_*`, `DOCUMENT_REQUEST`; recipient roles `OWNER`, `ADMINS`, client contacts | Only `FOLLOW_UP_DUE`, `ASSIGNEE`, `REPORTING_MANAGER`; the rest are added by 19, 23, 25 |
| db-schema `Notification`: "type" | `kind` (enum), plus `companyId` and `dedupeKey` |
| db-schema Settings: `REMINDER_DEFAULTS`; plan 15: `TASK_REMINDER_WINDOW` left to 17 | Neither. Defaults are rule rows; days off come from `FOLLOW_UP_PLAN` (question 6) |
| ui-rules: `/settings/reminders` is "a table of rules with a Dialog editor" | Rows per subject (the developer's settings-row style) with a Dialog editor |
| ui-rules: "global search and notifications join [the header] in later features" | The bell joins in 17 (question 4) |
| architecture line on ownership: "Reassignment notifications are scheduled for feature 17" | Not in 17 (question 8) |
| project-overview: reminder rules are managed by Super Admin and Admin | `REMINDERS.configure`, which only Admin has among seeded roles (Super Admin bypasses) (question 5) |
| code-standards: `prisma migrate dev` | Hand-written SQL and `migrate deploy`, as in features 08 to 16 |
