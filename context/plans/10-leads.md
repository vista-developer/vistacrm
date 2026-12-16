# 10 Leads

Build-plan item: Phase 3, feature 10. Model, API and pages for leads.

**Status of this contract:** final. Developer answers, 2026-12-16: 1A, 3A, 4A, 5A, 6A. For question 2 the developer kept "What they need" and added form answers, notes, attachments and a new detail page design. Sections 3 to 8 reflect them.

**Built against the shipped 06 to 09 code**, which wins where a plan or doc differs. The service template is `ContactsService`; the screen template is `components/contacts/*`. "As contacts" below means: copy that behaviour, do not redesign it.

---

## 1. Goal

A **Leads** page lists people who may become clients. Staff can add a lead with a name, a phone or email, a source and tags, and see it in a dense list with search, filters, sorting and pagination. While they type, the form warns if the same person or company already exists as a lead, a contact or a company. A lead moves through New, Attempted to contact, Contacted, Qualified and Unqualified (with a reason). It has one person it is **Assigned to**; people with the permission can choose that person when adding the lead and **Reassign** it later, one at a time or in bulk. Leads can be archived and restored, and every change shows in History. Leads are also included when a user's records are handed over, and in tag merge, delete and usage counts.

The lead page is built around the conversation: who this is, what they need (including the questions and answers of an online form), buttons to call, message or email them, a clickable status path, notes and files. Staff can write, edit and delete notes, and upload, preview, download and delete files.

## 2. Scope

**In**
- `Lead` model, CRUD without hard delete, archive and unarchive, statuses, list filters.
- Duplicate warning against leads, contacts and companies.
- Source picker, `GET /lead-sources/options`, inactive-source rules.
- Tags on leads; one `TagsService.replaceLinks` used by accounts, contacts and leads (review note carried over from 09).
- Leads in Reassign and in user handover.
- Form answers: stored, returned and displayed. Only the dev seed writes them now.
- Notes on leads, on the `Activity` model.
- Files on leads, on the `Attachment` model, with private storage.
- The lead detail page (6.6).
- Audit, History, navigation, permissions.

**Out, with the feature that owns it**

| Left out | Owner |
| --- | --- |
| Conversion, setting `CONVERTED`, `converted*` columns | 11 |
| Estimated value, probability, expected close date, lost reason for a sale | 13 Deals |
| Logging calls, meetings and emails, the combined timeline, notes on contacts, companies and deals, `lastContactedAt` | 14 |
| Files on contacts, companies and deals, S3 storage, clean-up job for leftover files | 16 |
| Follow-ups, `nextFollowUpAt`, reminders | 15, 16 |
| CSV import and export | 27 |
| Meta lead ads, inbound webhooks, default person for automatic leads | after 10, not yet in build-plan |
| Lead number, bulk status change | not now (answers 4A, 6A); bulk status is worth revisiting with automatic leads |
| Created/updated date-range filters, saved filters, kanban, bulk delete | not planned here |
| vistamanage leasing fields (office type, size, floor, move-in, lease duration, location), nationality, industry, currency | dropped: not useful here, or they belong to the Company record |

**Ready for automatic leads without building them**
- *No second lead from a repeated delivery:* `Lead.intakeKey` is unique per company. A channel writes a stable key (for example `meta:<leadgen id>`); the second insert fails with P2002 and the channel treats it as already received.
- *No human creator:* `createdById` is nullable, allowed only when `intakeKey` is set. The UI shows "Added automatically".
- *Messy data is kept:* an unusable phone or email is stored as received, with its normalized column null, so no lead is lost. Only staff forms validate strictly.
- *Right source:* Meta finds its source by `systemKey`; `sourceId` may be null in the database.
- *Questions and answers have a place:* `Lead.intakeAnswers`. The channel writes the custom questions there; name, email, phone, company and job title go into their own columns.
- Page, form, campaign and ad ids go on a later intake record, not on `Lead`.

## 3. Prisma changes

```prisma
enum LeadStatus {
  NEW
  ATC // Attempted to contact
  CONTACTED
  QUALIFIED
  UNQUALIFIED
  CONVERTED // set only by the conversion flow (11)
}

enum LeadUnqualifiedReason {
  NOT_INTERESTED
  NO_BUDGET
  SERVICE_NOT_OFFERED
  CHOSE_ANOTHER_FIRM
  UNREACHABLE
  DUPLICATE
  INVALID_DETAILS
  OTHER
}

model Lead {
  id                    String                 @id @default(uuid()) @db.Uuid
  companyId             String                 @db.Uuid
  ownerId               String                 @db.Uuid
  // Null only for a lead that arrived automatically (then intakeKey is set).
  createdById           String?                @db.Uuid
  // Null only for an automatic lead with no known source.
  sourceId              String?                @db.Uuid
  name                  String
  companyName           String?
  normalizedCompanyName String?
  jobTitle              String?
  // As entered or received. May be unusable on an automatic lead.
  email                 String?
  normalizedEmail       String?
  phone                 String?
  normalizedPhone       String?
  // From the email; null for free-mail addresses.
  normalizedDomain      String?
  requirement           String?
  // Online form answers in form order: [{ question, answer }], as received.
  intakeAnswers         Json?
  status                LeadStatus             @default(NEW)
  unqualifiedReason     LeadUnqualifiedReason?
  unqualifiedNote       String?
  // Stable id of an automatic delivery, so a repeat creates no second lead.
  intakeKey             String?
  archivedAt            DateTime?              @db.Timestamptz(3)
  createdAt             DateTime               @default(now()) @db.Timestamptz(3)
  updatedAt             DateTime               @updatedAt @db.Timestamptz(3)

  company   Company     @relation(fields: [companyId], references: [id], onDelete: Restrict)
  owner     User        @relation("LeadOwner", fields: [ownerId], references: [id], onDelete: Restrict)
  createdBy User?       @relation("LeadCreator", fields: [createdById], references: [id], onDelete: Restrict)
  source    LeadSource? @relation(fields: [sourceId], references: [id], onDelete: Restrict)
  tags        EntityTag[]
  activities  Activity[]
  attachments Attachment[]

  @@unique([companyId, intakeKey])
  @@index([companyId, ownerId])
  @@index([companyId, archivedAt])
  @@index([companyId, createdAt])
  @@index([companyId, status])
  @@index([companyId, normalizedEmail])
  @@index([companyId, normalizedPhone])
  @@index([companyId, normalizedDomain])
  @@index([companyId, normalizedCompanyName])
  @@index([sourceId])
}

enum ActivityType {
  CALL
  MEETING
  EMAIL
  NOTE
}

// Feature 10 writes NOTE only. Later features add accountId, contactId and dealId.
model Activity {
  id         String       @id @default(uuid()) @db.Uuid
  companyId  String       @db.Uuid
  type       ActivityType
  subject    String?
  body       String?
  occurredAt DateTime     @default(now()) @db.Timestamptz(3)
  authorId   String       @db.Uuid
  leadId     String?      @db.Uuid
  // Set when the author changes the text.
  editedAt   DateTime?    @db.Timestamptz(3)
  createdAt  DateTime     @default(now()) @db.Timestamptz(3)
  updatedAt  DateTime     @updatedAt @db.Timestamptz(3)

  company Company @relation(fields: [companyId], references: [id], onDelete: Restrict)
  author  User    @relation("ActivityAuthor", fields: [authorId], references: [id], onDelete: Restrict)
  lead    Lead?   @relation(fields: [leadId], references: [id], onDelete: Restrict)

  @@index([leadId, occurredAt])
  @@index([companyId, occurredAt])
  @@index([authorId])
}

model Attachment {
  id           String   @id @default(uuid()) @db.Uuid
  companyId    String   @db.Uuid
  // Path inside private storage. Never returned by the API.
  storageKey   String   @unique
  fileName     String
  contentType  String
  byteSize     Int
  uploadedById String   @db.Uuid
  leadId       String?  @db.Uuid
  createdAt    DateTime @default(now()) @db.Timestamptz(3)

  company    Company @relation(fields: [companyId], references: [id], onDelete: Restrict)
  uploadedBy User    @relation("AttachmentUploader", fields: [uploadedById], references: [id], onDelete: Restrict)
  lead       Lead?   @relation(fields: [leadId], references: [id], onDelete: Restrict)

  @@index([leadId, createdAt])
  @@index([companyId])
  @@index([uploadedById])
}
```

