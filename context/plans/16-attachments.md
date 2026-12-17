# 16 Attachments

Written 2026-12-17 against the uncommitted tree, with features 14 and 15 as built. Files on leads already work (plan 10, 5.12). This plan extends them to companies, contacts and deals, and makes sure no file is ever left behind. Where docs lag, the code is right.

## 1. Goal

Every lead, company, contact and deal has a **Files** card. Staff drop files on the page, choose several at once, or take a photo on a phone, and see the progress of each. PDFs and images open in the app; other files download. A company's card also shows the files of its contacts, deals and original lead, with a link to where each belongs. Files can be renamed. When a file is deleted or an upload fails, its content is really removed from the server.

## 2. Scope

**Already there and kept**

- `StorageProvider` and `LocalDiskStorage`: private folder, written as `.tmp` then renamed, keys that can't leave the folder.
- Upload through the API, 10 MB, type checked from the content, safe file names.
- Streaming download with permission and scope checked on every request.
- `LeadFiles`, `FilePreviewDialog`, the upload queue, drop on the page.

**In**

- Files on companies, contacts and deals; the gathered card; paging; rename.
- Upload progress, **Take photo** on phones.
- A clean-up record for every stored file that has no row (5.4).
- Refusing macros in old Word and Excel files, which pass today.
- Audit of files on all four records, without file names (question 2).

**Out**

- Virus scanning, versions, folders, document types and expiry dates, search in or for files, editing images, a bin to restore from, downloading several as a ZIP.
- Files attached to one note, call or follow-up. They belong to the record.
- Links for people outside the firm, and sending files by email.
- Moving a file to another record.
- Quotation and Proforma PDFs (19, 20), payment proofs and tax invoices (22), service documents (24), import files (27). They reuse parts of this, see section 8.
- S3, unless question 1 is answered otherwise.

## 3. Prisma changes

```prisma
// Attachment: add
dealId String? @db.Uuid
deal   Deal?   @relation(fields: [dealId], references: [id], onDelete: Restrict)
@@index([dealId, createdAt])
// Deal: add  attachments Attachment[]

// Content that must be removed from storage. Written before an upload and with a delete.
// No companyId or relations: the key carries the company, and the API never returns these rows.
model FileCleanup {
  storageKey String   @id
  runAfter   DateTime @db.Timestamptz(3)
  attempts   Int      @default(0)
  createdAt  DateTime @default(now()) @db.Timestamptz(3)

  @@index([runAfter])
}
```

One hand-written migration, `20261217190000_add_attachments_to_all_records`, applied with `migrate deploy`. Raw SQL, the same rule as `Activity_one_home`:

```sql
ALTER TABLE "Attachment"
  DROP CONSTRAINT "Attachment_has_link",
  ADD CONSTRAINT "Attachment_one_home" CHECK (
    CASE WHEN "leadId" IS NOT NULL THEN "dealId" IS NULL
         ELSE num_nonnulls("accountId", "contactId", "dealId") = 1 END);
```

Existing rows all have a `leadId`, so they pass. `Attachment_size` (10 MB) and `Attachment_file_name_not_blank` stay. No `updatedAt`, because a rename is in the audit log. **Seed:** nothing; a row without a real file would look broken.

## 4. API contract

The same five routes under each record. `<records>` is `leads`, `accounts`, `contacts` or `deals`, and the permission module is that record's. Ids are v4 UUIDs. `:id` is always the file's **home** record, the one it was added to.

| Route | Permission | Request | `data` |
| --- | --- | --- | --- |
| `GET /<records>/:id/attachments` | view | `ListFilesDto` | `Paginated<RecordFile>` |
| `POST /<records>/:id/attachments` (201) | edit | multipart, one part `file`, nothing else | `RecordFile` |
| `GET /<records>/:id/attachments/:fileId/file` | view | none | the file itself, no envelope |
| `PATCH /<records>/:id/attachments/:fileId` | edit | `RenameFileDto` | `RecordFile` |
| `DELETE /<records>/:id/attachments/:fileId` (200) | **delete** | `EmptyBodyDto` | `{ id: string }` |

The lead paths do not change. Four small controllers come from one function, `attachmentsController(entity)`, so `@RequirePermission` stays a fixed value on every route. The service is one.

