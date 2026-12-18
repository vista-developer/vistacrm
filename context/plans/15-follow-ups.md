# 15 Follow-ups

Written 2026-12-17 against the uncommitted tree, with feature 14 as built. Replaces the earlier "Tasks & Lead Follow-ups" plan: the developer wants one concept, plus an automatic plan that starts when a lead's status changes. Where docs lag, the code is right.

## 1. Goal

Staff see one thing: a **follow-up**, a call, WhatsApp, email, meeting or other action due on a date, on one lead, company, contact or deal. When a new lead is marked Attempted to contact or Contacted, a plan of follow-ups (Day 1 to Day 5 by default) appears on the lead by itself. Finishing one takes a click on **No answer** or **Reached them**: that logs the call, sets the lead's status and brings up the next one. **Follow-ups** in the menu opens on what is due. An admin sets the plan under Settings > Follow-ups. Nothing is sent to the customer, and reminders come in 17.

## 2. Scope

**In**

- Follow-ups on leads, companies, contacts and deals: add, edit, finish, cancel, reopen, delete, give to someone else.
- The automatic plan for leads: settings, start, stop, moving of dates.
- `/follow-ups`, a card on the four Overviews, and the next follow-up on leads (header, list, board, filter, sort).
- Open follow-ups on convert, undo, archive, reassign and handover.
- `WHATSAPP` as an activity type, also in the Log row. It is one enum value and a few label maps, and a finished WhatsApp would otherwise be logged as something it was not.

**Out**

- Follow-ups without a record, priority, "in progress", details text, comments, bulk actions, recurring ones, calendar, export.
- Adding from `/follow-ups`. It is done on the record.
- Plans for companies, contacts and deals; more than one plan; a plan per source or per person.
- Reminders and notifications (17). Files (16). Dashboard figures and a count on the menu item (26).
- Closing a follow-up automatically when someone logs a call through the note box.
- Follow-up changes in the Activity tab. It shows what happened: a finished call appears there as a call.

## 3. Prisma changes

**The model is `FollowUp`,** module `follow-ups`, routes `/follow-ups`. Staff, code and API then share one word. "Task" would mean translating for ever, for a table that does not exist yet. Only `PermissionModule.TASKS` keeps its name: role rows, the seed and the matrix use it, and only its label changes.

```prisma
enum FollowUpType { CALL WHATSAPP EMAIL MEETING OTHER }
enum FollowUpStatus {
  WAITING   // a later step of a running plan; never in lists, can't be changed by hand
  OPEN
  DONE
  CANCELLED
}
enum FollowUpOutcome { NO_ANSWER REACHED }
// ActivityType: add WHATSAPP.  AuditEntity: add FOLLOW_UP

model FollowUp {
  id                  String           @id @default(uuid()) @db.Uuid
  companyId           String           @db.Uuid
  type                FollowUpType
  title               String?          // null: shown as the type ("Call")
  assigneeId          String           @db.Uuid
  createdById         String?          @db.Uuid // null: added by the plan
  // All day is stored as 23:59 in the company's time zone, so "overdue" is always dueAt < now.
  dueAt               DateTime         @db.Timestamptz(3)
  allDay              Boolean          @default(true)
  status              FollowUpStatus   @default(OPEN)
  outcome             FollowUpOutcome?
  closedAt            DateTime?        @db.Timestamptz(3)
  closedById          String?          @db.Uuid
  // Exactly one record.
  leadId              String?          @db.Uuid
  accountId           String?          @db.Uuid
  contactId           String?          @db.Uuid
  dealId              String?          @db.Uuid
  // Set when a conversion moved it from this lead to its deal. An undo moves it back.
  convertedFromLeadId String?          @db.Uuid
  // Automatic steps only: one id per run, and the order within it.
  planId              String?          @db.Uuid
  planStep            Int?
  // Days off when this plan started, as ISO weekdays (6 Saturday, 7 Sunday). Empty for manual ones.
  daysOff             Int[]            @default([])
  createdAt           DateTime         @default(now()) @db.Timestamptz(3)
  updatedAt           DateTime         @updatedAt @db.Timestamptz(3)
  // Relations: company, assignee, createdBy, closedBy, the four records, convertedFromLead. All Restrict.

  @@unique([planId, planStep])
  @@index([assigneeId, status, dueAt])
  @@index([companyId, status, dueAt])
  @@index([leadId, status, dueAt])
  @@index([accountId, status, dueAt])
  @@index([contactId, status, dueAt])
  @@index([dealId, status, dueAt])
  @@index([convertedFromLeadId])
  @@index([createdById])
  @@index([closedById])
}

// Lead
nextFollowUpAt DateTime? @db.Timestamptz(3) // a copy; written only by LeadsService
@@index([companyId, nextFollowUpAt])
```

One hand-written migration, `20261217170000_add_follow_ups`, applied with `migrate deploy`. Never `migrate reset` or `db push`. Raw SQL after the tables:

```sql
ALTER TABLE "FollowUp"
  ADD CONSTRAINT "FollowUp_one_record" CHECK (num_nonnulls("leadId", "accountId", "contactId", "dealId") = 1),
  ADD CONSTRAINT "FollowUp_title" CHECK (
    CASE WHEN "title" IS NULL THEN "type" <> 'OTHER' ELSE btrim("title") <> '' END),
  ADD CONSTRAINT "FollowUp_closed" CHECK (
    num_nonnulls("closedAt", "closedById") = CASE WHEN "status" IN ('OPEN', 'WAITING') THEN 0 ELSE 2 END),
  ADD CONSTRAINT "FollowUp_outcome" CHECK ("outcome" IS NULL OR "status" = 'DONE'),
  ADD CONSTRAINT "FollowUp_converted_from" CHECK ("convertedFromLeadId" IS NULL OR "dealId" IS NOT NULL),
  ADD CONSTRAINT "FollowUp_plan" CHECK (
    CASE WHEN "planId" IS NULL THEN "planStep" IS NULL AND "createdById" IS NOT NULL AND "status" <> 'WAITING'
         ELSE "planStep" IS NOT NULL AND "planStep" >= 1 AND "leadId" IS NOT NULL AND "createdById" IS NULL END);
-- One running plan per lead, and one current step in it.
CREATE UNIQUE INDEX "FollowUp_one_open_step" ON "FollowUp"("leadId") WHERE "planId" IS NOT NULL AND "status" = 'OPEN';
```

