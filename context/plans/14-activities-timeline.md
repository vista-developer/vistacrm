# 14 Activities & Timeline

> **Changed after the plan (developer, 2026-12-17).** Notes, calls, meetings and emails are added on the Overview of every record (`RecordNotes`, right column); the Activity tab is only the timeline. Company and contact tabs sit at the top right, as on leads and deals. The deal page has no Lead records tab; its Overview shows a Lead card (`DealLead`). Where section 6 differs, this note wins.

Written 2026-12-17 against the uncommitted tree (Junk status, undo conversion, always-create-a-deal). Where docs lag, the code is right.

## 1. Goal

Leads, companies, contacts and deals all have an **Activity** tab: one list, newest first, of notes, calls, meetings, emails and record changes. Staff can write a note, or log a call, meeting or email that already happened. A company's tab also gathers what was logged on its contacts, its deals and the leads converted into it, each with a link to where it was logged, and only when the reader may open that record. "Email" means an email someone records by hand. Nothing is sent or synced.

## 2. Scope

**In**

- Log, edit and delete calls, meetings and emails on all four record types.
- Notes on companies, contacts and deals, by the same rules as lead notes.
- One combined timeline per record, with cursor paging. It replaces the History tab (company, contact), the History list (deal) and the lead's Activity tab.
- Undo conversion counts activities on the created deal as use.

**Out**

- Tasks, follow-ups, planned meetings, `nextFollowUpAt`, "contact overdue" (15).
- Files on other records (16). Files on leads stay as they are.
- Sending or syncing email, calendars, call recording, call outcome, direction and duration, attendees, mentions.
- A `lastContactedAt` column. The latest activity already gives it (6.5).
- A page listing all activities, timeline filters, search, and adding activities from lists or boards.
- Changes made to a company's contacts and deals do not appear on the company. Only their activities do.

## 3. Prisma changes

`ActivityType` already has `CALL`, `MEETING`, `EMAIL`, `NOTE`. `Activity` already has `subject`, `body`, `occurredAt`, `editedAt`, `leadId`, `accountId`, `contactId`. No enum changes.

```prisma
// Activity
dealId String? @db.Uuid
deal   Deal?   @relation(fields: [dealId], references: [id], onDelete: Restrict)
@@index([dealId, occurredAt])
// Deal
activities Activity[]
```

One hand-written migration, `20261217150000_add_activities_to_all_records`, applied with `migrate deploy` (never `migrate reset` or `db push`):

```sql
ALTER TABLE "Activity" ADD COLUMN "dealId" UUID;
ALTER TABLE "Activity"
  ADD CONSTRAINT "Activity_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Activity_dealId_occurredAt_idx" ON "Activity"("dealId", "occurredAt");

-- One home: the lead (a conversion adds company and contact links to it), else exactly one other record.
ALTER TABLE "Activity"
  DROP CONSTRAINT "Activity_has_link",
  ADD CONSTRAINT "Activity_one_home" CHECK (
    CASE WHEN "leadId" IS NOT NULL THEN "dealId" IS NULL
         ELSE num_nonnulls("accountId", "contactId", "dealId") = 1 END),
  DROP CONSTRAINT "Activity_note_has_body",
  ADD CONSTRAINT "Activity_has_body" CHECK (btrim(coalesce("body", '')) <> ''),
  ADD CONSTRAINT "Activity_subject_type" CHECK ("subject" IS NULL OR "type" IN ('MEETING', 'EMAIL'));
```

Every row today is a lead note with text, so all checks pass. `db-schema` confirms this first with a read-only count of rows that would break one, and afterwards checks that `migrate diff` is empty apart from the known raw indexes.

**Seed:** `seed-dev-activities.ts`, called last in `seed.ts`. Not in production, and skipped if any activity without a lead exists. One note on a company, one email on one of its contacts, one call and one meeting on one of its deals.

## 4. API contract

All routes are in `activities.controller.ts` (`@Controller()`, full paths). Ids are v4 UUIDs.