| DTO | Field | Rules |
| --- | --- | --- |
| `ListFilesDto` | `page` | optional, `IsInt`, `Min(1)`, default 1 |
| | `limit` | optional, `IsInt`, 1 to 100, default 10 |
| `RenameFileDto` | `fileName` | `IsString`, trimmed, `IsNotEmpty`, `MaxLength(ATTACHMENT_FILE_NAME_MAX_LENGTH = 150)` |

Order: newest first, then `id`. No search or sort parameters.

```ts
type FileKind = 'PDF' | 'IMAGE' | 'WORD' | 'EXCEL' | 'CSV';

type RecordFile = {          // replaces LeadAttachment
  id: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  uploadedBy: UserRef;
  createdAt: string;
  previewable: boolean;      // PDF, JPG, PNG, WebP
  /** Where it was added. Always a record the reader may open. */
  home: { entity: ReassignEntity; id: string; name: string };
  actions: { rename: boolean; delete: boolean };
};
```

`storageKey` is never returned. `LeadDetail.actions.addFile` goes; like the other three, the client uses `actions.edit`, which has the same value.

**Errors**

| Case | Answer |
| --- | --- |
| No permission; deleting without Delete, also your own upload; renaming someone else's file without Delete | 403, the standard message |
| Record missing, in another tenant or out of scope | 404, the module's own message |
| File missing, or its home is not the record in the path | 404 "File not found" |
| Row there, content gone from storage | 404 "This file is no longer available", logged with the id |
| Record archived, or lead converted | 409, the module's own message. Viewing and downloading still work |
| Record is full | 409 "A record can have up to 100 files" |
| No file, or an empty one | 400 on `file`: "Choose a file" |
| Type refused | 400 on `file`: "Use a PDF, JPG, PNG, WebP, Word, Excel or CSV file" |
| Over 10 MB | 413 |
| New name empty after cleaning | 400 on `fileName`: "Enter a file name" |
| Storage failed (for example a full disk), or the clean-up took the file | 500 "The file could not be saved. Try again" |
| P2003, second deadlock | 409 "This record was just changed by someone else. Reload and try again" |

## 5. Service rules

### 5.1 Where files live

| | Place |
| --- | --- |
| Development | `server/private-uploads`, ignored by git. Nothing to set |
| Production | `STORAGE_PATH`: an absolute folder outside the code. The server already refuses to start without it |