`ALTER TYPE … ADD VALUE` for `WHATSAPP` and `FOLLOW_UP` goes in the same file; nothing in it uses them. No backfill: existing leads get a plan only on a later status change or by hand. `db-schema` then checks that `migrate diff` shows only the known raw constraints and indexes.

**Seed:** no role changes. The plan setting needs no row, because a missing row means the default. `seed-dev-follow-ups.ts`, last, not in production, skipped if any follow-up exists: a running plan on one open lead with its first step done, an overdue call on another lead, one follow-up on the dev deal, and the matching `nextFollowUpAt`.

## 4. API contract

Ids are v4 UUIDs, lower-cased. Fixed paths come before `:id`.

| Route | Permission | Request | `data` |
| --- | --- | --- | --- |
| `GET /follow-ups` | `TASKS`, view | `ListFollowUpsDto` | `Paginated<FollowUpItem>` |
| `GET /follow-ups/for-record` | `TASKS`, view | `RecordFollowUpsDto` | `RecordFollowUps` |
| `GET /follow-ups/assignee-options` | `TASKS`, assign | `FollowUpAssigneesDto` | `Paginated<AssigneeOption>` |
| `POST /follow-ups` (201) | `TASKS`, create | `CreateFollowUpDto` | `FollowUpItem` |
| `PATCH /follow-ups/:id` | `TASKS`, edit | `UpdateFollowUpDto` | `FollowUpItem` |
| `POST /follow-ups/:id/complete` (200) | `TASKS`, edit | `CompleteFollowUpDto` | `CompleteResult` |
| `PATCH /follow-ups/:id/status` | `TASKS`, edit | `FollowUpStatusDto` | `FollowUpItem` |
| `DELETE /follow-ups/:id` (200) | `TASKS`, delete | `EmptyBodyDto` | `{ id: string }` |
| `POST /leads/:id/follow-up-plan` (200) | `TASKS`, create | `EmptyBodyDto` | `{ started: true }` |
| `POST /leads/:id/follow-up-plan/stop` (200) | `TASKS`, edit | `EmptyBodyDto` | `{ stopped: true }` |
| `GET /settings/follow-ups` | `SETTINGS`, configure | none | `FollowUpPlanSettings` |
| `PUT /settings/follow-ups` | `SETTINGS`, configure | `FollowUpPlanDto` | `FollowUpPlanSettings` |

**DTOs**

| DTO | Field | Rules |
| --- | --- | --- |
| `ListFollowUpsDto` | `page`, `limit`, `search` | as `ListLeadsDto` |
| | `view` | optional, `IsIn(['DUE','UPCOMING','DONE','ALL'])`, default `DUE` |
| | `types`, `assigneeIds` | optional, `toList`, `IsArray`, `ArrayMaxSize(MAX_LIST_FILTER_ITEMS)`, each `IsIn(FollowUpType)` / `IsUUID('4')` |
| | `sort` | optional, `IsIn(['dueAt','-dueAt','closedAt','-closedAt'])`, default `dueAt` |
| `RecordFollowUpsDto` | `entity`, `recordId` | `IsIn(REASSIGN_ENTITIES)`; `IsUUID('4')` |
| | `status` | optional, `IsIn(['OPEN','CLOSED'])`, default `OPEN` |
| | `page`, `limit` | as above, `limit` default 10 |
| `FollowUpAssigneesDto` | `entity`, `recordId`, `search`, `limit` | as above; `search` and `limit` as `AssigneeOptionsDto` |
| `CreateFollowUpDto` | `entity`, `recordId`, `type` | required; `type` is `IsEnum(FollowUpType)` |
| | `title` | optional, `collapseToNull`, `IsString`, `MaxLength(FOLLOW_UP_TITLE_MAX_LENGTH = 200)` |
| | `date` | `Matches(/^\d{4}-\d{2}-\d{2}$/)` |
| | `time` | optional or null, `Matches(/^([01]\d\|2[0-3]):[0-5]\d$/)`; none means all day |
| | `assigneeId` | optional, `IsUUID('4')`, default the caller |
| `UpdateFollowUpDto` | `type`, `title`, `date`, `time`, `assigneeId` | as above, all optional. `time` only with `date`; `date` alone means all day. The record never changes |
| `CompleteFollowUpDto` | `outcome` | optional, `IsEnum(FollowUpOutcome)` |
| | `body` | optional, `emptyToNull`, `IsString`, `MaxLength(NOTE_MAX_LENGTH)` |
| | `next` | optional, `ValidateNested`: `type`, `title`, `date`, `time` as above |
| `FollowUpStatusDto` | `status` | `IsIn(['OPEN','CANCELLED'])` |
| `FollowUpPlanDto` | `enabled` | `IsBoolean` |
| | `daysOff` | `IsArray`, `ArrayUnique`, each `IsIn([6, 7])` (`ALLOWED_DAYS_OFF`, ISO weekdays); may be empty. Saved in order |
| | `startStatuses` | `IsArray`, `ArrayUnique`, each `IsIn(['ATC','CONTACTED'])`; may be empty (then only by hand) |
| | `steps` | `IsArray`, 1 to 15 (`FOLLOW_UP_STEPS_MAX`), `ValidateNested`: `day` (`IsInt`, 1 to 90), `type`, `title` (required, max 200). `day` unique. Saved in day order |
| | `updatedAt` | string or null, as last read |

Checks in the service, as `fieldError` 400s:

- `title` missing with type Other: "Enter what needs doing".
- Impossible date, or over 5 years ahead: "Enter a valid date". Before today: "Choose today or a later date". Today at a time that has passed (one minute allowed): "Choose a time that hasn't passed" on `time`. On edit only when the date or time changes.
- `outcome` for a follow-up that is not on a lead, or of type Other: 400 on `outcome`.