| Route | Permission | Request | `data` |
| --- | --- | --- | --- |
| `GET /leads/:id/timeline` | `LEADS`, view | `TimelineQueryDto` | `Timeline` |
| `GET /accounts/:id/timeline` | `ACCOUNTS`, view | same | `Timeline` |
| `GET /contacts/:id/timeline` | `CONTACTS`, view | same | `Timeline` |
| `GET /deals/:id/timeline` | `DEALS`, view | same | `Timeline` |
| `POST /activities` (201) | `ACTIVITIES`, create | `CreateActivityDto` | `{ id: string }` |
| `PATCH /activities/:id` | `ACTIVITIES`, edit | `UpdateActivityDto` | `{ id: string }` |
| `DELETE /activities/:id` (200) | `ACTIVITIES`, edit | `EmptyBodyDto` | `{ id: string }` |

**Removed**, because the timeline replaces them: the four `/leads|accounts|contacts|deals/:id/history` routes with their service methods and `AuditService.history`, and the four `/leads/:leadId/notes` routes. `/deals/:id/stage-history` and `HistoryQueryDto` stay.

The timeline is gated by the record's own module, as History is today, so someone without `ACTIVITIES.view` still sees the record's changes, and no activities.

**DTOs**

| DTO | Field | Rules |
| --- | --- | --- |
| `TimelineQueryDto` | `show` | optional, `IsIn(['ALL', 'ACTIVITIES'])`, default `ALL` |
| | `cursor` | optional, `IsString`, `Matches` the format in 5.4 |
| | `limit` | optional, `Type(Number)`, `IsInt`, `Min(1)`, `Max(50)`, default 20 |
| `CreateActivityDto` | `entity` | `IsIn(REASSIGN_ENTITIES)`: `LEADS`, `ACCOUNTS`, `CONTACTS`, `DEALS` |
| | `recordId` | lower-cased, `IsUUID('4')` |
| | `type` | `IsEnum(ActivityType)` |
| | `body` | as `NoteBodyDto`: `trimString`, `IsString`, `IsNotEmpty`, `MaxLength(NOTE_MAX_LENGTH)` |
| | `subject` | optional, `collapseToNull`, `IsString`, `MaxLength(ACTIVITY_SUBJECT_MAX_LENGTH = 200)` |
| | `date` | optional, `Matches(/^\d{4}-\d{2}-\d{2}$/)` |
| | `time` | optional, `Matches(/^([01]\d\|2[0-3]):[0-5]\d$/)` |
| `UpdateActivityDto` | `body`, `subject`, `date`, `time` | as above; all optional, but `null` is allowed only for `subject`. Type and record can never change |

Checks by type, in the service, as `fieldError` 400s:

- `NOTE`: no `subject`, `date` or `time`; it happened when it was saved.
- `CALL`: `date` and `time`; no `subject`.
- `MEETING`, `EMAIL`: `date` and `time`; `subject` optional.
- On create, missing `date` or `time` reports that field. On edit, `date` and `time` come together or not at all.
- An impossible date, or one before 2000: "Enter a valid date" on `date`. More than a minute in the future: "Choose a time that has already passed" on `time`.

`date` and `time` are in the **company's timezone**. The server turns them into `occurredAt`.

**Types** (mirrored in `client/src/types/index.ts`)

```ts
type ActivityOrigin = { entity: ReassignEntity; id: string; name: string };

type TimelineActivity = {
  kind: 'ACTIVITY';
  id: string;
  type: ActivityType;
  at: string;             // occurredAt
  subject: string | null;
  body: string;
  author: UserRef;
  editedAt: string | null;
  origin: ActivityOrigin | null; // null when it was logged on the record being viewed
  actions: { edit: boolean; delete: boolean };
};
type TimelineChange = { kind: 'CHANGE' } & HistoryItem; // has id and at
type TimelineItem = TimelineActivity | TimelineChange;
type Timeline = { items: TimelineItem[]; nextCursor: string | null };
```