- `EntityTag`: add `leadId String? @db.Uuid`, relation `onDelete: Cascade`, `@@unique([tagId, leadId])`, `@@index([leadId])`.
- `AuditEntity`: add `LEAD`.
- Back relations on `Company`, `User` (`ownedLeads`, `createdLeads`, `activities`, `uploadedAttachments`) and `LeadSource` (`leads`).
- Email, phone and company name are **not** unique: one person can enquire twice. The duplicate check warns.
- No money column. No partial index. No change to `PermissionModule` or seeded role rows: LEADS is already there.

**Migrations** (timestamps after `20261216090100`)

1. `20261216150000_add_leads_notes_attachments`: all models and enums above, generated with `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`, run from `server/`. Read the SQL before applying. It must contain **no `DROP`**: diff may try to drop the raw partial index `Contact_one_primary_per_account`; remove that line if it appears.
2. `20261216150100_add_leads_notes_attachments_constraints`: raw SQL.

```sql
ALTER TABLE "Lead"
  ADD CONSTRAINT "Lead_name_not_blank" CHECK (btrim("name") <> ''),
  ADD CONSTRAINT "Lead_email_normalized" CHECK (
    "normalizedEmail" IS NULL OR ("email" IS NOT NULL AND "normalizedEmail" = lower("normalizedEmail"))),
  ADD CONSTRAINT "Lead_phone_normalized" CHECK (
    "normalizedPhone" IS NULL OR ("phone" IS NOT NULL AND "normalizedPhone" ~ '^\+[1-9][0-9]{6,14}$')),
  ADD CONSTRAINT "Lead_creator_or_intake" CHECK ("createdById" IS NOT NULL OR "intakeKey" IS NOT NULL),
  ADD CONSTRAINT "Lead_intake_key_not_blank" CHECK ("intakeKey" IS NULL OR btrim("intakeKey") <> ''),
  ADD CONSTRAINT "Lead_unqualified_reason" CHECK (("status" = 'UNQUALIFIED') = ("unqualifiedReason" IS NOT NULL)),
  ADD CONSTRAINT "Lead_unqualified_note" CHECK ("unqualifiedNote" IS NULL OR "unqualifiedReason" IS NOT NULL),
  ADD CONSTRAINT "Lead_other_needs_note" CHECK (
    "unqualifiedReason" IS DISTINCT FROM 'OTHER' OR btrim(coalesce("unqualifiedNote", '')) <> ''),
  -- CASE, because jsonb_array_length fails on anything but an array.
  ADD CONSTRAINT "Lead_intake_answers_shape" CHECK (
    "intakeAnswers" IS NULL OR CASE WHEN jsonb_typeof("intakeAnswers") = 'array'
      THEN jsonb_array_length("intakeAnswers") <= 50 AND octet_length("intakeAnswers"::text) <= 65536
      ELSE false END);

ALTER TABLE "Activity"
  ADD CONSTRAINT "Activity_has_link" CHECK (num_nonnulls("leadId") >= 1),
  ADD CONSTRAINT "Activity_note_has_body" CHECK ("type" <> 'NOTE' OR btrim(coalesce("body", '')) <> '');

ALTER TABLE "Attachment"
  ADD CONSTRAINT "Attachment_has_link" CHECK (num_nonnulls("leadId") >= 1),
  ADD CONSTRAINT "Attachment_file_name_not_blank" CHECK (btrim("fileName") <> ''),
  ADD CONSTRAINT "Attachment_size" CHECK ("byteSize" BETWEEN 1 AND 10485760);

ALTER TABLE "EntityTag"
  DROP CONSTRAINT "EntityTag_exactly_one_link",
  ADD CONSTRAINT "EntityTag_exactly_one_link" CHECK (num_nonnulls("accountId", "contactId", "leadId") = 1);
```

The link checks say "at least one", not "exactly one": architecture.md adds links on conversion and does not rewrite them. Later features replace each check in one `ALTER TABLE` when they add a link column. An empty `intakeAnswers` is stored as SQL NULL (`Prisma.DbNull`), never JSON `null`.

The new `AuditEntity` value must not be used in either migration. Apply with `migrate deploy`, then `generate`. Never `migrate reset` or `db push`.

**Seed:** `prisma/seed/seed-dev-leads.ts`, dev only, idempotent, wired in `seed.ts` after contacts. About 12 leads: `.example` domains, phones `+9715055503xx`, every status except `CONVERTED`, several owners, sources and tags, one archived, one `UNQUALIFIED` with `OTHER` and a note, one sharing its email with a seeded contact, and one sharing its company name with a seeded company.
- Three automatic leads: source "Meta Ads" (found by `systemKey`), `createdById` null, `intakeKey` `seed:lead-1` and so on, and 3 to 6 answers with raw keys such as `what_service_are_you_looking_for` / `corporate_tax_registration`, one long free-text answer, and one unusable phone.
- Notes on four leads, by different authors, one edited and one of several lines.
- **No files.** A row without a real file on disk would look broken. Test files are uploaded by hand.

## 4. API contract

Envelope, pagination and error shapes are unchanged. `:id` uses `ParseUUIDPipe` v4. Static paths are declared before `:id`.

### 4.1 Types (mirrored in `client/src/types/index.ts`)

```ts
type LeadStatus = "NEW" | "ATC" | "CONTACTED" | "QUALIFIED" | "UNQUALIFIED" | "CONVERTED";
type LeadUnqualifiedReason = "NOT_INTERESTED" | "NO_BUDGET" | "SERVICE_NOT_OFFERED"
  | "CHOSE_ANOTHER_FIRM" | "UNREACHABLE" | "DUPLICATE" | "INVALID_DETAILS" | "OTHER";
type LeadSourceOption = { id: string; name: string; isActive: boolean };

type LeadListItem = {
  id: string; name: string; companyName: string | null; jobTitle: string | null;
  email: string | null; phone: string | null;
  status: LeadStatus; source: LeadSourceOption | null;
  owner: UserRef; tags: TagRef[];
  archivedAt: string | null; createdAt: string; updatedAt: string;
  actions: { edit: boolean; reassign: boolean; archive: boolean; unarchive: boolean };
};
type LeadDetail = LeadListItem & {
  requirement: string | null;
  intakeAnswers: { question: string; answer: string }[]; // as stored; [] when none
  phoneE164: string | null;  // usable number for tel: and WhatsApp; null when it is not
  unqualifiedReason: LeadUnqualifiedReason | null; unqualifiedNote: string | null;
  createdBy: UserRef | null; // null = added automatically
  actions: LeadListItem["actions"] & { addNote: boolean; addFile: boolean };
};

type LeadNote = {
  id: string; body: string; author: UserRef;
  createdAt: string; editedAt: string | null;
  actions: { edit: boolean; delete: boolean };
};
type LeadAttachment = {
  id: string; fileName: string; contentType: string; byteSize: number;
  uploadedBy: UserRef; createdAt: string;
  previewable: boolean; // PDF, JPG, PNG, WebP
  actions: { delete: boolean };
};

type LeadDuplicates = {
  matches: {
    entity: "LEAD" | "CONTACT" | "ACCOUNT";
    id: string; name: string;
    detail: string | null;          // company name (lead, contact) or domain (company)
    leadStatus: LeadStatus | null;  // leads only
    archived: boolean; owner: UserRef;
    reasons: ("EMAIL" | "PHONE" | "COMPANY_NAME" | "DOMAIN")[];
  }[];
  hiddenCount: number;
};
```