`date` and `time` are in the **company's time zone**.

**Types** (mirrored in `client/src/types/index.ts`)

```ts
type FollowUpItem = {
  id: string;
  type: FollowUpType;
  title: string | null;
  dueAt: string;          // later steps: the date they will really get (5.4)
  allDay: boolean;
  status: FollowUpStatus;
  outcome: FollowUpOutcome | null;
  assignee: UserRef;
  createdBy: UserRef | null; // null: from the plan
  closedAt: string | null;
  closedBy: UserRef | null;
  record: { entity: ReassignEntity; id: string; name: string } | null;
  recordHidden: boolean;     // on a record the reader may not open; nothing about it is sent
  plan: { step: number; total: number } | null;
  /** The plan step that comes after finishing this one, if any. */
  upNext: { type: FollowUpType; title: string | null; dueAt: string } | null;
  actions: {
    edit: boolean;     // also finish and cancel
    assign: boolean;
    reopen: boolean;
    delete: boolean;
    log: boolean;      // finishing is logged in Activity
    outcome: boolean;  // No answer / Reached them
    planNext: boolean;
  };
};

type RecordFollowUps = Paginated<FollowUpItem> & {
  /** Leads only, otherwise null. Its steps are not repeated in `items`. */
  plan: {
    running: boolean;
    steps: FollowUpItem[];
    suggestUnreachable: boolean;
    actions: { start: boolean; stop: boolean };
  } | null;
};
type CompleteResult = { followUp: FollowUpItem; next: FollowUpItem | null; suggestUnreachable: boolean };
type FollowUpPlanSettings = {
  enabled: boolean;
  startStatuses: ('ATC' | 'CONTACTED')[];
  daysOff: number[]; // ISO weekdays, 1 Monday to 7 Sunday; only 6 and 7 can be chosen today
  steps: { day: number; type: FollowUpType; title: string }[];
  updatedAt: string | null;
};
```

**Leads:** `LeadListItem` and `LeadDetail` gain `nextFollowUpAt: string | null`. `ListLeadsDto` gains `followUps` (optional, `toList`, `IsArray`, `ArrayMaxSize`, each `IsIn(['OVERDUE','TODAY','UPCOMING','NONE'])`, OR inside) and the sorts `nextFollowUpAt` and `-nextFollowUpAt`, empty ones last both ways. No lead DTO accepts the date.

**Handover:** `HandOverDto.entity`, `OwnedSummary.items[].entity` and `AssigneeOptionsDto.modules` accept a new constant `HANDOVER_ENTITIES = [...REASSIGN_ENTITIES, 'TASKS']`. `REASSIGN_ENTITIES` is unchanged.

**Errors**

| Case | Answer |
| --- | --- |
| No permission on the route; a follow-up the caller may see but whose person is outside their TASKS scope; a record they can't edit where editing is needed | 403, the standard message; nothing is saved |
| Follow-up missing, in another tenant or not visible | 404 "Follow-up not found". One message for all |
| Record missing or out of scope | 404, the module's own message |
| Record archived, or lead converted | 409, the module's message |
| Not open any more; a waiting step; reopening an automatic step; the record changed; second deadlock; P2002 or P2003 | 409 "This follow-up was just changed. Reload and try again" |
| Start while a plan runs | 409 "A follow-up plan is already running" |
| Start while the plan is turned off, or the lead is not New, Attempted to contact or Contacted | 409 "The follow-up plan is turned off" / "A plan can't start on this lead" |
| Stop when none runs | 409 "No follow-up plan is running" |
| Person inactive, out of scope, or without `TASKS` view and edit | 400 on `assigneeId`, the existing message |
| Person can't open the record | 400 on `assigneeId`: "This person can't open this record. Choose someone else, or reassign the record first" |
| Settings saved by someone else since they were read | 409 "These settings were just changed. Reload and try again" |

## 5. Service rules

### 5.1 One source of truth

Staff maintain follow-ups and nothing else. `Lead.nextFollowUpAt` is the earliest `dueAt` of the lead's `OPEN` follow-ups, or null. It exists because the lead list sorts and filters by it.

- It is worked out after every write that touches a lead's follow-ups, in the same transaction and under the lead's row lock. `LeadsService.setNextFollowUp(tx, companyId, leadId, at)` writes it with raw SQL and leaves `updatedAt` alone, so the `If-Match` check behind the status **Undo** keeps working.
- Anyone who may see the lead sees the date, like its other fields.

### 5.2 Who may see a follow-up

`TASKS.view` is always needed. Then:

| Where | Rule |
| --- | --- |
| `GET /follow-ups` | TASKS scope on the person: `ownerScope(user, 'TASKS', 'assigneeId')`. Own means assigned to me |
| The card on a record | Everyone who may view the record sees all its follow-ups; colleagues' ones are read-only |
| One by id | Either of the two |

- **This is where TASKS differs from ACTIVITIES,** whose scope is unused. An activity belongs to its record; a follow-up belongs to a person.
- **It never reveals its record.** `record` is filled only when the reader has view on that module and the record is in their scope. Otherwise it is null and `recordHidden` is true. The title is the words of whoever wrote it.
- **Search** matches the title, and record names only through each module's `viewWhere`. It never matches a hidden record's name.
- **Follow-ups on archived records are not in `/follow-ups`.** They stay on the record and return on unarchive.
- **The card gathers** as plan 14, 5.2: lead and deal, their own; contact, its own and those of visible deals with this main contact; company, its own and those of visible contacts and deals.

### 5.3 Who may do what