`HistoryAction`: `NOTE_EDITED` and `NOTE_DELETED` become `ACTIVITY_EDITED` and `ACTIVITY_DELETED`. `HistoryItem` gains `activityType: ActivityType | null` (those two actions only).

**Errors**

| Case | Answer |
| --- | --- |
| No permission on the route's module, or no edit on the record | 403, the standard message |
| Record missing or out of scope | 404, the module's own "… not found" |
| Activity missing, in another tenant, or logged on a record the caller can't see | 404 "This entry was not found". One message for all three |
| Not the author (edit), or neither author nor allowed to delete | 403 |
| Record archived, or lead converted | 409, the module's message, e.g. "Unarchive this company before making changes" |
| Bad cursor | 400 "This list changed. Reload and try again" |
| Deadlock twice, or P2003 | 409 "This entry was just changed by someone else. Reload and try again" |

## 5. Service rules

### 5.1 One home per activity

The **home** is the record an activity was logged on: the lead if `leadId` is set, otherwise the one other link. It never changes. Every permission question about an activity is asked of its home, and of nothing else.

- **Who may see it:** `ACTIVITIES.view`, plus view and scope on the home record. Whoever wrote it, as with lead notes today.
- **The scope of the ACTIVITIES row is not used**, as plan 10 (5.11) already has it for leads: visibility follows the record. It would matter only for a page listing all activities, which is not built.
- The `accountId` and `contactId` that a conversion adds to lead activities are **never** used to decide visibility. A company owner who can't see the lead does not see its notes.

### 5.2 What a timeline gathers

`companyId` is on every query. Each related branch is added only if the reader has view on that module, and carries that module's `ownerScope`.

| On | Its own | Also |
| --- | --- | --- |
| Lead | `leadId = id` | nothing |
| Deal | `dealId = id` | `lead` in scope with `convertedDealId = id` |
| Contact | `leadId: null, contactId = id` | `deal` in scope with `primaryContactId = id`; `lead` in scope with `convertedContactId = id` |
| Company | `leadId: null, accountId = id` | `contact` in scope with `accountId = id` and `leadId: null`; `deal` in scope with `accountId = id`; `lead` in scope with `convertedAccountId = id` |

- **`leadId: null` on the company and contact branches is the safety rule.** Without it, the links added by a conversion would leak lead notes.
- The branches are one `OR`, so an activity appears once. Filtering happens in SQL. Hidden items are not counted or hinted at.
- Archived contacts, deals and leads are included; they can still be opened. Parent and child companies are not gathered.
- Links are read live: a contact or deal that moves to another company takes its activities with it.
- Changes (audit rows) are only those of the record being viewed. Company, contact and source names inside them still resolve through the reader's own scope.
- `origin` is filled from the home, after the filter above has proved it visible: lead name, contact full name, deal title.

**How modules provide this.** Accounts, Contacts, Deals and Leads each export `viewWhere(user)`, which returns `{ companyId, ...ownerScope }`, or null without view on that module. `ActivitiesService` combines them in Prisma relation filters, the way `DealsService` uses `visibleAccountWhere`. It never queries those tables directly. The pure functions `timelineWhere(entity, id, scopes)` and `visibleWhere(scopes)` live in `activities/activity-access.ts`.

### 5.3 `RecordAccess`

`AccountsService`, `ContactsService` and `DealsService` implement the existing interface as `LeadsService` does.

- `assertCanView`: 403 without view, 404 outside scope; `readOnly` when archived.
- `lockForChange`: needs edit; locks the row `FOR NO KEY UPDATE` by tenant and scope; 404 outside scope; 409 when archived. Give the existing row-lock helpers a mode, as `LeadsService.lockRow` has. A Won or Lost deal still takes activities.

`ActivitiesModule` imports Leads, Accounts, Contacts, Deals, LeadSources and Audit. None of them imports it. An exhaustive `switch` over `entity` picks the service.

### 5.4 Paging, exactly