`ReassignEntity` becomes `"ACCOUNTS" | "CONTACTS" | "LEADS"`. `ManagedTag.usage` becomes `{ companies; contacts; leads }`. `intakeKey`, `storageKey` and the `normalized*` columns are never returned; `phoneE164` is the one exception, under its own name. `intakeAnswers` is in `LeadDetail` only, never in the list.

### 4.2 Constants

`LEAD_NAME_MAX_LENGTH` 160 (first plus last name of a contact), `LEAD_REQUIREMENT_MAX_LENGTH` 2000, `LEAD_UNQUALIFIED_NOTE_MAX_LENGTH` 500, `LEAD_DUPLICATES_MAX` 5, `LEAD_TAGS_MAX` 10, `INTAKE_ANSWERS_MAX` 50, `INTAKE_QUESTION_MAX_LENGTH` 300, `INTAKE_ANSWER_MAX_LENGTH` 2000, `NOTE_MAX_LENGTH` 5000, `ATTACHMENT_MAX_BYTES` 10 MB, `ATTACHMENTS_PER_RECORD_MAX` 20, `ATTACHMENT_FILE_NAME_MAX_LENGTH` 150. Reused: `ACCOUNT_NAME_MAX_LENGTH`, `CONTACT_JOB_TITLE_MAX_LENGTH`, `CONTACT_SEARCH_MAX_WORDS`. `REASSIGN_ENTITIES` gains `LEADS`.

### 4.3 Routes

| Method and path | `@RequirePermission` | Input | `data` |
| --- | --- | --- | --- |
| `GET /leads` | LEADS, view | `ListLeadsDto` | `{ items: LeadListItem[], total, page, limit }` |
| `GET /leads/duplicates` | LEADS, view | `CheckLeadDuplicatesDto` | `LeadDuplicates` |
| `GET /leads/:id` | LEADS, view | | `LeadDetail` |
| `GET /leads/:id/history` | LEADS, view | `HistoryQueryDto` | as contacts |
| `POST /leads` | LEADS, create | `CreateLeadDto` | `LeadDetail` (201) |
| `PATCH /leads/:id` | LEADS, edit | `UpdateLeadDto` | `LeadDetail` |
| `POST /leads/:id/archive` | LEADS, delete | `EmptyBodyDto` | `LeadDetail` (200) |
| `POST /leads/:id/unarchive` | LEADS, delete | `EmptyBodyDto` | `LeadDetail` (200) |
| `GET /lead-sources/options` | LEADS, view | `LeadSourceOptionsDto` | `{ items: LeadSourceOption[], total, page: 1, limit }` |
| `GET /leads/:leadId/notes` | ACTIVITIES, view | `ListNotesDto` | `{ items: LeadNote[], total, page, limit }`, newest first |
| `POST /leads/:leadId/notes` | ACTIVITIES, create | `NoteBodyDto` | `LeadNote` (201) |
| `PATCH /leads/:leadId/notes/:noteId` | ACTIVITIES, edit | `NoteBodyDto` | `LeadNote` |
| `DELETE /leads/:leadId/notes/:noteId` | ACTIVITIES, edit | `EmptyBodyDto` | `{ id }` |
| `GET /leads/:leadId/attachments` | LEADS, view | | `{ items: LeadAttachment[], total, page: 1, limit: 20 }`, newest first |
| `POST /leads/:leadId/attachments` | LEADS, edit | multipart, one part named `file`, no other field | `LeadAttachment` (201) |
| `GET /leads/:leadId/attachments/:attachmentId/file` | LEADS, view | | **file stream, no JSON envelope** |
| `DELETE /leads/:leadId/attachments/:attachmentId` | LEADS, edit | `EmptyBodyDto` | `{ id }` |

The notes routes live in the `activities` module and the file routes in the `attachments` module. The decorator is only the first gate; 5.11 and 5.12 add the lead checks.

Existing routes that accept `LEADS` through `REASSIGN_ENTITIES`, with no new path: reassign, handover, owned summary, assignee options, owner options.

### 4.4 DTOs

**`CreateLeadDto`**

| Field | Rules |
| --- | --- |
| `name` | required; `collapseSpaces`, `IsString`, `IsNotEmpty`, `MaxLength(160)` |
| `sourceId` | required; `IsUUID('4')` |
| `email` | optional, nullable; `emptyToNull`, `IsEmail({ allow_utf8_local_part: false })`, `MaxLength(254)` |
| `phone` | optional, nullable; `emptyToNull`, `IsString`, `MaxLength(40)`; the service runs `normalizePhone` |
| `companyName` | optional, nullable; `collapseToNull`, `IsString`, `MaxLength(200)` |
| `jobTitle` | optional, nullable; `emptyToNull`, `IsString`, `MaxLength(120)` |
| `requirement` | optional, nullable; `emptyToNull`, `IsString`, `MaxLength(2000)`; line breaks kept |
| `ownerId` | optional; `IsUUID('4')` |
| `tagIds`, `tagNames` | same rules as `CreateContactDto` |

`status`, `companyId`, `createdById`, `intakeKey`, `intakeAnswers` and `normalized*` are absent, so `forbidNonWhitelisted` rejects them. A new lead is always `NEW`.

**`UpdateLeadDto`**: the same fields, all optional, **without `ownerId`**. `undefined` = unchanged, `null` = clear. `name`, `sourceId`, `tagIds` and `tagNames` cannot be null (`ValidateIf(value !== undefined)`). Plus:

| Field | Rules |
| --- | --- |
| `status` | `ValidateIf(value !== undefined)`; `IsIn` the five values without `CONVERTED` |
| `unqualifiedReason` | `ValidateIf(value !== undefined)`; `IsEnum(LeadUnqualifiedReason)` |
| `unqualifiedNote` | optional, nullable; `emptyToNull`, `IsString`, `MaxLength(500)` |

**`ListLeadsDto`**: `page`, `limit` (max 100, default 25), `search` (max 120), `ownerIds`, `tagIds`, `sourceIds` (`toList`, UUID v4, max 50 each), `statuses` (`toList`, `IsIn` all six), `archived` (`toBool`, default false), `sort` in `name, -name, createdAt, -createdAt, updatedAt, -updatedAt` (default `-createdAt`). Search works as contacts: every word must match the name, company name, email or phone digits.

**`CheckLeadDuplicatesDto`**: `email` (max 254), `phone` (max 40), `companyName` (max 200), `excludeId` (UUID, a lead). All optional; an unusable email or phone is ignored, not rejected.

**`LeadSourceOptionsDto`**: `includeInactive` (`toBool`, default false).

**`ListNotesDto`**: `page` (default 1), `limit` (default 20, max 100). **`NoteBodyDto`**: `body`, required; trimmed, line breaks kept, `IsString`, `IsNotEmpty`, `MaxLength(5000)`.

### 4.5 Errors