| Action | Needs |
| --- | --- |
| Add | `TASKS.create` and the right to **edit the record** (`lockForChange`), the same rule as activities |
| Give to someone else | Also `TASKS.assign`. The person must be active, in the caller's TASKS scope, hold `TASKS` view and edit, and be able to **open the record** |
| Edit, finish, cancel, reopen | `TASKS.edit` and the person in the caller's TASKS scope. Not the right to edit the record, so people can finish work given to them |
| Log while finishing | `ACTIVITIES.create` and edit on the record. Without it, finishing works and nothing is logged |
| No answer / Reached them | Edit on the lead |
| Plan the next one while finishing | `TASKS.create` and edit on the record |
| Delete | `TASKS.delete`, person in scope, never an automatic step. Only Admin has it today; others cancel |
| Start or stop the plan by hand | The route's `TASKS` permission and edit on the lead |
| Plan started or stopped by a status change | **Nothing beyond the right to change the status.** It is a company rule (5.5) |

**Service staff** may finish follow-ups given to them and read those on companies and contacts. They can't add any, because they can't edit those records. That is the postponed feature 24 question.

**"Can open the record"** is checked against that person's own role. `UsersService.canOpenWhere(module, ownerId)` builds one `UserWhereInput`: Super Admin; or a role with view on the module and either Company scope, or being the owner, or Team scope and being the owner's reporting manager or the manager of the owner's team. Picker and save use the same filter. Access can still be lost later; then 5.2 hides the record.

### 5.4 The plan: dates and steps

**Setting.** Key `FOLLOW_UP_PLAN` in `Setting`, read and written only by `SettingsService` in the way of `CURRENCY`: a pure parser in `settings/follow-up-plan.ts`, a missing row means the default, the write runs under the settings lock with its audit row. Default: on, both statuses, `daysOff: [6, 7]`, Day 1 to 5, Call, "Follow-up day 1" to "Follow-up day 5". A change affects only plans started later, because a started plan has its own rows and its own `daysOff`.

**Days off** are a list of weekdays, so other days can be allowed later by extending `ALLOWED_DAYS_OFF` and the form, without a migration. The parser refuses a list of all seven, which would leave no day to move to. An empty list means every day counts.

**One date rule**, the pure function `spaceDates(dates, after, daysOff)`, works in calendar days. For each step in order:

1. Take the later of its own date and the day after `after`.
2. While that is a day off, move on one day.
3. That date is the new `after` for the next step.

So two steps can never share a day, and none lands on a day off. It is used in three places:

| When | Dates put in | `after` |
| --- | --- | --- |
| Start | start day + the step's day number | the start day |
| The current step is finished or cancelled | the stored dates of the waiting steps | today |
| The current step gets another date | the stored dates of the waiting steps | that date |

Dates only ever move later. A date someone picks for the current step is kept as picked, even on a day off. Automatic steps are all-day until someone sets a time on the current one.

| Example (Saturday and Sunday off) | Step 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| Started Wednesday 16th | Thu 17 | Fri 18 | Mon 21 | Tue 22 | Wed 23 |
| The same, only Sunday off | Thu 17 | Fri 18 | Sat 19 | Mon 21 | Tue 22 |
| First row, step 1 finished late on Tue 22nd | done | Wed 23 | Thu 24 | Fri 25 | Mon 28 |

**One current step.** The first step is `OPEN`, the others `WAITING`. Only the open one can be edited, finished or cancelled. Closing it spaces the waiting steps and opens the next. An automatic step can't be reopened, deleted or given to someone else: its person is always the lead's owner.

**While a step is overdue**, the waiting steps' own dates may pass too. Reads therefore run the same function, with `after` as today or the open step's date if that is later. The card shows exactly what finishing it today would save, so only one step of a plan is ever overdue. Nothing is written on reading and no job is needed.

**The list** needs no special query. `status = OPEN` gives at most one automatic step per lead, guaranteed by the unique index, so `total`, `skip`, `take` and the sort (`dueAt`, then `id`) are exact:

| View | Filter, on top of scope, filters and "record not archived" |
| --- | --- |
| Due | `OPEN` and `dueAt` before the start of tomorrow. Earliest first, so overdue comes first |
| Upcoming | `OPEN` and `dueAt` from the start of tomorrow |
| All | everything in the three other views; open ones first by date, then the most recently finished |
| Done | `DONE`, or `CANCELLED` without a `planId`, so stopped plans leave no rows behind |

`upNext` is filled with one extra query for the leads on the page. Days start and end in `user.company.timezone`; `common/company-time.ts` gains `companyDay(instant, timeZone)`. The lead filter uses: Overdue, before now; Today, from now to the end of today; Upcoming, from tomorrow; None, null.

**The plan on the card** is the lead's newest one, shown while it has an open step or when its last step is `DONE`. A stopped plan is not shown; its finished steps appear under finished follow-ups.

### 5.5 Start and stop

`FollowUpPlanService` owns all writes to automatic steps. It sits in its own `FollowUpPlanModule` (imports Settings and Audit only), which `LeadsModule` imports. `FollowUpsModule` imports both, so there is no cycle. It never touches the `Lead` table; it returns the new next date and `LeadsService` saves it.

`LeadsService` calls `onStatusChange(tx, user, { leadId, ownerId, from, to })` after its guarded write in `update`, and in `applyOutcome` (5.6). These are the only places where a person changes a lead's status, so the path, the row menu, the board and the toast after Call are all covered.

| Change | Effect |
| --- | --- |
| New → a ticked status, plan on, none running | All steps are created with their dates for the lead's owner |
| Between Attempted to contact and Contacted | Nothing; the plan goes on |
| Any status → New (also **Undo**) | The plan's open and waiting steps are deleted. Finished ones stay. A later change starts a new plan |
| Any → Qualified, Unqualified or Junk | The open and waiting steps are cancelled |
| Archive | The same. Unarchive does not restart |
| Conversion | The same, as a safeguard; a Qualified lead has no running plan |
| Reopening from Qualified, Unqualified or Junk | Nothing restarts by itself. **Start follow-up plan** does it, from Day 1 |
| **Stop plan** by hand | The same cancelling |
| **Start follow-up plan** by hand | As the first row, on a New, Attempted to contact or Contacted lead |