Two sources are merged: activities (`A`, by `occurredAt`) and audit rows (`H`, by `createdAt`). Both are stored to the millisecond, so a JS date holds them exactly.

- **Order:** `at` descending; on a tie, `A` before `H`; then `id` ascending. Postgres and lower-case string comparison order UUIDs the same way.
- **Cursor:** the last item returned, as `<at ISO with ms>_<A|H>_<uuid>`, e.g. `2026-12-17T10:04:00.000Z_A_3f…`. The client treats it as opaque. A real-date check runs after the regex.
- **Each source** reads `limit + 1` rows in that order, with this filter for a cursor `(t, s, i)`:

| Source being read | Cursor on `A` | Cursor on `H` |
| --- | --- | --- |
| `A` | `at < t`, or `at = t` and `id > i` | `at < t` |
| `H` | `at <= t` | `at < t`, or `at = t` and `id > i` |

- **Page:** merge, keep the first `limit`. `nextCursor` comes from the last kept **raw row** (before mapping) if anything was left over, otherwise null.
- A source is not read when it can't contribute: `H` with `show=ACTIVITIES`; `A` without `ACTIVITIES.view`.
- No page numbers and no total: a total over two filtered sources costs a full count and drifts while people work.
- New items never shift older pages. Changing an entry's time can move it across a page boundary, so the client drops repeats by `kind` and `id`, and every save reloads from the top.

Pure functions in `activities/timeline-page.ts`: `encodeCursor`, `parseCursor`, `afterCursor(source, cursor)`, `mergePage`. `AuditService.history` is replaced by `historySlice(user, entity, entityId, cursor, take, resolvers)`, which keeps its action list, user lookup and name resolvers and returns each item with its raw key. The resolvers are the same for every entity: accounts and contacts `resolveHistoryNames`, and `LeadSourcesService.namesByIds`.

### 5.5 Writes

As lead notes today: one transaction with `DEFAULT_TX_OPTIONS`, one retry on deadlock, the audit row in the same transaction. Text and subjects never enter an audit row or a log.

- **Create:** `lockForChange` on the record, then insert with exactly one link. `authorId` is the caller. No audit row: the entry itself says who and when.
- **Edit and delete:**
  1. Find the activity by id, tenant and `visibleWhere`; otherwise 404. Read its home.
  2. `lockForChange` on the home.
  3. Read it again by id, tenant and home link; 404 if it has gone.
  4. Check the person. Edit: the author only. Delete: the author, or someone with Delete on the home's module.
  5. Write, then audit.
- An edit that changes nothing writes nothing. Otherwise it sets `editedAt`.
- `actions` uses the same rules: false when the home is archived or a converted lead, and needs `ACTIVITIES.edit` plus edit on the home's module.
- The record's `updatedAt` does not change, as now.
- **Timezone:** `common/company-time.ts` exports `zonedToInstant(date, time, timeZone)`, built on `Intl`, with no new package. A clock time skipped by daylight saving moves forward; a repeated one uses the first.

**Lock order.** Plan 13's order stands (Lead, Account, Contact, Deal, then inserts). An activity write locks one record only, its home, then touches `Activity` and `AuditLog`. It conflicts with the `FOR UPDATE` taken by archive, convert and undo.

### 5.6 Conversion and undo

**After converting.** The lead's activities stay on the lead and become read-only, because `lockForChange` refuses a converted lead. They appear in the timelines of the new company, contact and deal for anyone who can see the lead. New entries go on the company, contact or deal. `linkLeadConversion` does not change and sets no `dealId`; the deal finds them through `convertedDealId`.

**Undo.**

- `DealsService.undoFacts` adds `_count: { activities: { where: notFromLead(ctx.leadId) } }`, and `otherRecords` becomes `counts.activities > 0`. Nothing else in `planUndo` changes: it already turns this into `OTHER_RECORDS`.
- Accounts and contacts already count activities this way; the new types are included without a change.
- So one call logged on the created deal keeps the deal, and through it the contact and company. Deleting that entry first makes the undo possible again.
- A kept company, contact or deal keeps its own activities. The lead's activities lose the added links, as now, and can be edited again.
- A race is safe both ways. If the undo holds the row lock first, the save gets a 404 after the record is deleted. If the save is first, the undo counts it. The `RESTRICT` foreign key is the backstop.