| Case | Status | Field and message |
| --- | --- | --- |
| Neither phone nor email | 400 | `phone`: "Enter a phone number or an email" |
| Phone not valid | 400 | `phone`: same text as contacts |
| Source unknown, from another tenant, or newly chosen and inactive | 400 | `sourceId`: "Choose an active lead source" |
| `UNQUALIFIED` without a reason | 400 | `unqualifiedReason`: "Choose a reason" |
| `OTHER` without a note | 400 | `unqualifiedNote`: "Add a short note" |
| Reason or note sent for another status | 400 | `unqualifiedReason`: "A reason is only for unqualified leads" |
| Chosen owner not allowed | 400 | `ownerId`: the existing `lockAssignee` message |
| Someone else as `ownerId` without `LEADS.assign` | 403 | |
| Unknown or new tag, too many tags | as contacts | `tagIds` / `tagNames` |
| Empty update | 400 | as contacts |
| Duplicate check with no email, phone or company name | 400 | |
| Lead missing, other tenant, or out of scope | 404 | "Lead not found", identical in all three cases |
| Editing an archived lead; archive or unarchive twice | as contacts | |
| Editing a converted lead | 409 | "This lead is converted and can no longer be edited" |
| Deadlock after one retry | 409 | as contacts |
| Note or file missing, on another lead, or the lead is out of scope | 404 | "Note not found" / "File not found" / "Lead not found" |
| Editing someone else's note, or deleting it without `LEADS.delete` | 403 | |
| Adding, editing or deleting a note or file on an archived or converted lead | 409 | "Unarchive this lead to make changes" / "This lead is converted and can no longer be edited" |
| No file sent, or an empty file | 400 | `file`: "Choose a file" |
| Type not allowed, or the content does not match the extension | 400 | `file`: "Use a PDF, JPG, PNG, WebP, Word, Excel or CSV file" |
| File over 10 MB | 413 | the client shows "Files can be up to 10 MB" |
| Lead already has 20 files | 409 | "A lead can have up to 20 files" |
| Disk write failed | 500 | "The file could not be saved. Try again" |
| Row exists but the file is gone from disk | 404 | "This file is no longer available"; logged as an error with the attachment id |
| Deleting a source used by a lead | 409 | existing "This source is in use. Deactivate it instead" (P2003, already mapped) |

## 5. Service rules

### 5.1 Scope and permissions

- Every read and write uses `companyId` plus `ownerScope(user, LEADS, 'ownerId')`.
- Seeded roles stay as they are. Admin: whole company, everything. Manager: team; view, create, edit, reassign, no archive. Sales: own; view, create, edit. Service Staff: no leads.
- `actions` as contacts: `reassign` = assign permission and a scope wider than own; `archive` and `unarchive` = delete permission. `edit` is also false when archived or converted. `addFile` = `edit`; `addNote` = `edit` plus `ACTIVITIES.create`.

### 5.2 Create, in one transaction

1. Validate phone or email; compute `normalizedEmail`, `normalizedPhone`, `normalizedCompanyName` (`normalizeCompanyName`, empty becomes null) and `normalizedDomain` (`uniqueDomainOf` of the part after `@`).
2. Owner: absent or own id means the creator. Someone else: 403 without `LEADS.assign`, then `lockAssignee(tx, user, ownerId, [LEADS], 'ownerId')`. Add that last parameter to the existing method as `field = 'newOwnerId'`, so the error lands on the right input and existing callers stay unchanged.
3. Source: `LeadSourcesService.lockForUse(tx, companyId, sourceId)` selects the row `FOR SHARE` and returns `{ isActive }` or null. It must be active. The lock stops a deactivation or deletion between the check and the save.
4. Insert the lead, then `tags.replaceLinks`.
5. Audit `lead.created` with `after: { ownerId }`, then load the detail.

### 5.3 Update

- If `sourceId` was sent, lock the source first. Then lock the lead with the scoped `lockForAudit` (`SELECT … FOR UPDATE`) and read it. An inactive source is accepted only when it is already this lead's source.
- Guarded `updateMany` with scope, `archivedAt: null` and `status: { not: CONVERTED }`.
- Phone-or-email is checked only when `email` or `phone` is in the request. An automatic lead with neither can still change status.
- Changing `email` recomputes `normalizedEmail` and `normalizedDomain`; changing `companyName` recomputes its normalized value.
- Status rules go in a pure function, `resolveStatus(existing, dto)`. Any of the five statuses may follow any other. Entering `UNQUALIFIED` needs a reason; leaving it clears reason and note. While already unqualified, reason or note can be changed without sending `status`. Moving from `OTHER` to another reason keeps the note unless it is sent.
- Two people saving at once: the row lock orders them, the later save wins field by field, and History shows both.

### 5.4 Duplicate check

`LeadsService.duplicates` runs up to three checks in parallel:

1. **Leads:** own query on normalized email, phone, company name and domain; leaves out `excludeId`.
2. **Contacts**, only if the user has `CONTACTS.view` and there is an email or phone: `ContactsService.duplicates(user, { email, phone })`.
3. **Companies**, only if the user has `ACCOUNTS.view` and there is a company name or a usable domain: `AccountsService.duplicates(user, { name: companyName, website: domain })`. Map `NAME` to `COMPANY_NAME`.

Rules:
- Those two services do **not** check `view` themselves (their route guard does), so the leads service must. Without `view`, skip the check completely and reveal nothing.
- Each check returns at most 5 matches, in scope only, archived included. Order: leads, contacts, companies.
- `hiddenCount` is one sum over the checks that ran. It carries no type, name, owner or reason.
- It warns only. Saving is never blocked, and the server does not repeat the check on save.
- A free-mail domain is never a match reason.

### 5.5 One way to write tag links

```ts
type TagTarget = { accountId: string } | { contactId: string } | { leadId: string };
replaceLinks(tx, user, target: TagTarget, input: { tagIds?: string[]; tagNames?: string[] }): Promise<void>
```

- Does `resolve` (locks tags `FOR KEY SHARE` in id order, creates new names only with `LEADS.configure`), then deletes links not in the list, then `createMany({ skipDuplicates: true })`, always with `companyId`.
- The record row must already be written or locked in the same transaction. The caller has already checked scope.
- Accounts and contacts switch to it: their create moves tags **after** the insert, their update keeps its order. `resolve` becomes private. After this, `entityTag` writes exist only in `tags.service.ts`.
- Callers keep their own `diffTagsById` and audit, so History does not change.

Leads in tag management:
- `TAGGED_MODULES` gains `LEADS`; so do `countLinks`, `withUsage`, `countByTag`, `assertFullView`, its message ("every company, contact and lead") and the counts in the `tag.merged` and `tag.deleted` payloads.
- **The merge's `NOT EXISTS` gains `OR t."leadId" = s."leadId"`**, or merging fails on a lead that has both tags.

### 5.6 Reassign and handover

- `LeadsService` implements `OwnedRecords` (`reassign`, `ownedIds`, `countOwned`) as contacts and is registered in `OwnershipService.domains`. `withContacts` stays companies only.
- Archived leads follow the contacts rule. Converted leads can be moved, so a handover never leaves records behind.
- `noRecordsMoved` gets a label map with Lead/Leads instead of the two-way ternary.
- A new owner needs view and edit on LEADS. Service Staff are therefore not offered.

### 5.7 Lock order

Assignee `User`, `CompanyRole`, `LeadSource`, `Lead` (ids ascending), then `Tag` (ids ascending) and `EntityTag`, or `Activity` / `Attachment`. No disk access while a row is locked. Deadlock: retry once, then 409.

### 5.8 Audit and History

- Actions: `lead.created`, `lead.updated`, `lead.archived`, `lead.unarchived`, `lead.reassigned`, written in the same transaction as the change. A status change is `lead.updated`, because `historyActionOf` knows only these verbs.
- Allow-list: `name, companyName, jobTitle, email, phone, sourceId, requirement, status, unqualifiedReason, unqualifiedNote`, plus tags handled as for contacts. All are strings, so `diffFields` needs no change.
- `sourceId` is shown as the source's current name, or "Deleted source". Source names are visible to anyone who can see leads.
- Add LEAD to `AuditPayloads`, `ACTION_ENTITY`, `AUDIT_FIELD_ALLOW_LIST`, `RECORD_HISTORY_ACTIONS` and the `AuditService.history` union.
- Notes and files add four actions on the lead: `lead.note_edited`, `lead.note_deleted` (`{ noteId, authorId }`), `lead.file_added`, `lead.file_deleted` (`{ attachmentId, fileName }`). Adding a note writes no audit row: the note itself records who and when.
- **Note text never enters an audit row or a log.**
- `historyActionOf` maps the four verbs to new `HistoryAction` values `NOTE_EDITED`, `NOTE_DELETED`, `FILE_ADDED`, `FILE_DELETED`. `HistoryItem` gains `fileName: string | null`.
- `intakeAnswers` is not in the allow-list, because nobody can edit it.
- Logs carry ids and field names only, never a name, email, phone or file name.