- Key: `attachments/{companyId}/{leads|accounts|contacts|deals}/{recordId}/{uuid}.{ext}`. It holds no names. It never changes, also not on convert, undo or rename.
- `STORAGE_PATH` is the only variable. No code reads `STORAGE_BUCKET_URL`.
- **To arrange on the production server, before the first real document** (by hand, agents don't touch `.env` files): the folder is on an encrypted disk and readable only by the server's user; it is backed up, encrypted, right **after** the database, so every row in a backup has its file; the web server in front accepts 11 MB uploads and has no route to the folder.
- One server only, because a second one would not see the folder. A move to S3 is one new class behind `STORAGE_PROVIDER` and a copy of the folder; the keys stay.

**Why through the API and not presigned links.** A presigned upload reaches storage before anyone has looked at it, needs a second confirming call, and leaves more files behind. A presigned download is a link that works for anyone who gets it, until it expires. With 10 MB per file the API handles this easily. This stays true with S3.

### 5.2 What is accepted

| Rule | Value |
| --- | --- |
| Size | 1 byte to 10 MB (`ATTACHMENT_MAX_BYTES`), stopped while reading and checked again |
| Per record | 100 (`ATTACHMENTS_PER_RECORD_MAX`, now 20), own files only, exact because it is counted under the record lock |
| Per request | 1 file; the client sends several one after another |
| Types | pdf, jpg, jpeg, png, webp, doc, docx, xls, xlsx, csv |

- `detectFileType` stays the one check: the extension picks the rule, the content must match, and the browser's type is never used. So HTML, SVG, ZIP, executables, `.docm`, `.xlsm` and renamed files are refused.
- **New:** `doc` and `xls` containing a `_VBA_PROJECT` stream are refused, and so is an `xlsx` with entries under `xl/macrosheets/`.
- A CSV may hold any text, but it is always a download and never shown as a page.
- **Names:** `cleanFileName` as it is. On rename the extension is the stored one: typing it again is ignored, typing another does not change the type.
- **Not covered:** viruses in an allowed type. Staff computers need their own protection.

### 5.3 Who may do what

No new permission module. A file follows its home record, as leads do today.

| Action | Needs |
| --- | --- |
| See, open, download | View on the home's module, and the home in scope. `assertCanView` on every request |
| Upload | Edit on the home's module, in scope, not archived or converted (`lockForChange`) |
| Rename | The same, and: you uploaded it, or you have Delete on the home's module |
| **Delete** | Delete **and** Edit on the home's module, in scope, not archived or converted. Having uploaded the file gives no right to delete it (developer decision, 2026-12-17) |

Only Admin and Super Admin have Delete on these modules in the seeded roles. It is checked as a permission, never by role name, so the roles matrix stays the one place that decides. This also changes leads, where uploaders can delete today.

What that means for the seeded roles:

| Role | Files |
| --- | --- |
| Super Admin, Admin | Everything |
| Manager | The team's records. Renames own uploads. Never deletes |
| Sales | Own records. Renames own uploads. Never deletes |
| Service staff | Sees and downloads the files of **all** companies and contacts, because the role has Company scope there. Can't upload. No files of leads or deals (question 4) |

**The gathered card** uses the timeline's rule (plan 14, 5.2): lead, its own; deal, its own and its source lead's; contact, its own and those of deals with this main contact and of leads converted into it; company, its own and those of its contacts, deals and source leads.

- Each related part carries that module's own `viewWhere` and is left out without view. The company and contact parts carry `leadId: null`, so the links a conversion adds to a lead's files never grant visibility.
- `homeOf`, `ownWhere`, `timelineWhere` and `moduleOf` move from `activity-access.ts` to `common/authorization/record-links.ts` with a where-type that fits both tables. Activities and files then share one tested rule; behaviour there does not change.
- `total` counts only what the reader may see.

**Downloads.** No public address and no signed link. The client asks with the session, and the answer is `no-store`. The existing headers stay: the detected type, `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, and `Content-Disposition` `inline` for PDF and images, otherwise `attachment`. Access removed is access gone at the next click; a copy already downloaded can't be taken back.

### 5.4 Nothing left behind

Plan 10 warned against deleting whatever the database does not know: if the folder and the database ever don't match, real documents would go. So the folder is never scanned. Instead **the database always knows which content may go**: a `FileCleanup` row exists from before an upload until its record row is saved, and from a delete until the content is gone.

**Upload**

1. Refuse what can be refused: scope, read-only, size, type, count.
2. Insert the `FileCleanup` row, `runAfter` one hour from now.
3. Save the content. No transaction is open.
4. One transaction: `lockForChange`, count again, insert `Attachment`, delete the `FileCleanup` row where `attempts = 0` (exactly one, otherwise the 500), audit.
5. On failure in 3 or 4: claim the `FileCleanup` row (`attempts + 1`). Found: remove the content, then the row. Not found: the transaction did commit and only the answer was lost, so return the saved file. This replaces `settleAfterFailure`.

**Delete:** one transaction removes the `Attachment` row, inserts a `FileCleanup` row due now, and writes the audit row. After the commit the content is removed, then the `FileCleanup` row. If that fails, the request still succeeds and the job does it later.

**The job,** `FileCleanupService` in `storage/`: shortly after start and every hour, at most 50 rows.

- It claims due rows with `FOR UPDATE SKIP LOCKED`, raising `attempts` and moving `runAfter` on by as many hours (at most 24), so two servers or a slow run never clash. Then it removes the content and the row. Content that is already gone counts as removed.
- If an `Attachment` still uses the key, it keeps the content, drops the clean-up row and logs an error.
- A plain timer, not awaited, stopped on shutdown. No Redis and no new package; 17 may move it to a BullMQ job.
- The removal of old `.tmp` files on start stays.

So a crash at any point leaves at worst a private file nobody can reach, for about an hour. The opposite case, a row without its content, can only come from a lost disk or a bad restore. It shows as "no longer available" and never removes the row.

### 5.5 Transactions and locks

One transaction with `DEFAULT_TX_OPTIONS`, one retry on deadlock, audit inside. Never storage access while a record row is locked. Lock order: home record, `Attachment`, `FileCleanup`, then the audit insert.

| At the same time | Result |
| --- | --- |
| Two uploads for the last place | The second gets the 409 and its content is removed |
| Upload and archive, or convert | Whoever locks the record first wins. A late upload gets the 409; an early one is linked by the conversion |
| Two deletes, or rename and delete | The second gets 404 |
| Delete during a download | The running download may finish |
| Two renames | The last one stays |

### 5.6 Convert, undo, archive, reassign

| Event | Files |
| --- | --- |
| **Convert** | Stay on the lead, now read-only, and appear on the new company, contact and deal for people who may open the lead. `linkLeadConversion` stays as it is |
| **Undo** | The links are cleared and the lead can be changed again. No content moves |
| Added to the created company, contact or deal afterwards | `undoFacts` counts them as `otherRecords`, so that record is kept. Companies and contacts do this already; **deals gain `attachments`** with `notFromLead` |
| **Archive** | Read-only, still downloadable |
| **Reassign, handover** | Follow the record; nothing to do |
| Contact moves to another company | Its files go with it and show on the new company |

**Erasure later.** Nothing deletes a record with files today: the foreign keys are `RESTRICT`. A later erase feature must delete files through `AttachmentsService`, so each one gets its `FileCleanup` row. Because the audit log can't be changed, names must not be in it (5.7). Copies remain in backups until those expire.

### 5.7 Audit

Assumes question 2 is answered as recommended. `<r>` is `lead`, `account`, `contact` or `deal`, on that entity and the home's id.

| Action | Payload |
| --- | --- |
| `<r>.file_added` | `after: { attachmentId, kind }` |
| `<r>.file_renamed` | `after: { attachmentId, kind }`, no names |
| `<r>.file_deleted` | `before: { attachmentId, kind, uploadedById }` |
| `<r>.file_opened` (question 3) | `after: { attachmentId, kind }` |

- The first three are in `RECORD_HISTORY_ACTIONS` and show in Activity: "added a PDF", "renamed an image", "deleted a Word file". `file_opened` is not shown there.
- `HistoryItem.fileName` becomes `fileKind: FileKind | null`. For old lead rows the kind comes from the extension of the stored name; the name itself is no longer sent.
- `file_opened` is written before streaming, one row per open. If it can't be written, the file is not sent.
- Logs carry ids and codes, never a name or a storage key.

**Events:** none.

### 5.8 Invariants that apply (architecture.md)

- "Attachments stream only after permission + scope checks on the parent record."
- "Every service method that touches owned records takes the current user and applies company + permission scope…"
- "…Any feature that links new records to a company, contact or deal must add them to that module's `undoFacts`."
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request."
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables."
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO."
- "Every RTK Query mutation defines correct `invalidatesTags`."

## 6. Frontend contract

Paths are `client/src/...`. Install shadcn `progress` with the CLI. No `dark:` classes, no raw colours, no gradients, `components/ui` not edited.

### 6.1 RTK Query: `store/api/attachmentsApi.ts`

Replaces `leadAttachmentsApi.ts`.

| Endpoint | Tags |
| --- | --- |
| `listFiles({ entity, id, limit })` | provides `Attachment`; `refetchOnMountOrArgChange: true` |
| `uploadFile({ entity, id, file })`, `renameFile`, `deleteFile` | invalidate `Attachment` and `Activity` with id `<entity>:<home id>`; on a lead also `Lead` `HISTORY:<id>` |
| `openFile({ entity, id, fileId })` | none; returns an object URL, as today |

- Mutations invalidate the whole `Attachment` type, because one file shows on several records. Convert, undo, reassign, handover, archive and unarchive of all four records, and moving a contact do the same.
- `id` in the last four endpoints is the file's `home.id`, with `home.entity`.

**Progress.** `fetch` can't report upload progress. `lib/upload-fetch.ts` sends the request with `XMLHttpRequest` and returns a normal `Response`, through the `fetchFn` option of `fetchBaseQuery`. `baseApi` uses it only for a request with `onUploadProgress`, so token refresh and error handling stay the same. No component calls it.

### 6.2 Components (`components/files/`)

| Component | Job |
| --- | --- |
| `RecordFiles` | The card, from `LeadFiles` |
| `FileRow`, `UploadRow` | One file; one upload with its progress |
| `RecordFileDrop` | Wraps the Overview: drop area, "Drop to attach", the hidden file inputs. Taken out of `LeadDetailView` |
| `RenameFileDialog`, `DeleteFileDialog` | One field; the existing confirmation |
| `FilePreviewDialog` | Moved from `components/leads` |
| `hooks/useRecordFiles` | From `useLeadFiles`, for any record. Held by the page, so uploads go on while looking at Activity |

`LeadFiles`, `useLeadFiles` and their use in `ConvertedLeadRecords` go. The Lead records tab keeps the lead's name and **Open lead**, because its files are now in the card.

### 6.3 The card

In the right-hand 24rem column of all four Overviews, below Notes and calls, as on leads today. Contacts, companies and deals show that column also without follow-ups and notes permission. On a phone it comes last.

- Heading **Files**, with a small outline **Upload** button with icon when the record's `actions.edit`.
- A row: coloured type icon, name, and under it "1.2 MB · Sara · 2 hours ago". For a file of a related record also "on the deal Website audit" or "from the lead Ahmed", as a link. Text never cuts off the date.
- Click opens a preview (PDF, image) or downloads. The row menu has **Download**, **Rename** and **Delete**, by `actions`.
- **Show more** above 10 adds 10 (`limit` goes up; above 100 a second page is loaded).
- The paperclip in the note box now works on all four records, with the label "Attach files". It adds to the record's files, not to the note.

**Adding**

- **Upload** opens the file picker, several files allowed. On a touch device it opens a small menu: **Take photo** and **Choose files**. Take photo is an input with `accept="image/jpeg"` and `capture="environment"`, named "Photo 2026-12-17 14.05.jpg" so it can be told apart.
- `accept` lists types and extensions together, because phones offer photos only for types.
- Dropping works on the whole Overview. With no right to add, a drop does nothing and the browser does not leave the page.
- Files go one after another. Each row shows its name, a thin `Progress` bar and "42%", or "Waiting", or the error with **Retry** and **Dismiss**. One failure does not stop the rest.
- Extension, size and emptiness are checked before sending; the server decides about the rest.

**Preview:** as today, images and PDFs in a dialog, with a **Download** button added beside the title. On a phone a PDF downloads, because phone browsers show framed PDFs badly. The object URL is dropped when the dialog closes.

**Rename:** one field with the name; the extension stands behind it as fixed text. Cancel and a solid blue **Save**.

### 6.4 Small changes

- `HistoryEntry`: the sentences in 5.7.
- Roles matrix: one muted line on the four record modules: "Includes the files on these records. Delete is needed to remove a file."
- `UndoConversionDialog` already mentions files.

### 6.5 States

- Loading: one `Skeleton` in the card. Error: "Files could not be loaded" with Retry; it never hides the record.
- Empty: "No files yet", and with the right to add, "Drop files here or use Upload" on screens with a mouse.
- File no longer available, or access lost: the message above the list; the list reloads on 404.

## 7. Tests

Lean testing (developer decision): cheap pure unit specs only.

- `file-type.spec.ts`: old `doc` and `xls` with and without macros; `xlsx` with a macro sheet; `fileKindOf`; a new name with the same, another or no extension.
- `record-links.spec.ts`: the existing `activity-access` cases, moved; company and contact parts carry `leadId: null`; no part for a module without view.
- `attachment-access.spec.ts`: `actions` for uploader (rename yes, delete no), other person, Delete, archived and converted.
- `file-cleanup.spec.ts` with a fake storage: the next run time, already gone counts as done, a key in use is kept.
- `audit.spec.ts`: the new actions, no file names in any payload.

**Manual (developer)**

1. On a company, contact and deal: upload a PDF, a photo, a Word and an Excel file, three at once and by dropping. Watch the progress.
2. Open the PDF and the photo, download the Word file, rename one, delete one.
3. The company shows the contact's and the deal's files with links to them. Uploading on the deal refreshes the company.
4. Try a file over 10 MB, a text file renamed to `.pdf`, and an old `.xls` with macros: each is refused with a clear message and the others continue.
5. Convert a lead with files: they show on the company, contact and deal. Add a file to the new deal, then undo: the deal is kept. Without it, undo removes the deal and the lead has its files.
6. Archive a company: its files open, but can't be added, renamed or deleted.
7. Sales and Manager: no Delete on any file, also not their own upload; Admin has it. Service staff: open files on a company, no Upload button, no files of the lead or deal.
8. Copy a file's API address into a private window: refused.
9. Delete a file and look in `server/private-uploads`: it is gone. Stop the server during an upload, start it again, and after about an hour the leftover is gone too.
10. On a phone at 390 px: take a photo, choose one from the library (on an iPhone too, where HEIC photos must arrive as JPG or be refused clearly), open a PDF, rename.

**Deferred to the combined test pass:** every route per built-in role and scope, other-tenant and wrong-record ids, the database check, response headers, the races in 5.5, a lost commit answer, a full disk, the clean-up job with two servers, an upload of exactly 10 MB.

## 8. Work split

1. `db-schema`: schema, migration, generate the client.
2. In parallel, both against sections 3 to 6:
   - `backend-api`, in this order: `record-links.ts`; `FileCleanupService`; the service and controllers; type checks; `undoFacts` on deals; audit; specs.
   - `frontend-ui`: types, `upload-fetch`, slice and hook, `components/files`, the four Overviews, Lead records, the small changes.
3. `test-writer`: not run.
4. Typecheck, lint, build and unit tests; the developer's manual test; one `invariant-reviewer` pass (focus: 5.3 to 5.7).
5. `docs-keeper`: build plan, tracker, registry. The orchestrator updates the docs named below.

**What later features reuse:** `StorageProvider` and `FileCleanup` for every stored file, including the PDFs of 19 and 20 (the write order in 5.4; the job's "still in use" check gains their tables); `detectFileType`, the download headers, `upload-fetch` and `FilePreviewDialog` for tax invoices and payment proofs in 22, which keep their own permission (`BILLING`) and don't appear in the Files card; `RecordFiles` on client pages in 21.

## 9. Questions, answered

**Developer, 2026-12-17:** all as recommended (1 own server, 2 no file names in history, 3 record every open, 4 leave to feature 24, 5 100 files of 10 MB). **Added: staff cannot delete files once uploaded, only Admin and Super Admin** (5.3).

1. **Where should the documents be kept in production?** **Recommended: in a private folder on your own server,** as now. No extra cost or supplier, and it works today. You must then arrange an encrypted disk and a daily backup of that folder, and the app can run on one server only. S3 storage removes the backup and single-server worries, but costs a monthly fee, means choosing a country for the data, and needs a package that is not approved yet (`@aws-sdk/client-s3`). You can switch later without changing how the app works.
2. **May file names stay in the history for ever?** Today "deleted the file Passport Ahmed Khan.pdf" stays in the history, which nobody can ever change or erase. **Recommended: no, show only "deleted a PDF".** The Files card still shows the names of files that exist. The price: after a deletion you see who and when, but not which document it was. This changes the choice made for leads in feature 10.
3. **Should the system record who opened or downloaded a file?** **Recommended: yes.** These are passports and licences, and this can't be reconstructed afterwards. It is one small record per open; nobody sees it until the audit log page in feature 27. Saying no means "who downloaded this passport?" can never be answered.
4. **Should service staff be able to add files to companies, and see the files from the original lead?** Today their role can only view companies and contacts and has no access to leads. **Recommended: leave it until feature 24,** when service staff get their own work pages. Until then a salesperson or manager adds the documents to the company, where service staff can open them. Files that were added to the lead stay hidden from them, so a document they need must be uploaded again on the company.
5. **Is 100 files per record, 10 MB each, enough?** Today it is 20 per lead. **Recommended: 100 and 10 MB.** Twenty is too few for a company with VAT papers every quarter, and 10 MB covers scans and phone photos. Larger scans must be made smaller first. Raising the number later is easy; raising the size also needs a small database change.

### Settled here

- The card stays on the right, below the notes, as on the lead page you approved. No separate Files tab.
- A deleted file is gone at once; there is no bin. Backups are the only way back.
- A converted lead's files stay on the lead and are shown from there, not copied.
- Photos are stored as sent, including the place and time a phone may have saved in them.

### Conflicts in the docs

| Docs say | This plan |
| --- | --- |
| architecture stack table: "Local VPS disk or S3"; code-standards: `STORAGE_PATH` / `STORAGE_BUCKET_URL` | `STORAGE_PATH` only, pending question 1. The second variable is read by nothing |
| architecture: the `attachments` path and "Activities and Attachments use the Leads `RecordAccess`" | All four records; add the `FileCleanup` rule |
| db-schema: `Attachment` needs "at least one record link" | One home, as for activities |
| architecture: file routes don't mention the clean-up; plan 10 left "a job for leftover files" to 16 | 5.4, without scanning the folder |
| project-overview: service staff "uploads documents"; the seeded role can't edit any record | Not changed here, question 4 |
| plan 15, 5.8 and plan 14: no names or text in audit rows; plan 10: file names in them | No file names, question 2 |
| plan 10: 20 files per lead | 100 per record, question 5 |
| ui-rules: uploads sit "inside a Dialog" (tax invoices and payment proofs) | Applies to those in 22. Files use the card |
| code-standards: `prisma migrate dev` | Hand-written SQL and `migrate deploy`, as in features 08 to 15 |