### 5.7 Audit

| Action (`<e>` = `lead`, `account`, `contact`, `deal`) | Payload |
| --- | --- |
| `<e>.activity_edited` | `after: { activityId, authorId, type }` |
| `<e>.activity_deleted` | `before: { activityId, authorId, type }` |

- `entityId` is the home. All eight join `ACTION_ENTITY` and `RECORD_HISTORY_ACTIONS`.
- `lead.note_edited` and `lead.note_deleted` are no longer written, but stay in the types and the lead's list. Stored rows show as `ACTIVITY_EDITED` and `ACTIVITY_DELETED` with `activityType: 'NOTE'`.
- Logs: `[activities:add] actor entity record activity type`, ids and codes only.

**Events:** none. Nothing consumes them yet.

### 5.8 Invariants that apply (architecture.md)

- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter."
- "Activities and tasks link to core records through typed nullable FKs, with a DB CHECK that at least one link is present (tasks may be standalone)." `Activity_one_home` is stricter.
- "`DealStageHistory` and `AuditLog` are append-only — no update or delete paths…"
- "…Any feature that links new records to a company, contact or deal must add them to that module's `undoFacts`."
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables."
- "Every RTK Query mutation defines correct `invalidatesTags`."

## 6. Frontend contract

Paths are `client/src/...`. Nothing to install. No new routes, and no `dark:` classes or raw colours in new code.

### 6.1 RTK Query: `store/api/activitiesApi.ts` (replaces `leadNotesApi.ts`)

| Endpoint | Tags |
| --- | --- |
| `getTimeline`, an `infiniteQuery` over `{ entity, id, show }`; page param `string \| null`, starting at null | provides `Activity` with id `<entity>:<id>` and the record's own tag; for leads also `Lead` with id `HISTORY:<id>`, which files and status changes already invalidate |
| `addActivity`, `updateActivity`, `deleteActivity` | invalidate the whole `Activity` type, because one entry shows on several records |

- Use `refetchOnMountOrArgChange: true`, as the lead's Activity tab does now.
- Remove `getLeadActivity`, `getAccountHistory`, `getContactHistory`, `getDealHistory` and their types.
- In `leadsApi` and `leadConversionApi`, replace `{ type: "Activity", id: "LEAD:…" }` with `"Activity"`.

### 6.2 Components (`components/activities/`)

| Component | Job |
| --- | --- |
| `ActivityTimeline` (the name planned in `ui-registry.md`) | `LeadActivity` made general: day headings, clock times in the company's timezone, markers, loads more near the end. Renders activities and changes |
| `ActivityEntry` | One activity: who and what, subject, text, origin link, "edited", and the Edit / Delete menu |
| `ActivityComposer` | Note box and **Add note**, as in `LeadNotes` (draft kept on failure, Ctrl/Cmd+Enter, optional attach button), plus **Log call**, **Log meeting**, **Log email** as small outline buttons with icons |
| `ActivityDialog` | Log or edit (6.3) |
| `DeleteActivityDialog` | The `AlertDialog` from `LeadNotes`: "Delete this call?" / "It will be permanently deleted." |
| `RecordActivity` | The tab: composer when allowed, then `ActivityTimeline`. Holds the two dialogs |

- `LeadNotes` becomes `LeadConversation`: the lead Overview panel, with composer and entries from `show=ACTIVITIES`, in today's compact list look, with **Show older**. Heading "Notes and calls".
- `LeadActivity` and the `RecordHistory` list are removed. `HistoryEntry` stays; its verb for the two activity actions is "edited a call", "deleted a note" and so on.
- The page scrolls, not a box inside it, so the composer and the timeline read as one. Keep the guard that stops a dropped file from navigating away.
- `lib/company-time.ts`: the day and clock formatters now in `LeadActivity`, plus `companyParts(at, timeZone)` giving `{ date, time }` for the dialog.
- Dialogs use `useExitableDialog` and close in the effect cleanup, as elsewhere.