### 5.9 Modules and events

`LeadsModule` imports Accounts, Contacts, Tags, LeadSources, Users and Audit, and exports `LeadsService`. `LeadSourcesModule` starts exporting its service. `OwnershipModule`, `ActivitiesModule` and `AttachmentsModule` import `LeadsModule`; leads import neither. `StorageModule` (`server/src/storage/`) provides the `STORAGE_PROVIDER` token. `/lead-sources/options` is declared before `:id`, ordered by `position`. Domain events: none; nothing consumes them yet.

### 5.10 Invariants that apply (architecture.md)

- "Every service method that touches owned records takes the current user and applies company + permission scope"
- "A record has exactly one owner; ownership changes go through the reassign flow and write `AuditLog`." `UpdateLeadDto` has no `ownerId`.
- "Duplicate detection normalizes email (lowercase/trim), phone (E.164-style digits) and domain (lowercase, no `www.`) before comparison"
- "Records are archived (`archivedAt`) rather than hard-deleted"
- "`DealStageHistory` and `AuditLog` are append-only"
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables."
- "Attachments stream only after permission + scope checks on the parent record."
- "Activities and tasks link to core records through typed nullable FKs, with a DB CHECK that at least one link is present"
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request."
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." The upload accepts no fields; its DTO is `EmptyBodyDto`.
- "Lead conversion is one transaction and is idempotent": 10 only refuses `CONVERTED` from a client and keeps converted leads read-only.

### 5.11 Notes

- **Boundary.** `LeadsService` implements a small interface, `RecordAccess`, in `common/types/record-access.ts`. Later contacts, companies and deals implement the same one.

```ts
interface RecordAccess {
  /** 403 without view; 404 when missing or out of scope. */
  assertCanView(user: AuthUser, id: string): Promise<{ readOnly: boolean }>;
  /** Needs edit. Locks the row FOR NO KEY UPDATE; 404 out of scope, 409 archived or converted. */
  lockForChange(tx: Prisma.TransactionClient, user: AuthUser, id: string): Promise<void>;
}
```

- Reading needs `ACTIVITIES.view` and the lead in the user's LEADS scope. Anyone who can see the lead sees all its notes, whoever wrote them. The scope of the ACTIVITIES row is not used here; 14 decides what it means for a list of activities.
- Adding needs `ACTIVITIES.create` and `lockForChange`. `authorId` is always the current user, `type` is `NOTE`.
- Editing: the author only, with `ACTIVITIES.edit`. Sets `editedAt`. An unchanged text writes nothing.
- Deleting: the author, or someone with `LEADS.delete`; both also need `ACTIVITIES.edit` (route) and `LEADS.edit` (`lockForChange`). The row is really deleted, with an audit row.
- Every note query filters on `id`, `companyId`, `leadId` and `type: NOTE`, so a note id from another lead is a 404. After a reassignment the old owner loses the notes with the lead.
- A note does not change the lead's `updatedAt`.

### 5.12 Files

**Storage.** `StorageProvider` has `save(key, data, contentType)`, `open(key)` returning a stream, and `delete(key)`. `LocalDiskStorage` is the only implementation now; S3 is another class behind the same token.
- Root is `STORAGE_PATH`. Add it to `validateEnv`: an absolute path, required in production; elsewhere it defaults to `private-uploads` in the server folder.
- Key: `attachments/{companyId}/leads/{leadId}/{uuid}.{ext}`. It is built by the server only. The provider resolves it and refuses anything outside the root.
- `save` writes `<name>.tmp` with the `wx` flag, then renames, so a half-written file never has a real name. Folders are created when needed, readable by the server user only.
- Add `/private-uploads/` to `server/.gitignore` **before** the first upload. No static route ever serves it.

**Parsing.** `FileInterceptor('file', …)` from `@nestjs/platform-express`: memory storage, `limits: { fileSize: ATTACHMENT_MAX_BYTES, files: 1, fields: 0 }`, `defParamCharset: 'utf8'` so Arabic names survive. Guards run first, so nobody without permission can make the server read a file. `multer` comes with that package. Its types are not installed, so declare a small local `UploadedFileData` type (`buffer`, `originalname`, `size`); no new package.

**Allowed types.** The extension picks the rule and the content must match it. The MIME type sent by the browser is ignored; the stored type comes from this table.

| Extension | Content check | Stored type |
| --- | --- | --- |
| `pdf` | starts with `%PDF-` | `application/pdf` |
| `jpg`, `jpeg` | JPEG signature | `image/jpeg` |
| `png` | PNG signature | `image/png` |
| `webp` | `RIFF` … `WEBP` | `image/webp` |
| `docx`, `xlsx` | ZIP signature, contains `word/document.xml` or `xl/workbook.xml`, and no `vbaProject.bin` | the Office type |
| `doc`, `xls` | OLE signature and the UTF-16 stream name `WordDocument`, or `Workbook` / `Book` | `application/msword`, `application/vnd.ms-excel` |
| `csv` | no NUL or other control bytes except tab and line breaks | `text/csv` |

This is a pure function, `detectFileType(name, buffer)`. SVG, HTML, ZIP, macro files and password-protected `docx`/`xlsx` are refused. It checks the type, not for viruses.

**File name.** `cleanFileName`: last path part only, Unicode NFC, control and text-direction characters removed, spaces collapsed, cut to 150 characters keeping the extension. Empty becomes `file.<ext>`. It is display text and never part of the path.

**Upload order**
1. `assertCanView`, refuse a read-only lead, then check type and name. Nothing is on disk yet.
2. Save the file, outside any transaction.
3. Transaction: `lockForChange`, count (the lock makes the limit of 20 exact), insert the row, audit.
4. If step 3 fails, look the row up by id. Row absent: delete the file. Row present (the commit succeeded but the answer was lost): keep it. Lookup fails: keep the file and log it.

A crash between 2 and 3 leaves a private file with no row. Nobody can reach it and it only costs space. On start, the provider deletes `.tmp` files older than 24 hours. Finding complete leftovers is left to 16: deleting files because a database does not know them is dangerous if the folder and database are ever mismatched.

**Delete order.** Transaction with `lockForChange`, row delete and audit; after commit, delete the file. If that fails, log the attachment id and answer success. Who may delete: the uploader or someone with `LEADS.delete`, both with `LEADS.edit`.

**Download.** `assertCanView`, find the row by `id`, `companyId` and `leadId`, open the file before sending headers, return a `StreamableFile`. Allowed on archived and converted leads. Headers: stored `Content-Type`, `Content-Length`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, `Content-Security-Policy: default-src 'none'; sandbox`, and `Content-Disposition` with an ASCII fallback plus `filename*=UTF-8''…`: `inline` for PDF and the three image types, otherwise `attachment`.

**Envelope.** `ResponseInterceptor` must return a `StreamableFile` untouched; today it would wrap it. Errors keep the JSON envelope.

### 5.13 Form answers

- `readIntakeAnswers(value)`, a pure function, turns stored JSON into the typed array and drops anything malformed, so bad data cannot break the page.
- `toIntakeAnswers(input)`, next to it, is the only way to write: trims, joins several values with ", ", drops empty pairs, applies the limits in 4.2. Meta intake will use it later; nothing calls it yet except its unit spec.
- Values are stored as received. Making them readable is display only (6.6).