- **Follow-ups people added themselves are never changed by any of this.** "Call again in March" on an Unqualified lead is normal.
- **Atomic and safe to repeat.** The status is compared after the lead's row lock, so a double click finds the status already changed and starts nothing. The unique index is the backstop. If creating the steps fails, the status change is rolled back too.
- **A broken setting** (it cannot be saved through the app) is logged and starts no plan. It does not block the status change.
- **Permission.** The person needs only the right to change the status, not `TASKS.create`. Steps have no `createdById`; the audit row names the person whose change started them (5.8). If the owner's role can't use follow-ups, or the owner is inactive, the steps are still theirs and managers see them.
- **Locks.** The lead row is already locked `FOR UPDATE`. The step inserts take only the normal foreign-key share on the owner's `User` row, which does not conflict with deactivating that user.

### 5.6 Writes

One transaction with `DEFAULT_TX_OPTIONS`, one retry on deadlock, audit in the same transaction.

**Lock order:** plan 13's order with `FollowUp` at the end: assignee `User`, `CompanyRole`, Lead, Account, Contact, Deal, `FollowUp`, then inserts.

**Reaching the record.** Two additions to `RecordAccess`, in all four modules:

- `assertCanView` also returns `ownerId`.
- `lockForFollowUp(tx, companyId, id)` returns `{ ownerId, readOnly } | null`. It locks the row `FOR NO KEY UPDATE` by tenant, without a permission check, because someone may finish work on a record they can't edit. Only `FollowUpsService` calls it, after its own checks.

**Add:** lock the person if not the caller; `lockForChange` on the record; check that the person can open it; insert; update the lead's date.

**Change:**

1. Read by id, tenant and visibility: 404. Person outside the caller's scope: 403.
2. Lock the new person, if any.
3. `lockForFollowUp`: 409 when read-only.
4. `SELECT … FOR UPDATE` on the follow-up and read it again. Another record, or a status that does not fit: 409.
5. Write, space the plan if it is a step, update the lead's date, audit.

**Finish**, in that same transaction and in this order:

1. Close it, with `outcome` when sent.
2. **Outcome:** `LeadsService.applyOutcome(tx, user, leadId, outcome)` checks edit and scope. On a New or Attempted to contact lead, No answer sets Attempted to contact and Reached them sets Contacted; on any other status nothing changes. The status change is audited as usual and runs 5.5, so finishing a follow-up on a New lead can start the plan.
3. **Log:** an activity of the same type on the record, now, by the caller. Other becomes a note, and only when there is text. The title is the subject of a meeting or email. Without text the body is the title, if any, then "No answer." or "Reached them."; without an outcome "Done." Example: "Follow-up day 2. No answer."
4. **Plan:** the waiting steps are spaced and the next one opens.
5. **`next`:** if a plan is now running on the lead, its current step takes this date, time, type and title (an empty title keeps the step's own), and the steps after it are spaced. Otherwise a new follow-up is created on the same record for the same person, or for the caller when that person is inactive or no longer eligible. So choosing your own date never leaves two next follow-ups.
6. Update the lead's date, audit.

- **Two people finishing at once, or a double click:** the second waits on the lock, finds it closed and gets the 409. Nothing is logged twice.
- **After the last step:** `suggestUnreachable` is true when the newest plan's last step is `DONE` with No answer, the lead is Attempted to contact, has no open follow-up, and the reader may edit it.
- **Reopen** is only for follow-ups people added. It does not remove what was logged.

`ActivitiesService.add` is split so that `addWithin(tx, user, home, entry)` runs in the caller's transaction and checks `ACTIVITIES.create` itself.

### 5.7 Convert, undo, archive, reassign, handover

| Event | Open, added by people | Automatic |
| --- | --- | --- |
| **Convert** | Move to the new deal, keeping person and date, with the lead in `convertedFromLeadId` | Cancelled, see 5.5 |
| **Undo conversion** | What came from the lead goes back, also if finished since or if the deal is kept | None on the deal |
| **Archive** | Kept, hidden from `/follow-ups`, can't be changed until unarchive | Cancelled |
| **Reassign the record** | The previous owner's move to the new owner; other people's stay | All open and waiting steps move with the lead |
| **Handover** | As reassign for each record. The user's other open ones move as a fifth kind, "open follow-ups" | Only with their lead |
| **Deactivate a user** | Stay, shown "(inactive)", until handed over | Same |
| **Deal Won or Lost** | Stay | None |

Finished and cancelled ones stay where they are, except on undo.

- **Conversion:** `ConversionService` calls `followUps.moveToDeal` after creating the deal, and `followUps.returnToLead` before the deletes. The row locks it already holds cover both, and the lead's own audit row covers the move.
- **`undoFacts`:** accounts and contacts count all their follow-ups; deals count those whose `convertedFromLeadId` is null or another lead. Any count sets `otherRecords`. So a follow-up added on the created deal keeps the deal until an admin deletes it. The `RESTRICT` foreign keys are the backstop.
- **Reassign:** `OwnershipService` calls `followUps.followRecords(tx, user, entity, moved, newOwnerId)`, also for contacts that moved with their company, so `reassignWithAccounts` returns the moved rows. It is part of the reassignment and does not need `TASKS.assign`. If the new owner's role can't hold follow-ups, the ones people added stay.
- **Handover:** `FollowUpsService` implements `OwnedRecords` on `assigneeId`: open, not automatic, in the caller's TASKS scope. It runs last. The new person may then have one on a record they can't open; 5.2 hides the record.

### 5.8 Audit

Titles never enter an audit row or a log.

| Action | Entity | Payload |
| --- | --- | --- |
| `followup.updated` | `FOLLOW_UP` | changed `type`, `dueAt`, `allDay`. A title change alone writes no row |
| `followup.reassigned` | `FOLLOW_UP` | `before: { assigneeId }`, `after: { assigneeId, via }`; `via` is `DIRECT`, `HANDOVER` or `RECORD` |
| `followup.completed` | `FOLLOW_UP` | `after: { outcome }` |
| `followup.cancelled`, `followup.reopened` | `FOLLOW_UP` | none |
| `followup.deleted` | `FOLLOW_UP` | `before: { type, assigneeId, createdById, status }` |
| `lead.follow_ups_started` | `LEAD` | `after: { planId, steps, reason }`; reason `STATUS` or `MANUAL` |
| `lead.follow_ups_stopped` | `LEAD` | `before: { planId, left }`, `after: { reason }`; reason `STATUS`, `BACK_TO_NEW`, `ARCHIVED`, `CONVERTED` or `MANUAL` |
| `setting.updated` | `SETTING` | adds `followUpPlanEnabled`, `followUpStartStatuses`, `followUpDaysOff` (weekday numbers as strings), `followUpSteps` (one string per step) |

The actor is always the signed-in person. Adding one by hand writes no row, as with activities; nor do date moves made by the spacing rule, or each step of a started or stopped plan. The two lead actions are not shown in the Activity tab: the status change beside them is. Logs carry ids and codes only.

**Events:** none. The reminder planner in 17 adds its own.

### 5.9 Invariants that apply (architecture.md)

- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter."
- "Activities and tasks link to core records through typed nullable FKs, with a DB CHECK that at least one link is present (tasks may be standalone)." Now stricter: exactly one.
- "A record has exactly one owner; ownership changes go through the reassign flow and write `AuditLog`."
- "…Any feature that links new records to a company, contact or deal must add them to that module's `undoFacts`."
- "Lead conversion is one transaction and is idempotent…"
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables."
- "Every RTK Query mutation defines correct `invalidatesTags`."

## 6. Frontend contract

Paths are `client/src/...`. Install shadcn `switch` with the CLI. No `dark:` classes, no raw colours, no gradients, `components/ui` not edited.

### 6.1 RTK Query: `store/api/followUpsApi.ts`

The tag type `Task` becomes `FollowUp`.

| Endpoint | Tags |
| --- | --- |
| `listFollowUps`, `listRecordFollowUps` | provide `FollowUp`; `refetchOnMountOrArgChange: true` |
| `listFollowUpAssignees` | the `User` tag of `listAssigneeOptions` |
| `createFollowUp`, `updateFollowUp`, `setFollowUpStatus`, `deleteFollowUp`, `startFollowUpPlan`, `stopFollowUpPlan` | invalidate `FollowUp`, `User` `OWNED` and, on a lead, that `Lead` and the `Lead` list |
| `completeFollowUp` | the same, plus `Activity` and `Lead` `HISTORY:<id>` |
| `getFollowUpPlan`, `saveFollowUpPlan` (in `settingsApi`) | `Setting` with id `FOLLOW_UP_PLAN` |

- Also invalidate `FollowUp` in `updateLead`, convert, undo, reassign, handover, and archive / unarchive of all four records.
- `useChangeLeadStatus` copies `nextFollowUpAt` into cached rows next to `status` and `updatedAt`.

### 6.2 Components (`components/follow-ups/`)

| Component | Job |
| --- | --- |
| `FollowUpsManagement`, `FollowUpTable`, `FollowUpFilters` | The page, built like `LeadsManagement` |
| `RecordFollowUps` | The card on an Overview |
| `FollowUpRow` | One line of the card |
| `FollowUpDateBadge` | 6.6 |
| `FollowUpActionsMenu` | Edit, Cancel, Reopen, Delete, by `actions` |
| `FollowUpDialog` | Add or edit (6.5) |
| `FinishFollowUpDialog` | 6.4 |
| `DeleteFollowUpDialog`, `StopPlanDialog` | `AlertDialog`s |
| `useFollowUpDialogs` | Holds the dialogs, like `useActivityDialogs` |
| `settings/follow-ups/FollowUpPlanForm` | 6.7 |

`OwnerSelect`'s combobox becomes `common/PersonSelect`, used by it and by `FollowUpAssigneeSelect`. `lib/follow-ups.ts` holds labels, icons, the shown title and the date text. WhatsApp uses `WhatsappIcon`, Other uses `Task01Icon`.

### 6.3 The card on a record

At the top of the right-hand column on all four Overviews, above "Notes and calls", with `TASKS.view`. Heading **Next follow-ups**, with a small outline **Add** button with icon when the record's `actions.edit` and `TASKS.create` are true.

- Each line: tick, type icon, title, date badge. The person's name shows in muted text only when it is not the record's owner. On a company or contact, "on the deal …" links to the deal.
- **On a lead the plan comes first:** every step in order, finished ones ticked and muted. Only the current step can be ticked; the later ones have an empty, disabled tick. A muted "Step 2 of 5" sits beside the heading, and **Stop plan** is in the card's small menu. Stopping asks: "Stop the follow-up plan?" / "The 3 steps left are cancelled. Follow-ups you added stay."
- Then the open ones people added, with **Show more** above 10 and **Show finished**.
- **Start follow-up plan** is in the lead's options menu when `plan.actions.start`, and in the card when it is empty.
- **After the last step without an answer:** "No answer after 5 follow-ups." with a small outline button **Mark as unqualified**. It opens `UnqualifyLeadDialog` with "Could not reach them" already chosen (new optional prop `initialReason`).
- The lead header's hint uses the same query: "Last call by Sara, 2 hours ago. Next: call tomorrow." or "Call was due yesterday." `leadNextStep` takes the first open follow-up. With none, today's hint stays.

### 6.4 Finishing: `FinishFollowUpDialog`

The tick is a `Checkbox` named "Finish: <title>". It opens the dialog, except for an Other that a person added: that closes at once with the toast "Done" and **Undo**.

Title "Finish call" and so on, with the record's name and the step's title under it.

1. A `Textarea`, **What happened?**, optional, when `actions.log`.
2. **Next**, one line:
   - With `upNext`: "Next: Follow-up day 3, Fri 18 Dec" and a ghost **Change** button that shows type, date and time.
   - Otherwise, with `actions.planNext`: small buttons **None** (default), **Tomorrow**, **In 3 days**, **In a week**, **Pick a date**. A choice shows type, date and time.
3. Footer. With `actions.outcome`, two buttons that save directly: **No answer** (outline) and **Reached them** (solid blue). Otherwise **Cancel** and a solid blue **Mark as done**. The close button is always there.

So the usual case is two clicks: the tick, then No answer. One request; the text stays when saving fails. Toast: "Call logged. Next one Fri 18 Dec." With `suggestUnreachable`, on `/follow-ups` the toast reads "No answer after the last follow-up" with **Open lead**.

### 6.5 Adding and editing: `FollowUpDialog`

1. The record, as a locked read-only field in the `ActivityDialog` style.
2. **Type:** five small buttons with icons: Call (default), WhatsApp, Email, Meeting, Other. They wrap at 390 px.
3. **What is it about?** (optional), or **What needs doing?** (Other, required).
4. **Date** (`DatePicker`, required, min today, starts at tomorrow) and **Time** (`Input type="time"`, optional) side by side, with small outline buttons above: **Tomorrow**, **In 3 days**, **In a week**.
5. **Assigned to:** only with `TASKS.assign` and not for an automatic step.
6. **Cancel** and a solid blue **Save**.

**Add** then **Save** plans a call for tomorrow. Edit sends only changed fields, date and time together. Editing an automatic step shows one muted line: "Later steps move if needed."

### 6.6 Dates and colours

`FollowUpDateBadge` is a solid badge with white text and an icon: red "Overdue · 16 Dec", amber "Today", green with a tick for done, grey for cancelled. Upcoming dates use the standard `secondary` badge: "Tomorrow", "18 Dec", "18 Dec, 2:30 PM". All in the company's time zone.

Four theme colours in `globals.css`, `:root` only, with the exact values of existing lead badges (decided, see section 9): `due-overdue` = `lead-unqualified`, `due-today` = `lead-atc`, `due-done` = `lead-converted`, `due-cancelled` = `lead-junk`, with `due-foreground`. Used only through this badge.

### 6.7 Pages

**`/follow-ups`**

- Navigation: **Follow-ups** after Deals, `CheckListIcon`, tone `violet`, `TASKS.view`, `mobilePrimary: true`, so the bottom bar has Dashboard, Leads, Deals, Follow-ups, Menu.
- `ListPageLayout`, full width. Toolbar: search, refresh, Filters, Columns. No primary button, because follow-ups are added on a record.
- View is a **Show** select, first in the filter panel (developer decision, 2026-12-17; no buttons above the search), URL key `view`: **Due** (default), **Upcoming**, **Done**, **All** (added on developer request, 2026-12-17). A choice other than Due shows as a chip. An empty Due list offers **Show all**.
- Filters (multi-select): Type; Assigned to (`OwnerFilterSelect module="TASKS"`), only when the scope is wider than Own. Nothing is preselected, as `ui-rules.md` says: salespeople see their own, managers everyone in scope, with "Me" first.
- Columns: tick; Follow-up (icon and title); Due (sortable); Record ("Lead" and the name as a link, or "Hidden from you"); Plan step ("2 of 5", or "Added by hand"; can be hidden in Columns; developer request 2026-12-18); Assigned to (off by default for Own scope); menu. Done shows Finished (sortable) and the outcome. Tick, title and date fit at 390 px without sideways scrolling.
- Paging, page size, URL state, chips and the past-the-end fix as in `LeadsManagement`.

**`/settings/follow-ups`**, a tab after Currencies, `SETTINGS.configure` as Currencies (today only Super Admin)

- `Switch` **Start follow-ups automatically**. Off also hides Start follow-up plan; plans already running go on.
- **Start when a new lead becomes:** checkboxes Attempted to contact, Contacted.
- **Follow-ups:** one line each: "Day" with a small number input, title, a remove icon button. No type (developer decision, 2026-12-17): the page always saves a call. A title that still reads "Follow-up day N" follows its day. **Add day** adds the next one. They sort by day on saving. Each setting is a row: name and hint on the left, controls on the right, stacked on a phone.
- **Days off:** two checkboxes, Saturday and Sunday, each on its own, both ticked by default. Muted line: "A follow-up on a day off moves to the next working day."
- Solid blue **Save**, disabled until something changed. Muted line: "Changes apply to plans that start later." Errors sit beside their step.

**Leads**

- List: column **Next follow-up** (sortable, on by default) with the date badge; filter **Follow-up**: Overdue, Today, Upcoming, None. **Add follow-up** in the row and card menus, when `actions.edit` and `TASKS.create`.
- Board card: one small line with the date, only when there is one.

**Small changes**

- Log row: Call, WhatsApp, Meeting, Email, and it may wrap. Label maps and the activity rules gain `WHATSAPP` (date and time, no subject).
- `UndoConversionDialog`, `OTHER_RECORDS`: "It has its own notes, calls, follow-ups, files or other records."
- `HandOverDialog` counts "3 leads and 2 open follow-ups". `ReassignDialog` gains a muted line: "Open follow-ups of the current person move too."
- Roles matrix, `TASKS`: label "Follow-ups", "Planned calls and other actions; Own means assigned to you".

### 6.8 States

- Loading: skeleton rows on the page, one `Skeleton` in the card.
- Error: "Follow-ups could not be loaded" with Retry, in both. Settings: the pattern of Currencies.
- Empty: Due "Nothing is due."; Upcoming "Nothing planned."; Done "Nothing finished yet."; All "No follow-ups yet."; with filters "No follow-ups match these filters." with Clear filters; the card "Nothing planned.", on a lead with **Start follow-up plan** when allowed.

## 7. Tests

Lean testing (developer decision): cheap pure unit specs only.

- `follow-up-plan.spec.ts`: the three rows of the example in 5.4; every start weekday with both, only Saturday, only Sunday and no days off; no two steps on one day; dates never move earlier; what is shown while overdue equals what finishing today saves; the start and stop table in 5.5 as a pure decision function.
- `follow-up-due.spec.ts`: all-day and timed dates, past date and time, the ranges around midnight in Dubai and in a zone with daylight saving.
- `follow-up-access.spec.ts`: list scope; visible by person or by record; hidden record; each `actions` flag, also for automatic, waiting and closed ones; search has no branch for a module without view; the text logged when nothing was written.
- `settings/follow-up-plan.spec.ts`: the default, bad stored values, all seven days off, repeated days, too many steps.
- `company-time.spec.ts`: `companyDay`. `audit.spec.ts`: the new actions, no titles in payloads. `activity-rules` cases for WhatsApp.

**Manual (developer)**

1. Mark a new lead Attempted to contact: five follow-ups appear, none on a Saturday or Sunday. The lead list and `/follow-ups` show only the first.
2. Press **Undo** in the toast: they are gone. Double-click the status: only one plan.
3. Do the same from the lead list menu, by dragging on the board, and to Contacted. Then move between the two statuses: the plan goes on.
4. In Upcoming, tick the first one and choose No answer: Activity shows "Follow-up day 1. No answer." and the second step is current. Next time write a note and choose Reached them: the lead becomes Contacted.
5. Change the next date while finishing: later steps move after it, and no second next one appears.
6. Finish all steps with No answer: the lead offers **Mark as unqualified** with the reason filled in.
7. Mark a lead with a running plan Qualified: its steps stop, and one you added stays. Reopen it: nothing starts until **Start follow-up plan**.
8. In Settings change the steps, untick Saturday, then both days, then the whole plan off. Running plans don't change; new ones follow the new settings.
9. Add a follow-up of each type on a company, contact and deal. Finish a WhatsApp: it shows in Activity as WhatsApp.
10. Convert a lead with your own follow-up: it is on the deal. Undo: it is back. Add one on a deal created by a conversion: undo keeps the deal, with the reason.
11. Reassign a lead with a plan: the steps move. Hand over a user's follow-ups. Archive a lead: it leaves `/follow-ups`.
12. Salesperson: only their own in the list, a colleague's is read-only on a shared record. Service staff: no Add button on a company.
13. Finish the same follow-up in two windows: the second is refused and one call is logged.
14. Sort and filter leads by next follow-up. Repeat 1, 4 and 8 on a phone (390 px).

**Deferred to the combined test pass:** every route per built-in role and scope, other-tenant ids, the database checks, starting a plan without `TASKS.create`, hidden records in responses and search, late finishing on a real clock, and real races (status against status, finish, archive, convert, undo, reassign, handover).

## 8. Work split

1. `db-schema`: schema, migration, seed, generate the client.
2. In parallel, both against sections 3 to 6:
   - `backend-api`, in this order: settings and `FollowUpPlanModule`; the lead hooks, field, filter and sort; `FollowUpsModule`, `RecordAccess` and `addWithin`; WhatsApp; conversion, `undoFacts` and ownership; audit; specs.
   - `frontend-ui`: types, slice, components, `/follow-ups`, settings, navigation, the four Overviews, leads, WhatsApp, the small changes.
3. `test-writer`: not run.
4. Typecheck, lint, build and unit tests; the developer's manual test; one `invariant-reviewer` pass (focus: 5.2 to 5.7).
5. `docs-keeper`: build plan, tracker, registry. The orchestrator updates `architecture.md`, `db-schema.md`, `code-standards.md`, `ui-rules.md` and `ui-tokens.md` for the conflicts below.

## 9. Questions, answered

1. **When someone has already planned their own follow-up on a new lead and then marks it Attempted to contact, should the automatic plan still start?** **Recommended: yes.** The rule stays simple, and no lead is missed because of a follow-up planned for next month. The price is that this lead has two open follow-ups, and either can be cancelled. Saying no means the plan waits until someone starts it by hand. **Built as recommended;** the developer is told about it at hand-over.

### Decided by the developer (2026-12-17)

- One concept, Follow-ups, with the automatic plan.
- Days off are set per day: Saturday and Sunday, both on by default.
- `/follow-ups` shows only the next automatic step per lead; the lead's card shows all.
- Colleagues' follow-ups are visible on records you can open, read-only.
- The previous owner's open ones move to the new owner on reassign.
- The four badge colours, with the lead badge values.

### Settled here

- An automatic step belongs to the lead's owner and can't be given away: reassign the lead instead.
- Only the current step can be finished or moved. Later ones follow.
- **Reached them** does not stop the plan. Qualified does.
- Undoing a mistaken Qualified does not bring the old plan back. Start follow-up plan begins again at Day 1.
- Time is optional. Without one it becomes overdue when the day ends.
- People without Delete cancel a follow-up instead.

### Conflicts in the docs

| Docs say | This plan |
| --- | --- |
| Everywhere: a `Task` model, `tasks` module, `/tasks`, "Tasks" in the menu and bottom bar, the tag type `Task` | `FollowUp`, `/follow-ups`, "Follow-ups" (developer decision) |
| architecture: tasks may be standalone | Exactly one record |
| db-schema: statuses `OPEN`, `DONE`, `CANCELLED`, and `completedAt` | Plus `WAITING`; `closedAt` and `closedById`, because cancelled ones need them too |
| architecture: two reminder subjects, `LEAD_FOLLOW_UP` and `TASK_DUE` | One kind of thing now; 17 should use one subject, for `OPEN` only |
| architecture, conversion flow: tasks are "re-pointed" by added links | Open ones move to the deal and can move back |
| code-standards: due dates are DATE | `dueAt` timestamp, as db-schema says, plus `allDay` |
| code-standards, db-schema: every owned model has `ownerId` and `archivedAt` | `assigneeId`, and cancelled instead of archived |
| ui-rules: record pages have a Tasks tab | A card on the Overview |
| db-schema: Setting `TASK_REMINDER_WINDOW`; architecture: reminder rules with offsets | Two designs for one thing; left to 17 |
| db-schema: `ActivityType` has four values | Plus `WHATSAPP` |
| code-standards: `prisma migrate dev` | Hand-written SQL and `migrate deploy`, as in features 08 to 14 |