**Words:** "Sara added a note", "Sara logged a call", "Sara logged a meeting: VAT review", "Sara logged an email: Price list". Origin as muted text with a link: "on the lead Ali Khan", "on the contact …", "on the deal …". Companies link to `/companies/:id`.

### 6.3 `ActivityDialog`

`Dialog`, one column. Titles: "Log a call", "Log a meeting", "Log an email", or "Edit call" and so on.

1. The record as a real read-only field, in the style of `ConvertLeadDialog`, labelled Lead, Company, Contact or Deal.
2. **Date** (`DatePicker`, required, max today) and **Time** (`Input type="time"`) side by side. They start at now in the company's timezone, or at the saved time when editing.
3. **Subject** (meeting and email only, optional).
4. **What was discussed?** (call, meeting) or **What was it about?** (email): `Textarea`, required.
5. **Cancel** and a solid blue **Save call**, **Save meeting**, **Save email**; "Saving…" while busy.

Editing a note shows only the record and the text. Edit sends only changed fields, with date and time together. Server errors go beside the field with `role="alert"`. After saving: toast "Call saved". This matters for an older date, which may land further down the list.

### 6.4 Pages

| Page | Change |
| --- | --- |
| Company | Tabs: Overview, **Activity**, Contacts, Deals, Lead records. History goes |
| Contact | Tabs: Overview, **Activity**, Lead records. History goes |
| Deal | The Activity tab shows `RecordActivity` |
| Lead | Overview shows `LeadConversation`. The Activity tab shows `RecordActivity` without the composer, so there is only one note box |
| Lead records tab (`ConvertedLeadRecords`) | Keeps **Open lead** and the lead's files until 16. Its notes go, because they are now in Activity |

The composer shows when the record's `actions.edit` and `ACTIVITIES.create` are both true (leads: `actions.addNote`, unchanged). Use `usePermission`, as these pages do. Entry menus follow the server's `actions`.

### 6.5 Small changes

- `leadNextStep` takes `{ type, authorName, at }` of the newest activity: "Last call by Sara, 2 hours ago."
- `UndoConversionDialog`, `OTHER_RECORDS`: "It has its own notes, calls, files or other records."

### 6.6 States

- Loading: the skeleton from `LeadActivity`.
- First load failed: "Could not load activity." with Retry. A later page failed: "Could not load more activity." with Retry, keeping the rows.
- Empty: "Nothing here yet." Without `ACTIVITIES.view` the same list shows changes only, without a message.

## 7. Tests

Lean testing (developer decision): pure unit specs only, no database or e2e tests.

- `timeline-page.spec.ts`: cursor round trip and bad cursors; every cell of the filter table; merging with equal times across and within sources; a page ending inside a tie; walking a mixed list page by page gives every item once, in order; exactly `limit` items gives a null cursor.
- `activity-access.spec.ts`: each row of the table in 5.2; a null scope drops its branch; company and contact branches always carry `leadId: null`; the home of each link shape; edit and delete for author, non-author, Delete holder, archived home and converted lead.
- `company-time.spec.ts`: Dubai, a zone with daylight saving (skipped and repeated hour), an impossible date.
- `audit.spec.ts`: the new actions, payloads without text, and old `lead.note_*` rows shown as notes.
- `undo-plan.spec.ts` already covers `OTHER_RECORDS` on a deal.

**Manual (developer)**