## 6. Frontend contract

### 6.1 RTK Query

`client/src/store/api/leadsApi.ts`, same tag layout as `contactsApi`:

| Endpoint | provides / invalidates |
| --- | --- |
| `listLeads` | provides `Lead LIST` and each id |
| `getLead` | provides `Lead id` |
| `getLeadActivity` | fetches History in batches of 20 and provides `Lead id` plus `Lead` with id `HISTORY:<leadId>` |
| `checkLeadDuplicates` | provides `Lead DUPLICATES` |
| `createLead` | invalidates `Lead LIST`, `Lead DUPLICATES`, the owned-records tag, `Tag` as contacts |
| `updateLead` | invalidates `Lead id`, `LIST`, `DUPLICATES`, `Tag` as contacts |
| `archiveLead`, `unarchiveLead` | invalidate `Lead id`, `LIST`, `DUPLICATES`, the owned-records tag |

`client/src/store/api/leadNotesApi.ts` and `leadAttachmentsApi.ts`:

| Endpoint | provides / invalidates |
| --- | --- |
| `listLeadNotes({ leadId, page, limit })` | provides `Activity` with id `LEAD:<leadId>` |
| `addLeadNote`, `updateLeadNote`, `deleteLeadNote` | invalidate that tag |
| `listLeadAttachments(leadId)` | provides `Attachment` with id `LEAD:<leadId>` |
| `uploadLeadAttachment({ leadId, file })` | body is a `FormData`; do not set `Content-Type`; invalidates that tag |
| `deleteLeadAttachment` | invalidates that tag |
| `openLeadAttachment({ leadId, id })` | a **mutation**, so nothing is cached; returns an object URL string |

Notes, files, status and lead edits also refetch an open History (`Lead` with id `HISTORY:<leadId>`).

**How files pass through the existing client.** `baseApi` expects the envelope, so `openLeadAttachment` uses a `responseHandler`: on success it returns `{ success: true, data: URL.createObjectURL(await response.blob()) }`, otherwise `response.json()`. The bearer token, token refresh and error handling then work unchanged, `baseApi` is not edited, no component calls `fetch`, and Redux holds a string rather than a Blob. The caller revokes the URL when the preview closes, or shortly after a download starts. `lib/download.ts` clicks a temporary link with `download={fileName}`.

Changes elsewhere:
- `leadSourcesApi`: `listLeadSourceOptions({ includeInactive })` provides `LeadSource OPTIONS`. Create, update, order and delete also invalidate it; update also invalidates `Lead`, because a rename shows on rows.
- `ownershipApi` `AFTER_MOVE` and `tagsApi` update, merge and delete also invalidate `Lead`.
- Account and contact create, update, archive and unarchive also invalidate `Lead DUPLICATES`.

### 6.2 Navigation and pages

- `NAV_ITEMS`: **Leads**, `/leads`, after Dashboard, `Target02Icon`, tone `rose`, `LEADS.view`, `mobilePrimary: true`. Add `PAGE_META`.
- `client/src/app/(protected)/leads/page.tsx` and `leads/[id]/page.tsx`, with `PermissionGate`, `AccessDenied`, `Suspense` and the `ListPageLayout` fallback, as contacts.

### 6.3 Components (`client/src/components/leads/`)

| Component | Notes |
| --- | --- |
| `LeadsManagement` | as `ContactsManagement`: URL state `q, page, size, sort, view=archived, status, source, owner, tag` |
| `LeadFilters` | inline panel; `MultiFilterSelect` for Status and Source (inactive ones included, marked "Inactive"), `OwnerFilterSelect` (LEADS), `TagFilterSelect` |
| `LeadTable` | columns Name (job title below), Company, Phone, Email, Status, Source, Assigned to, Tags, Added; column choice stored in `vista.leads.columns`; Email hidden at first |
| `LeadDetailView` and its parts | see 6.6 |
| `LeadFormSheet` | add and edit |
| `LeadSourceSelect` | active sources in admin order, plus this lead's own inactive source |
| `LeadStatusBadge` | solid badge per status, white text and icon (developer decision, 2026-12-16) |
| `LeadStatusMenu` | the five statuses in the list's row menu; choosing Unqualified opens the dialog |
| `UnqualifyLeadDialog` | reason select and note; the note is required for Other |
| `ArchiveLeadDialog`, `useUnarchiveLead` | as contacts |

Labels: New, Attempted to contact, Contacted, Qualified, Unqualified, Converted. Reasons: Not interested, No budget, We don't offer this service, Chose another firm, Could not reach them, Duplicate, Wrong or fake details, Other.

**Form.** Order: Name, Phone, Email, Company, Job title, Source, What they need, Tags, then **Assign to** (`OwnerSelect`, add mode only, shown only with `LEADS.assign` and a scope wider than own, starting on the current user). On edit:
- status and the assigned person are not in the form;
- only changed fields are sent, and phone or email is validated only if it was changed, so an unusable value from an automatic lead does not block other edits.

`applyApiError` maps `phone, email, sourceId, ownerId, tagIds, tagNames`. No source available: the field says "No active lead sources" and Save stays disabled.

### 6.4 Shared components to extend

- `DuplicateWarning`: accept an optional type label and link per match. Leads pass "Lead", "Contact" or "Company" and say "Similar records already exist" and "1 more matching record is assigned to people outside your scope." Company and contact forms look the same as before.
- `RecordHistory`: `LEADS` labels, the leads hook, an entity map instead of the company/contact ternary, status and reason labels, and sentences for the note and file actions ("deleted a note", "added the file trade-license.pdf").
- `lib/ownership.ts` `NOUNS`, handover texts, `ReassignDialog`: lead / leads.
- `tag-usage.ts`, `TagTable` (Leads column), `DeleteTagDialog`, `MergeTagDialog`, `TagFormDialog`: count leads too.
- `SelectionBar`: no change; it offers Reassign.

### 6.5 States, permissions, style

- Loading skeletons, refresh-failed alert with Retry, "No leads yet" with **Add lead**, "No leads match these filters" with Clear, and a not-found page for 404.
- `PermissionGate`: Add lead `create`. Row and header actions follow `actions` from the server.
- Dense full-width list, few borders, no nested cards, pagination at the bottom, plain solid blue primary button, no gradients, no tinted surfaces. Tags and lead statuses are fully coloured.
- shadcn primitives to install: none; everything in 6.6 uses installed ones. New packages: none.

### 6.6 Lead detail page

Reading order: who is it, what do they want, how do I reach them, what happened last, what next. Nothing is an input-like box, and no row ever says "Not provided".

The top row has the Back button on the left and **Overview** and **Activity** tabs on the right. From `lg`, Overview puts What they need on the left and Notes and Files on the right below the lead header.

On phones, Overview shows the header, What they need, Notes and Files in that order.

**1. Header (`LeadHeader`)**
- Name, `text-2xl font-semibold`. Beside or under it, in normal text: "Finance Manager at Al Noor Trading", or only the part that exists.
- One muted line: "From Meta Ads · 2 hours ago · Assigned to Sara Khan". The full date is in the `title`. Automatic leads say "Added automatically"; others "Added by …".
- Tags as `TagBadge`.
- Right: **Edit** (outline) and a menu with Reassign and Archive, or Unarchive when archived.
- Archived: the same alert as contacts. Notes, files and status become read-only; downloads still work.