1. On a deal, log a call for yesterday at 3 pm, add a note, log a meeting and an email with subjects. Each sits under the right day and time.
2. Open the deal's company and main contact: the same entries are there with "on the deal …", and the link opens the deal.
3. Edit your own call: it shows "edited", and the change is listed on the deal. Someone else's entry has no Edit.
4. Choose a time later today: it is refused beside the time.
5. Add notes and a call on a lead, then convert it. They appear on the new company, contact and deal, and can't be changed.
6. Undo that conversion: it works, and the lead's entries can be edited again. Convert once more, log a call on the new deal, and try to undo: deal, contact and company stay, with the reason. Delete the call: undo works.
7. As a salesperson who owns a company but not one of its deals or its lead: the Activity tab shows nothing from that deal or lead.
8. As Service staff: a company's Activity shows entries from the company and its contacts, none from deals or leads, and no note box (see question 1).
9. Archive a company: its entries can be read, with no note box and no menus.
10. Scroll a record with more than 40 entries: older ones load, none twice. Try it on a phone as well.

**Deferred to the combined test pass:** every route per role and scope, other-tenant ids, the three checks in section 3, and real races (save against archive, reassign, convert and undo).

## 8. Work split

1. `db-schema`: schema, migration, seed, generate the client.
2. In parallel, both against this file:
   - `backend-api`: `RecordAccess` and `viewWhere` on the three services; audit; timeline and writes; remove the old routes; deal `undoFacts`; specs.
   - `frontend-ui`: types, slice, components, the four pages, removals.
3. `test-writer`: not run.
4. Typecheck, lint, build and unit tests; the developer's manual test; one `invariant-reviewer` pass (focus: 5.1, 5.2, 5.4, 5.5, 5.6).
5. `docs-keeper`: build plan, tracker, registry. The orchestrator updates `architecture.md` (the notes and files section, the conversion flow line, `RecordAccess`), `db-schema.md` (`dealId`, the three checks) and `code-standards.md` (the timeline as the one list with a cursor).

The server and client go live together, because the old history and notes routes are removed.

## 9. Questions, answered

The developer accepted both recommendations on 2026-12-17: only people who can edit a record can add entries to it, and nothing that has not happened yet can be logged.

1. **Can Service staff add notes and calls on companies and contacts?** Their role may add activities, but may only view companies and contacts. Lead notes need edit rights on the lead. **Recommended: not yet.** Keep one rule for everyone: you can add entries to records you can edit. They can read everything logged on companies and contacts. Look at it again in feature 24, when they get their own client work. Saying yes is a small change on the server and in the pages.
2. **Can staff enter a meeting that has not happened yet?** **Recommended: no.** Activity records what happened. Planned work comes with tasks and follow-ups in feature 15, which also brings reminders.

### Settled here

- Activity visibility follows the record it was logged on, not the author and not the ACTIVITIES scope.
- One tab, "Activity", replaces History, so there are not two lists of the same record.
- A call with a company's contact is logged on the contact; it shows on the company too.
- Every entry needs text. Only meetings and emails have a subject.
- All edits use the dialog, notes included. Today a lead note is edited in place.

### Conflicts in the docs

| Docs say | This plan |
| --- | --- |
| code-standards, architecture: lists return `{ items, total, page, limit }` | The timeline returns `{ items, nextCursor }` (5.4) |
| ui-rules, db-schema: the tab is called Timeline; the built tabs say Activity and History | "Activity", as on leads and deals |
| plan 10: 14 adds `lastContactedAt`; build-plan and db-schema don't list it | Not added; the latest activity gives it |
| plan 10: the ACTIVITIES scope is decided in 14 | Not used (5.1) |
| architecture, conversion flow: lead activities are "re-pointed" by added links | The links stay, but visibility follows the lead (5.1) |
| architecture invariant and db-schema: at least one link | Stricter: exactly one home (section 3) |
| plan 11a: notes keep the company and contact; nothing yet for the deal | Added for the deal (5.6) |
| code-standards, db-schema, CLAUDE.md: `prisma migrate dev` | Hand-written SQL and `migrate deploy`, as in features 08 to 13 |
| architecture, quotation flow: sending a quotation logs an Activity | Left to 19; it fits this model as an `EMAIL` on the deal |