**2. Contact actions (`LeadContactActions`)**, inside the header under the name
- **Call** (solid blue) opens `tel:`; **WhatsApp** (outline) opens `https://wa.me/<phoneE164 without +>` in a new tab with `noopener`; **Email** (outline) opens `mailto:`.
- Next to the buttons, the phone number and the email as text, each with a copy button (toast "Phone number copied"). Call and WhatsApp share the number, so it has one copy button.
- An action whose detail is missing is not shown. An unusable number keeps its text and copy button, says "Check this number", and has no WhatsApp button.
- `AddMissingDetails`: one quiet text button, "Add missing details: email, job title". It looks at phone, email, company, job title and source, opens the edit sheet and focuses the first one. Hidden when nothing is missing or the user cannot edit.
- After Call, WhatsApp or Email on a New lead, a toast offers "Mark as Attempted to contact". Nothing changes on its own.

**3. Status path (`LeadStatusPath`)**, at the bottom of the header
- An ordered list of four equal buttons: New, Attempted to contact, Contacted, Qualified. Each has a thin bar above its label. Bars up to the current one are solid blue, the rest neutral; the current label is bold, with `aria-current="step"`. No filled chips or tinted backgrounds.
- `grid-cols-4` with wrapping labels. It must fit 320 px without sideways scrolling, and each button is at least 44 px high.
- A click saves at once, with the path disabled meanwhile, and a toast with **Undo**. Undo sends the previous status.
- **Mark unqualified** is a separate quiet button at the end (below the path on phones). It opens `UnqualifyLeadDialog`.
- When unqualified: all bars are neutral, and a line says "Unqualified: No budget" with the note. Clicking any step reopens the lead.
- Converted: plain text, no buttons.
- Under it, one muted line for "what happened last, what next" (`leadNextStep`, a pure function): the last note if there is one ("Last note by Sara, yesterday."), then a hint. New: "Make first contact." Attempted to contact: "Try to reach them again." Contacted: "Decide if they are a good fit." Qualified and Unqualified: no hint.

**4. What they need (`LeadNeeds`)**, the most prominent block
- `requirement` first, `text-lg`, line breaks kept.
- Then the answers, as a `dl` in form order: the question small and muted, the answer below it at `text-base font-medium`. From `sm`, two columns; an answer longer than 60 characters takes the full width. Space separates the pairs, not lines or boxes.
- More than 8 answers: show 8 and "Show all 14 answers".
- Heading for the answers: "From the form". Nothing at all: "Nothing written yet" and, with edit permission, "Add what they need".
- **Readable text** (`lib/readable-answer.ts`, pure). A value made only of letters, digits and underscores, with at least one underscore, gets spaces and a capital first letter; VAT, TRN, UAE, AED, FTA and LLC go in capitals. Questions that start with what, which, how, when, where, who, why, do, does, are or is get a question mark if they have none. Everything else is shown exactly as stored: emails, links, numbers, normal sentences. "what_service_are_you_looking_for" becomes "What service are you looking for?" and "corporate_tax_registration" becomes "Corporate tax registration". All of it is rendered as plain text.

**5. Notes (`LeadNotes`)**
- A `Textarea` that is always ready, "Write a note…", with an attach button and **Add note**. Ctrl or Cmd + Enter saves. The text is cleared only after the save succeeds. An attached file goes to the lead's Files, not into the note.
- Newest first: author, time, "edited" if so, text with line breaks. Edit happens in place; delete asks in an `AlertDialog`. The actions come from the server.
- 20 at first; "Show older notes" raises the limit by 20, up to 100, then pages. Empty: the box is enough, with "No notes yet" below.
- Without `addNote` the box is hidden; without `ACTIVITIES.view` the whole block is, and the query is skipped.

**6. Files (`LeadFiles`)**
- One row per file: type icon (coloured), name, then size, who and when. Click to preview; a menu offers Download and Delete.
- `Upload` button, `multiple`, with `accept` set to the allowed extensions. Extension, size, emptiness and the limit of 20 are checked before sending. Several files go one after another, each with its own "Uploading…" or error row with Retry; one failure does not stop the rest.
- Dropping files anywhere on the page uploads them: an outline and "Drop to attach" appear while dragging. Handle `dragover` and `drop` on the page even when uploading is not allowed, so the browser does not open the file and leave the app.
- `FilePreviewDialog`: images in `<img>`, PDFs in an `<iframe>` from `md`. On phones a PDF downloads instead, because phone browsers show framed PDFs badly. Other types download.

**7. Activity:** a scrollable timeline that loads only when the tab is opened. Group the lead's history by date and show the time of each event in 12-hour format, using the company's timezone. Fetch the next 20 entries when the end of the list approaches.

**Phone action bar (`LeadMobileActions`)**, below `md`: Call, WhatsApp, Email and Note, fixed directly above `MobileBottomNav` (`bottom: calc(3.5rem + 1px + env(safe-area-inset-bottom))`). Note scrolls to the note box and focuses it. Missing details are left out, and the header then shows only the numbers and copy buttons. The page gets matching bottom padding, and the bar hides while a text field has focus so the keyboard does not cover it.

**Loading and errors:** a skeleton in the same shape. Notes and files load, fail and retry on their own, so a storage problem never hides the lead. Close dialogs in the effect cleanup, as contacts does.

## 7. Tests

**Now: cheap unit specs only**
- `resolveStatus`: each rule in 5.3.
- Merging the three duplicate results: order, reason mapping, summed hidden count, and a module without `view` never called.
- Audit: `lead.*` actions map to LEAD, and `sourceId` resolves to a name or "Deleted source".
- `detectFileType`: one good and one disguised sample per type, built in the test; `cleanFileName`; the `Content-Disposition` value with an Arabic name and with quotes or line breaks.
- The storage provider refuses a key outside its root.
- `readIntakeAnswers` and `toIntakeAnswers`: malformed input, limits, several values.
- `ResponseInterceptor` leaves a `StreamableFile` alone; `validateEnv` handles `STORAGE_PATH`.
- Update the ownership and tag specs that list entities. The client has no test runner, so `readable-answer` and `leadNextStep` are checked by hand.

**Deferred to the combined test pass:** every route per built-in role and scope; other-tenant ids for lead, source, tag and owner; hidden counts; source deactivated or deleted during a save; tag merge on a lead with both tags; reassign and handover races; repeated `intakeKey`; notes and files per role, scope, tenant and wrong lead id; note author rules; two uploads racing for the 20th place; archive or reassign during an upload; failed commit and failed disk write; response headers; each CHECK; the seed; `test:db` and e2e.

**Manual test**
1. As Admin, open Leads. Seeded leads show newest first. Try search, each filter, sorting, columns and page size; reload and the filters stay.
2. Add a lead with no phone and no email: the form asks for one. Add a phone and save.
3. Add a lead with the email of an existing contact, then with the name of an existing company. The warning shows the right type and link, and you can still save.
4. Open a lead from Meta Ads. The questions and answers read like normal text, and it says it was added automatically.
5. Use Call, WhatsApp, Email and the copy buttons. Open a lead without an email: there is no Email button, and "Add missing details" names it.
6. Click along the status path and use Undo. Mark it unqualified: a reason is required, and Other needs a note. Click Contacted to reopen it. Change a status from the list too.
7. Add, edit and delete a note. As another user who can see the lead, you cannot edit that note. As Admin you can delete it.
8. Upload a PDF, a photo, a Word file and an Excel file, one of them by dragging. Preview the PDF and photo, download the others, and delete one.
9. Try a file over 10 MB, and a text file renamed to `.pdf`. Both are refused with a clear message.
10. Archive the lead: notes and files can be read and downloaded but not changed. Restore it.
11. Settings, Lead sources: deactivate a source used by a lead. New leads no longer offer it, the old lead keeps it, the filter still finds it, and deleting it is refused.
12. As Admin, add a lead for someone else with Assign to. Reassign one lead, then several. Hand over a user's records and check that leads are counted and moved.
13. As Sales: only your own leads, no Assign to, Reassign or Archive. Another person's lead opened by its address is not found. As Service Staff: no Leads in the menu, and `/leads` says access denied.
14. Settings, Tags: merge two tags that are both on one lead. The lead keeps one, and the counts include leads. Editing tags on a company and a contact works as before.
15. On a phone or narrow window: nothing scrolls sideways, the action bar sits above the menu bar, and notes come right after the needs. Then check Activity for the changes above and scroll to load older entries.

## 8. Work split

1. `db-schema`: three models, enums, two migrations, seed, generate. The seed writes its form answers as plain `{ question, answer }` arrays, because the server helper does not exist yet.
2. In parallel, because sections 3 to 6 are complete:
   - `backend-api`, in this order: `server/.gitignore` line; `replaceLinks` and the two services that switch to it; sources; leads; ownership, tags and audit; notes; storage and files. It may edit `server/.gitignore` for this feature.
   - `frontend-ui`, in this order: types and APIs; list, form and filters; detail page; shared components.
3. `test-writer`: not run; `backend-api` writes the unit specs.
4. Orchestrator: typecheck, lint, build and unit tests on both sides, the developer's manual test, one `invariant-reviewer` pass (focus: 5.1, 5.4, 5.5, 5.7, 5.11 and 5.12), then `docs-keeper`.

**By hand, by the developer:** agents may not touch `.env` files. Nothing is needed for local work: files go to `server/private-uploads`. Add a `STORAGE_PATH=` line to `server/.env.example`. In production, set `STORAGE_PATH` to an absolute folder outside the code, writable by the server user and included in backups, and let the web server in front accept uploads of at least 11 MB.

**What later features plug into**
- **11:** sets `CONVERTED` in its own transaction, adds the `converted*` columns and their checks, and lets the user split `name` into first and last name. To show the lead's notes and files on the new company and contact, it adds `accountId` and `contactId` to `Activity` and `Attachment` and fills them in.
- **13:** adds `EntityTag.dealId` and a deals case in `replaceLinks`, and owns all sales values.
- **14, what is left:** logging calls, meetings and emails; the combined timeline; notes on contacts, companies and deals through `RecordAccess`; `lastContactedAt`; what the ACTIVITIES scope means for a list.
- **15:** tasks and `nextFollowUpAt`. The "what next" line under the status path then shows the follow-up.
- **16, what is left:** files on contacts, companies and deals; S3 if chosen; a job for leftover files; whether to scan for viruses.
- **27:** import goes through `LeadsService`.
- **Automatic leads:** section 2, plus the default person for them (answer 1A).

## 9. Open questions

None open.

### Answers (2026-12-16)

1. **Who is a new lead assigned to? A.** The person who adds it, unless someone allowed to assign picks another person. One default person is set up later, with automatic leads.
2. **What does a lead hold?** The "What they need" box stays. In the developer's words: "we'll be integrating meta later so here it will fetch and show meta questions and answers. there should be notes and option to add attachments. check vistamanage once for ref. I don't want the ui to be exactly like that, I want user-friendly creative way to show details more important." This added form answers (5.13), notes (5.11), files (5.12) and the page design (6.6). No money on leads.
3. **Why is a lead unqualified? A.** The fixed list: Not interested, No budget, We don't offer this service, Chose another firm, Could not reach them, Duplicate, Wrong or fake details, Other (with a note).
4. **Lead number? A.** No.
5. **What must be filled in? A.** A name, a source, and a phone or an email.
6. **Change the status of several leads at once? A.** Not yet.

### Assumptions (settled here, no answer needed)

- One Name field, as in db-schema.
- Any status can follow any other; a new lead starts as New.
- Two leads may share a phone or email. The warning never blocks.
- The warning says how many matches belong to people outside your scope, without saying what they are, as companies and contacts already do.
- The company and contact forms do not check leads.
- Sales and Managers cannot archive leads, because their roles have no delete permission.
- The list starts with all leads you may see, newest first, not filtered to yourself.
- No date filters and no saved filters yet.
- Everyone who can see a lead sees all its notes and files.
- Only the author edits a note. The author, or someone who may archive leads, deletes it. Files follow the same rule with the uploader.
- Deleted notes and files are gone for good. History keeps who deleted them, and the file name, but not the note text.
- Files: PDF, JPG, PNG, WebP, Word, Excel and CSV, up to 10 MB each and 20 per lead. No virus scan.
- Form answers cannot be edited by staff.
- Files belong to the lead, not to a single note.

### Conflicts between docs

| Docs | Used here |
| --- | --- |
| build-plan puts default-owner assignment in 10 and db-schema has a `DEFAULT_LEAD_OWNER` setting, but no `Setting` model exists | Later, with automatic leads (answer 1A) |
| db-schema puts `nextFollowUpAt` and `lastContactedAt` on `Lead`; build-plan gives follow-ups to 15 | Left to 14 and 15 |
| db-schema lists `converted*` on `Lead`; the Deal model does not exist yet | Left to 11 |
| Owned records always have a creator; automatic leads have none | `createdById` nullable, with a database check |
| db-schema does not list `normalizedCompanyName`, `requirement`, `intakeAnswers`, the unqualified fields or `intakeKey` | Added; docs-keeper updates db-schema |
| build-plan puts notes in 14 and files in 16 | Notes and files on leads are built now; docs-keeper narrows 14 and 16 (section 8) |
| The role matrix has an ACTIVITIES module, but none for files | Notes need ACTIVITIES and LEADS; files need LEADS only |
| db-schema calls the attachment rule a "single-link" check "same as Activity", and Activity's is "at least one" | At least one on both |
| architecture says records are archived, not deleted, unless the entity allows it | Notes and files allow deletion, with an audit row |
| progress-tracker still lists local disk or S3 as undecided | Local disk now, behind `StorageProvider` |
| code-standards lists `STORAGE_PATH`, but the server does not read it yet | Added to `validateEnv` |
| ui-tokens has tinted `status-*` colours; the developer wants no tinted statuses | Neutral status labels |
| ui-rules starts the owner filter on the current user; Companies and Contacts show everyone in scope | As Companies and Contacts |
| ui-rules lists Timeline, Tasks and Files tabs on detail pages, and also says no empty tabs | Only what exists now |
| Plan 09 says source options are active only, and also that the filter offers inactive ones | `includeInactive` |
| Docs say `migrate dev`; the project uses `migrate diff` and `migrate deploy` | `diff` and `deploy` |
| Whether a public lead form is in v1 is still open in progress-tracker | Not built; the model allows it |

## 10. Board view (developer request, 2026-12-16)

Client only; uses `GET /leads` and `PATCH /leads/:id` as they are.

- **Toggle:** two icon buttons, List and Board, in the Leads toolbar. The choice is in the URL (`layout=board`; `view` is already used for Archived) and remembered on this device; the URL wins.
- **Columns:** New, Attempted to contact, Contacted, Qualified, Unqualified, Converted, each with its status colour and the total count. One query per column (`statuses=<one>`), 25 leads at first, "Show more" for the rest. Newest first, or the list's current sort. Search and filters apply to every column; a status filter shows only the chosen columns.
- **Card:** name, company, phone or email, source, assigned person, tags, age, and the same row menu as the list. Click opens the lead.
- **Drag** to another column changes the status with the same rules as the status menu: saves at once, toast with Undo, Unqualified asks for the reason first and cancelling puts the card back. The card must stay where it was dropped while saving, and go back only if saving fails.
- **Converted** cannot be dropped on, because converting needs a company and a contact. Converted cards cannot be dragged.
- Not draggable: cards without `actions.edit`, and the Archived view.
- **Without dragging:** Change status in the card menu (keyboard, touch, screen reader). Phones scroll the columns sideways with snap; the card still scrolls the page unless it is held first.
- Bulk selection, column choice and page numbers belong to the list only.
