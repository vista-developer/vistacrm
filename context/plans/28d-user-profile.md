# Feature 28d: User profile

Approved by the developer on 2026-12-25 as 28d, to be built **before** 28c (real-time notifications, planned in `context/plans/28c-realtime-notifications.md`, waiting for answers). Feature 28 stays `[~]`. Not yet listed in `build-plan.md`; `docs-keeper` adds it under Phase 10 between 28 and 28c when this plan is answered.

Developer decisions this plan is built on (2026-12-25):

- Profile fields beyond name and email: a **profile picture**, an **email signature**, and **read-only work info** (role, team, reporting manager, member since). No phone, no job title.
- Who edits: each person edits their own picture and signature from `/profile`. People with `USERS` Edit can also edit another user's picture and signature from `/settings/users`, under the existing users-module rules (scope plus "can only manage users whose role they could assign"). Email stays admin-only. Role, team and reporting manager stay admin-only in `/settings/users`.
- Audit: picture changed or removed, signature changed. Image bytes never enter the audit log.
- UI: `/profile` becomes a full, rich page (header card, picture, signature with live preview, work info, password), two panes on desktop, stacked on phones.
- Deploy: uploads stay on the existing uploads volume; no `docker-compose.yml` change.

## 1. Goal

When done, a signed-in person opens `/profile` and sees a header card with a large round picture (or their initials), name, email, a role badge, team and "Member since". They can upload a picture (PNG, JPEG or WebP), move and zoom it inside a round frame, save it, replace it or remove it. The new picture shows at once in the header menu, and on the next view in the users list, owner and assignee pickers, the owner column of the Leads, Companies, Contacts, Deals and Follow-ups lists, the headers of lead, company, contact and deal pages, the notes and history entries of the Activity timeline, and the service work board. They can write a short plain-text email signature, see a live preview of how it sits under an email, and save it. After that, quotation, proforma and tax invoice emails they send, and the first "documents needed" email they send, carry that signature under their message (plain text in the text part, escaped in the HTML part). Work info (role, team, reporting manager, member since) is shown read-only with "Ask an admin to change these". The change-password form stays on the page. An admin with `USERS` Edit opens **Edit details** on a user in `/settings/users` and changes that person's picture and signature there too. Every picture change, removal and signature change is in the audit log, with no image bytes.

## 2. Scope

### In

- Prisma: new table `UserAvatar` (one per user) and column `User.emailSignature`; CHECKs in raw SQL.
- Server (module `users`): `GET /profile`, `PATCH /profile`, `POST /profile/avatar`, `DELETE /profile/avatar`; `POST /users/:id/avatar`, `DELETE /users/:id/avatar`; `emailSignature` added to `PATCH /users/:id`; `GET /user-avatars/:avatarId/content` (the image, any signed-in user of the same company).
- Picture processing with no new dependency: type checked from the bytes, size and pixel caps from the header, then re-encoded to a 256 x 256 square (centre crop) by the Chromium that already prints PDFs (`PdfService`, puppeteer). Re-encoding drops all metadata (EXIF, GPS, camera data). Only the re-encoded bytes are stored.
- `avatar: { id } | null` on the person references of the surfaces listed in 4.6, and on `/auth/me`.
- Signature added to staff-sent emails: quotation send, proforma send, tax invoice send, first document request email. Automatic emails per Q2.
- Audit actions `user.avatar_changed`, `user.avatar_removed`; `emailSignature` in the `user.updated` allow list.
- Client: rebuilt `/profile`; `UserAvatar`, `PersonChip`, avatar crop dialog, avatar field, signature field; admin edit dialog widened to two panes; avatars on the surfaces in 6.5; signature preview in the send dialogs.
- shadcn `slider` installed through the CLI (zoom in the crop dialog).
- Docs: architecture storage table, db-schema, deploy backup note, ui-registry entries, Known-conflicts rows (9.2).

### Out

- Phone, job title, pronouns, time zone or language per person.
- A person changing their own email (admin-only, as today). Their own name: Q1.
- A company-wide signature or editable email wording (`/settings/templates`).
- Signatures on scheduled reminders, invites, password resets and staff reminder emails (5.9; Q2 covers automatic proformas).
- Pictures in emails or PDFs. Pictures on dashboard tables, reports, billing tables, the audit log viewer, quotation and proforma lists, kanban cards, filter dropdowns (`OwnerFilterSelect`), the notification bell. Those keep names only; the wire data already carries `avatar` where it shares a reference type, so a later pass is client-only.
- Pinch-to-zoom in the crop dialog (the slider and drag work on phones).
- HEIC/HEIF files (5.4).
- Anything from 28c (Profile → Notifications is added by 28c on top of this layout; see 8.3).

## 3. Prisma changes

### 3.1 Models

`User` (existing) gains:

```prisma
  // Plain text, at most 500 characters and 8 lines (CHECK on length; lines checked by the DTO).
  emailSignature  String?
  avatar          UserAvatar?  @relation("UserAvatarOf")
  uploadedAvatars UserAvatar[] @relation("UserAvatarUploader")
```

`Company` gains `userAvatars UserAvatar[]`.

New model:

```prisma
/// A person's profile picture (plan 28d). One per user; replacing it makes a new row.
model UserAvatar {
  id          String   @id @default(uuid()) @db.Uuid
  companyId   String   @db.Uuid
  userId      String   @unique @db.Uuid
  storageKey  String   @unique
  // image/webp | image/png (CHECK); the re-encoded bytes, never the upload.
  contentType String
  byteSize    Int
  width       Int
  height      Int
  sha256      String   @db.Char(64)
  // Who uploaded it: the person or an admin.
  createdById String   @db.Uuid
  createdAt   DateTime @default(now()) @db.Timestamptz(3)

  company   Company @relation(fields: [companyId], references: [id], onDelete: Restrict)
  user      User    @relation("UserAvatarOf", fields: [userId], references: [id], onDelete: Restrict)
  createdBy User    @relation("UserAvatarUploader", fields: [createdById], references: [id], onDelete: Restrict)

  @@index([companyId])
  @@index([createdById])
}
```

Why a table and not columns on `User`: the picture is a stored file with its own lifecycle (clean-up check, key, hash), like `BrandImage`. A new row id per upload is the version in the URL, so the image route can be cached forever. Person references select `avatar: { select: { id: true } }`, so the storage key can never leak into a response, and changing a picture does not touch `User.updatedAt`.

No new enum. Audit rows use `AuditEntity.USER`.

### 3.2 Migration `20261229090300_add_user_profile`

Hand-written SQL applied with `prisma migrate deploy` (the timestamp sorts before 28c's `20261230090000_*`). Then an empty `prisma migrate diff` against the schema.

- `ALTER TABLE "User" ADD COLUMN "emailSignature" TEXT;`
- `CREATE TABLE "UserAvatar" (...)` with the FKs above, unique `userId`, unique `storageKey`, indexes `companyId`, `createdById`.
- CHECKs (raw SQL):
  - `User_email_signature_check`: `"emailSignature" IS NULL OR char_length("emailSignature") BETWEEN 1 AND 500`
  - `UserAvatar_content_type_check`: `"contentType" IN ('image/webp', 'image/png')`
  - `UserAvatar_size_check`: `"byteSize" BETWEEN 1 AND 262144`
  - `UserAvatar_square_check`: `"width" = "height" AND "width" BETWEEN 64 AND 1024`
  - `UserAvatar_sha256_check`: `"sha256" ~ '^[0-9a-f]{64}$'`
- The avatar row's company matches its user's company: enforced by the service (it writes `companyId` from the locked target user). No trigger.

### 3.3 Seed

None. No dev pictures or signatures.

## 4. API contract

All responses use the `{ success, data }` envelope except the image route (4.5). `UUID` params use `ParseUUIDPipe({ version: '4' })`.

### 4.1 Shared wire types (`server/src/users/users.types.ts`, mirrored in `client/src/types/index.ts`)

```ts
export type AvatarRef = { id: string };

/** A person as shown next to a record: name, inactive flag, picture. */
export type PersonRef = UserRef & { avatar: AvatarRef | null };

export type MyProfile = {
  id: string;
  name: string;
  email: string;
  avatar: AvatarRef | null;
  emailSignature: string | null;
  role: { id: string; name: string; systemRole: SystemRole | null };
  team: { id: string; name: string } | null;
  reportingManager: PersonRef | null;
  /** User.createdAt, ISO. */
  memberSince: string;
  /** False unless Q1 is answered yes. */
  canEditName: boolean;
  updatedAt: string;
};
```

`UserRef` stays `{ id, name, isActive }`. `UserSummary` gains `avatar: AvatarRef | null`; `UserSummary.reportingManager` becomes `PersonRef | null`; `UserDetail` gains `emailSignature: string | null`. `OwnerOption` becomes `PersonRef`. `AssigneeOption` and `UserOption` gain `avatar: AvatarRef | null`. `TeamDetail.members[]` and `TeamSummary.manager` gain `avatar`. `MeResponse.user` gains `avatar: AvatarRef | null`.

The image URL is built in one place on the client (`lib/avatar.ts`): `/user-avatars/{avatar.id}/content`.

### 4.2 Own profile (`server/src/users/profile.controller.ts`, `@Controller('profile')`)

| Method and path | Guard | Body / DTO | `data` | Errors |
| --- | --- | --- | --- | --- |
| `GET /profile` | `@AuthenticatedOnly()` | none | `MyProfile` | 401 |
| `PATCH /profile` | `@AuthenticatedOnly()` | `UpdateMyProfileDto` | `MyProfile` | 400 field errors; 400 "Nothing to update" |
| `POST /profile/avatar` | `@AuthenticatedOnly()` | multipart, one part `file`; body `EmptyBodyDto` | `MyProfile` | 400 / 413 / 503 / 500 (4.4) |
| `DELETE /profile/avatar` | `@AuthenticatedOnly()` | `EmptyBodyDto` | `MyProfile` | none beyond 401 (no picture: 200, nothing written) |

The target is always `user.id`. No id in the path, so no scope question arises.

`UpdateMyProfileDto`:

```ts
@IsOptional()
@Transform(normalizeSignature)   // common/transforms.ts, 5.8; '' becomes null
@ValidateIf((_, value) => value !== null)
@IsString()
@MaxLength(EMAIL_SIGNATURE_MAX_LENGTH, { message: 'Keep the signature to 500 characters' })
@IsSignatureLines(EMAIL_SIGNATURE_MAX_LINES, { message: 'Keep the signature to 8 lines' })  // common/validators
emailSignature?: string | null;

// Only if Q1 is answered yes; otherwise this field does not exist and
// forbidNonWhitelisted answers 400 for it.
@IsOptional()
@Transform(collapseSpaces)
@IsString()
@Length(2, USER_NAME_MAX_LENGTH)
name?: string;
```

### 4.3 Another user's picture and signature (`server/src/users/users.controller.ts`)

| Method and path | Guard | Body / DTO | `data` | Errors |
| --- | --- | --- | --- | --- |
| `PATCH /users/:id` (existing) | `@RequirePermission(USERS, 'edit')` | `UpdateUserDto` gains `emailSignature?: string \| null` (same decorators as 4.2) | `UserDetail` | existing; 400 signature field errors |
| `POST /users/:id/avatar` | `@RequirePermission(USERS, 'edit')` | multipart `file`; `EmptyBodyDto` | `UserDetail` | 404 user not found or out of scope; 403 `lockReason` (role wider than the caller's, or Super Admin); plus 4.4 |
| `DELETE /users/:id/avatar` | `@RequirePermission(USERS, 'edit')` | `EmptyBodyDto` | `UserDetail` | 404; 403 as above; no picture: 200, nothing written |

The new paths (`:id/avatar`) do not clash with `GET :id`, `PATCH :id` or the other `:id/...` routes.

### 4.4 Upload rules and errors (both upload routes)

- `FileInterceptor('file', AVATAR_UPLOAD_OPTIONS)`: memory storage, `fileSize: AVATAR_UPLOAD_MAX_BYTES + 1`, `files: 1`, `fields: 0`, `parts: 2`, `headerPairs: 20` (as `BRAND_IMAGE_UPLOAD_OPTIONS`). `AvatarTooLargeInterceptor` turns the parser's 413 into the message below.
- 400 `file` "Choose a picture": no part, or empty.
- 413 "The picture must be 2 MB or smaller".
- 400 `file` "Use a PNG, JPEG or WebP picture": `detectFileType` (extension picks the rule, magic bytes must match) is not one of `image/png`, `image/jpeg`, `image/webp`. The browser's type is never read.
- 400 `file` "This picture can't be used. Save it as PNG, JPEG or WebP, at most 4096 pixels on each side": `imageSize` (extended for WebP, 5.4) returns null, or a side is above `AVATAR_UPLOAD_MAX_PIXELS`, or Chromium cannot decode it.
- 503 "Pictures can't be processed right now. Try again in a moment": `PdfBusyError` (pool queue full). Nothing stored.
- 500 "The picture could not be saved. Try again": storage write failed or the clean-up row could not be settled.

### 4.5 The image (`server/src/users/user-avatars.controller.ts`, `@Controller('user-avatars')`)

`GET /user-avatars/:avatarId/content`, `@AuthenticatedOnly()`. Not the JSON envelope: streams the bytes (`StreamableFile`) with:

```
Content-Type: <row.contentType>
Content-Length: <row.byteSize>
Cache-Control: private, max-age=31536000, immutable
X-Content-Type-Options: nosniff
Content-Disposition: inline
Content-Security-Policy: default-src 'none'; sandbox
```

404 "Picture not found": no row with that id in `user.companyId`, or the stored file is missing (`StorageFileMissingError`). The person may be inactive; old history still shows their face. No audit row per view (pictures are not record files).

### 4.6 Person references that gain `avatar`

Shared select fragment `PERSON_REF_SELECT = { id: true, name: true, isActive: true, avatar: { select: { id: true } } } as const` in `server/src/common/person-ref.ts` (a Prisma select fragment, no logic). Each listed module swaps its local `USER_REF_SELECT` for it **on the fields listed** and types the field as `PersonRef`:

| Route(s) | Field(s) |
| --- | --- |
| `GET /auth/me`, `POST /auth/login` (`me`) | `user.avatar` (5.10) |
| `GET /users`, `GET /users/:id`, `GET /users/options` | `avatar`, `reportingManager` |
| `GET /users/owner-options`, `GET /users/assignee-options` | `avatar` |
| `GET /teams`, `GET /teams/:id` | `manager`, `members[]` |
| `GET /leads`, `GET /leads/:id` | `owner` |
| `GET /accounts`, `GET /accounts/:id` | `owner` |
| `GET /contacts`, `GET /contacts/:id` | `owner` |
| `GET /deals`, `GET /deals/:id` | `owner` |
| `GET /follow-ups` and record follow-up lists | `assignee` |
| every `GET /<records>/:id/timeline` | activity `author`; history `actor` and owner from/to (through `AuditService.loadUsers`) |
| client-services work lists and board (`PERSON_SELECT` in `service-cycle-views.ts`) | `assignee` |

`createdBy`, `closedBy`, `changedBy` and every other reference keep `UserRef`. No scope, filter or permission changes on any of these routes.

## 5. Service rules

### 5.1 Module layout

- `server/src/users/profile.controller.ts`, `user-avatars.controller.ts`: routing only.
- `server/src/users/profile.service.ts`: `get(user)`, `update(user, dto)`.
- `server/src/users/user-avatars.service.ts`: `prepare`, `replaceWithin`, `removeWithin`, `abandon`, `open`, the clean-up registration, and `signatureOf(companyId, userId)`. Used by `ProfileService` and `UsersService` (admin routes).
- `server/src/users/avatar-upload.ts`: `AVATAR_UPLOAD_OPTIONS`, `AvatarTooLargeInterceptor`.
- `UsersModule` imports `PdfModule` and `StorageModule` (as `BrandingModule` does). `backend-api` checks for an import cycle; if one appears, report it instead of working around it.

### 5.2 Scope and permissions

- Own routes (`/profile*`): `@AuthenticatedOnly()`, target = `user.id`, company = `user.companyId`. A deactivated person cannot sign in, so cannot reach them.
- Admin routes: `@RequirePermission(USERS, 'edit')`; inside the transaction `lockUser` → `loadTarget` (company + `isInScope(user, USERS, target.id)`, else 404) → `assertManageable` (`UsersAccessService.lockReason`, else 403). Exactly the rules of today's `PATCH /users/:id`. A Team-scope editor reaches only `teamScopeUserIds`; an Admin cannot change a Super Admin's picture.
- `UserDetail.actions.editDetails` (already computed) also governs the picture and signature controls in the UI.
- The image route: any signed-in user of the same company (Q3). It is not limited by `USERS` scope, because names of owners are already visible on every record a person can see.
- Never loosened: no change to `ownerScope`, `isInScope`, `lockReason`, or any record module's scope.

### 5.3 Upload flow (`UserAvatarsService`), same pattern as `BrandingService.upload`

1. `prepare(file)`, before any transaction and before anything is stored: no file → 400; size → 413; `detectFileType` → 400; `imageSize` → 400 when null or above 4096 px; `PdfService.squareImage(bytes, contentType, AVATAR_SIDE_PX, AVATAR_WEBP_QUALITY)` (5.4) → 400 when null, 503 on `PdfBusyError`. Then `storageKey = users/{companyId}/avatars/{targetUserId}/{uuid}.{webp|png}`, `FileCleanup.expect(key)`, `storage.save(key, normalized, contentType)` (try/catch; on failure `abandon` and 500).
2. One `$transaction`: `lockUser` (`FOR NO KEY UPDATE`) and, for admin routes, `loadTarget` + `assertManageable`; read the current `UserAvatar` (if any); delete it and `cleanup.dueNowWithin(tx, oldKey)`; create the new row (`companyId` = target's company, `createdById` = `user.id`); `cleanup.settleWithin(tx, newKey)` (false → 500); audit row (5.7).
3. After the commit: `cleanup.remove(oldKey)` in try/catch (a failure leaves the file for the hourly job).
4. On any error after step 1: `abandon` (`settleFailedUpload`), as branding does; if the row turns out saved, answer success.
5. `onModuleInit`: `StoredContentRegistry.register({ key: 'user-avatars', isUsed: storageKey → userAvatar.findFirst({ where: { storageKey } }) !== null })`.

Remove: one transaction: `lockUser` (+ admin checks), find the row; none → return without writing; else delete, `dueNowWithin(oldKey)`, audit; after commit `cleanup.remove(oldKey)`.

Two uploads for one person at once serialise on the user row lock; the second replaces the first and both old files are cleaned.

### 5.4 Picture processing (no new dependency)

- `common/image-size.ts` gains WebP (`RIFF....WEBP` with `VP8 `, `VP8L` or `VP8X` chunk), pure, with specs. Needed so the pixel cap is checked from the header before Chromium decodes anything.
- `PdfService.squareImage(bytes, contentType, side, quality): Promise<{ bytes: Buffer; contentType: 'image/webp' | 'image/png' } | null>`, in the same pool as `checkImage` (`javaScript: true`, CSP `default-src 'none'; img-src data:`, every non-`data:` request aborted, the pool's queue and timeouts). In the page: wait for `img.decode()`; draw the centre square of the image onto a `side x side` canvas with `imageSmoothingQuality = 'high'`; `canvas.toDataURL('image/webp', quality)`; if the result is not `data:image/webp`, use `toDataURL('image/png')`. Node checks the magic bytes and that `imageSize` of the result is `side x side`, and returns null otherwise. Never inside a DB transaction.
- Re-encoding through a canvas keeps only pixels, so EXIF, GPS, ICC comments and any trailing data are gone. Chromium applies EXIF orientation when drawing (`image-orientation: from-image` is the default), so phone photos come out upright. `backend-api` confirms the orientation and the WebP encoder on the installed Chromium and records it in `library-docs.md` (puppeteer section).
- Crop: the client crops (6.4) and uploads a square; the server always centre-crops too, so a direct API upload of a wide image still gives a square.
- HEIC/HEIF: refused by type (Safari on iPhone turns a photo into JPEG when the input accepts only PNG, JPEG and WebP). Gap stated, not planned around.

### 5.5 Signature rules

- Plain text. `normalizeSignature` (in `common/transforms.ts`): `\r\n` and `\r` to `\n`; tabs to a space; remove control, zero-width and text-direction characters (the set `cleanFileName` removes, keeping `\n`); trim the end of every line; drop blank lines at the start and end; at most one blank line in a row; result `''` becomes `null`.
- Caps: `EMAIL_SIGNATURE_MAX_LENGTH = 500` characters (after normalising), `EMAIL_SIGNATURE_MAX_LINES = 8` (blank lines count). DB CHECK on length.
- Only text: no HTML, no Markdown, nothing turned into links by us (mail clients may link a bare URL; that is their behaviour).

### 5.6 Saving the signature

- `PATCH /profile` and `PATCH /users/:id`: one transaction, `lockUser`, (admin: `loadTarget`, `assertManageable`), compare with the stored value, write only when it changed, `user.updated` audit row through `diffFields` with `emailSignature` in the allow list. No change → return the current view, no audit row (as `update` does today).
- `UsersService.update` keeps its "Nothing to update" 400 when no field is present; with `emailSignature` present and unchanged it returns the detail.
- `PATCH /profile` with `name` (only if Q1 = yes): same transaction, same `user.updated` row with `name`.

### 5.7 Audit

| Action | Entity | `before` | `after` |
| --- | --- | --- | --- |
| `user.avatar_changed` | `USER`, `entityId` = the person | `{ avatarId, sha256 }` of the replaced picture, or absent | `{ avatarId, sha256, byteSize, contentType }` |
| `user.avatar_removed` | `USER` | `{ avatarId, sha256 }` | absent |
| `user.updated` (existing) | `USER` | `{ emailSignature }` and/or `{ name }`, only changed fields | same |

- Actions match `^[a-z]+\.[a-z_]+$`; both new ones go in `AUDIT_FIELD_ALLOW_LIST` (`['avatarId', 'sha256', 'byteSize', 'contentType']`), `AUDIT_ENTITY` map and `audit-kinds.ts` (`CHANGED` for changed, `REMOVED` for removed). `'user.updated'` allow list becomes `['name', 'email', 'emailSignature']`.
- Never image bytes, storage keys or file names. The actor is the signed-in person (self or admin). Written in the same transaction as the change.
- Client audit labels (`lib/audit.ts` or wherever the viewer's action labels live): "Picture changed", "Picture removed".

### 5.8 Constants (`server/src/common/constants.ts`; client mirrors for quick checks)

```ts
export const AVATAR_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_UPLOAD_MAX_PIXELS = 4096;
export const AVATAR_SIDE_PX = 256;
export const AVATAR_WEBP_QUALITY = 0.86;
export const EMAIL_SIGNATURE_MAX_LENGTH = 500;
export const EMAIL_SIGNATURE_MAX_LINES = 8;
```

Client only: `AVATAR_SOURCE_MAX_BYTES = 20 MB` (largest file the crop dialog opens), `AVATAR_CROP_OUTPUT_PX = 512`.

### 5.9 Which emails carry a signature

| Email | Sent by | Signature |
| --- | --- | --- |
| Quotation send and resend (`QuotationsService.email`) | the signed-in person | that person's, read at send time |
| Proforma send (`ProformaSendService`) | the signed-in person | that person's |
| Tax invoice send (`TaxInvoicesService.send`) | the signed-in person | that person's |
| First "documents needed" email (`DocumentRequestsService`) | the person who asks | that person's, after their name line |
| Automatic first proforma after online acceptance (`AutoProformaService`) | automatic, signs as `chooseSender` | Q2 (recommended: the chosen person's signature; none when it falls back to the company) |
| Automatic later-period proforma (`AutoPeriodProformaService`) | automatic, signs as the deal owner | Q2 (same) |
| Client payment reminders, document follow-up reminders | automatic, sign as the company | none |
| Staff reminder emails, invites, password resets | automatic | none |

Rendering (both template files stay the fixed approved templates; the signature is the only new input):

- `documentEmail(subject, message, link, label, footer, signature: string | null = null)` in `mail/templates/quotation.template.ts`. Text part: `message` + (signature ? `\n\n${signature}` : '') + link part + `\n\n--\n${footer}`. HTML part: the message paragraphs, then `<p>${escapeHtml(signature).replace(/\n/g, '<br>')}</p>`, then the button, then the footer. `quotationEmail`, `proformaEmail`, `taxInvoiceEmail` pass it through.
- `documentRequestEmail`: input gains `signature: string | null`; the closing paragraph becomes `${requester}` + (signature ? `\n${signature}` : '') + `\n${company}`, escaped by the existing `render`.
- The signature is read with `UserAvatarsService.signatureOf(companyId, userId)` (`UsersModule` export) at send time, never from the request body and never cached. For Q2, `Recipient` (from `UsersService.recipientFor`) gains `emailSignature`, and `SenderCandidate` / `chooseSender` carry it.
- The default message wording in `/settings/quotations` and `/settings/proformas` is unchanged ("Kind regards,\n{sender}"); the signature follows it. The profile help text says what to put in a signature (6.3), so the name is not written twice.

### 5.10 `/auth/me`

`AuthUser` is not changed (it is built on every request and used by many specs). `AuthService.meFor(user)` returns `toMeResponse(user)` plus `user.avatar`, read with one indexed query on `UserAvatar.userId`. Used by `GET /auth/me` and the login response.

### 5.11 Invariants from `architecture.md` that apply

- "Controllers contain no Prisma calls and no business logic."
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." (uploads take `EmptyBodyDto` plus the file, as brand images do)
- "Every service method that touches owned records takes the current user and applies company + permission scope" (users are not owned records; the `USERS` scope and `lockReason` apply to admin routes).
- "Attachments stream only after permission + scope checks on the parent record. Stored content is only written or removed with a `FileCleanup` row to settle it." (the second sentence applies to pictures)
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request."
- "`DealStageHistory` and `AuditLog` are append-only" (only inserts).
- "Reminders to clients go only to contacts flagged as billing/primary contacts and use approved templates." (no signature on reminders; the templates stay fixed files)
- "Frontend components never call `fetch`/`axios` directly; Redux slices never hold server data."
- "Every RTK Query mutation defines correct `invalidatesTags`."
- "No hardcoded hex values or raw Tailwind colors — use tokens from `ui-tokens.md`." (the UI; email HTML keeps its existing inline styles)
- "UI uses only installed shadcn components; `components/ui/*` files are never edited unless the developer explicitly asks."
- Logs carry ids only: never a file name, signature text or email address.

### 5.12 Domain events

None emitted or consumed.

### 5.13 Deploy

- Pictures live under `STORAGE_PATH/users/{companyId}/avatars/...`, inside the existing `vgcgcrm_uploads_data` volume (`/app/private-uploads`). Nothing changes in `docker-compose.yml`, the env file or Nginx Proxy Manager (2 MB is far below the 11 MB upload size already needed).
- Chromium is already in the server image (PDFs).
- The backup in `context/deploy.md` tars the whole uploads volume, so pictures are included. `docs-keeper` adds one line under Backup: "The uploads volume also holds profile pictures under `users/` (feature 28d)." Same line for the go-live list of feature 16 (encrypted disk, daily backup) in `progress-tracker.md`.

## 6. Frontend contract

### 6.1 Types and helpers

- `client/src/types/index.ts`: every type in 4.1; `MeResponse.user.avatar`; `UserSummary`, `UserDetail`, `OwnerOption`, `AssigneeOption`, `UserOption`, `TeamSummary`, `TeamDetail`, and the owner/assignee/author/actor fields of 4.6 typed `PersonRef`.
- `client/src/lib/initials.ts`: `initials(name)` (moved from `UserMenu` and `ServiceAssignee`, which both import it).
- `client/src/lib/avatar.ts`: `avatarContentPath(avatar)`, `checkAvatarSource(file)` (type and 20 MB for a quick message; the server decides).
- `client/src/lib/email-signature.ts`: the same normalising as 5.5, for the live preview and counters.

### 6.2 RTK Query: `client/src/store/api/usersApi.ts` (the `users` server module owns `/profile` and `/user-avatars`; no new tag type)

Tags: `PROFILE = { type: 'User', id: 'PROFILE' }`, plus the existing `ME`, `USER_LIST`, `USER_OPTIONS`, `OWNER_OPTIONS`, `TEAM_LIST`.

```ts
const AVATAR_SEEN_IN = ['Lead', 'Account', 'Contact', 'Deal', 'FollowUp', 'Activity', 'ServiceCycle', 'ClientService'] as const;
const avatarChanged = (id: string) => [ME, PROFILE, { type: 'User', id }, USER_LIST, USER_OPTIONS, OWNER_OPTIONS, TEAM_LIST, ...AVATAR_SEEN_IN];
```

| Endpoint | Request | providesTags / invalidatesTags |
| --- | --- | --- |
| `getMyProfile` query | `GET /profile` | provides `[PROFILE]` |
| `updateMyProfile` mutation | `PATCH /profile` `{ emailSignature?, name? }` | invalidates `[PROFILE]` (+ `ME`, `USER_LIST`, `OWNER_OPTIONS` when `name` is sent) |
| `uploadMyAvatar` mutation | `POST /profile/avatar`, `FormData` part `file`, optional `UPLOAD_PROGRESS_HEADER` | invalidates `avatarChanged(me.id)` on success, `[]` on error |
| `removeMyAvatar` mutation | `DELETE /profile/avatar`, body `{}` | same |
| `uploadUserAvatar` mutation | `{ id, file, progressKey? }` → `POST /users/:id/avatar` | invalidates `avatarChanged(id)` |
| `removeUserAvatar` mutation | `DELETE /users/:id/avatar`, body `{}` | invalidates `avatarChanged(id)` |
| `updateUser` (existing) | adds `emailSignature` | unchanged tags |
| `userAvatarContent` query | `avatarId` → `GET /user-avatars/:id/content`, `responseHandler: fileResponseHandler`, no `cache: 'no-store'` (the browser may use its own cache, the URL never changes) | no tags (content never changes); `keepUnusedDataFor: 3600`; revokes the object URL in `onCacheEntryAdded`, as `brandImageContent` does |

Upload mutations are started with `initiate(arg, { track: false })` (a `File` is not serialisable), as `uploadBrandImage`. Replacing a picture means a new avatar id, so old object URLs simply age out.

`authApi.getMe` is unchanged apart from the type.

### 6.3 `/profile` (`client/src/app/(protected)/profile/page.tsx` renders `ProfileView`)

Full width on the `bg-muted/40` shell, no `max-w-xl`. `ContentSurface` panels, never nested; no Card inside a surface.

```
┌ ProfileHeaderCard (full width) ─────────────────────────────────────────────┐
│ [ 96px avatar ]  Name (text-xl font-semibold)        [Change picture] [Edit signature] │
│                  email · role Badge · team · Member since Dec 2026                      │
└─────────────────────────────────────────────────────────────────────────────┘
┌ left: minmax(0,1fr) ───────────────────────┐ ┌ right: 24rem ───────────────┐
│ Profile picture  (AvatarField, #picture)   │ │ Work details (WorkInfoCard) │
│ Email signature  (EmailSignatureField,     │ │ Password (ChangePasswordForm│
│   #signature; editor | live preview)       │ │   variant="plain")          │
└────────────────────────────────────────────┘ └─────────────────────────────┘
```

- Grid `grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]`; one column below `lg`, in the order header, picture, signature, work details, password. Each block is its own `ContentSurface` with a section title (`text-base font-semibold`) and a supporting line.
- Header buttons are outline and scroll to `#picture` / `#signature`. The role badge follows `UserMenu` (Super Admin badge; others secondary `Badge` with the role name).
- **Profile picture**: `AvatarField` (6.4) with the 96 px preview, "Upload picture" or "Replace" (outline), "Remove" (ghost, destructive text, `AlertDialog` "Remove your picture? People will see your initials instead."), hint "PNG, JPEG or WebP. You can move and zoom it before saving."
- **Email signature**: `EmailSignatureField`. On `xl` two panes inside the one surface (`grid xl:grid-cols-2 gap-6`, no inner card): left `Textarea` (`min-h-40`, label "Signature", help "Added under your sign-off in quotation, proforma, tax invoice and document emails you send. For example your job title, direct phone and office address."), counters "123 / 500 characters · 4 / 8 lines" (`text-xs text-muted-foreground`, destructive when over); right a live preview on `bg-muted/40 rounded-xl p-4`, labelled "Preview", showing "Kind regards,\n{your name}" then the signature in `whitespace-pre-line text-sm`. Save (solid primary) is enabled only when changed and valid; "Clear" (ghost) empties it. Success toast "Signature saved".
- **Work details**: `WorkInfoCard` with `DetailFields`: Role, Team (or "No team"), Reporting manager (`PersonChip`, or "None"), Member since (full date). Below: "Only an admin can change these." With `PermissionGate module="USERS" action="edit"`: a link "Manage people in Settings" to `/settings/users`. If Q1 = no: Name and Email also show here read-only with "Ask an admin to change your name or email."; if Q1 = yes: a small inline Name form in the header card's edit popover instead (frontend-ui decides, matching `ui-rules` forms).
- **Password**: the existing `ChangePasswordForm` with a new prop `variant: "card" | "plain"` (default `"card"`, so other users of it are unchanged); `"plain"` renders the same fields without the `Card` so it sits in the surface.
- 28c later adds Notifications as one more full-width surface at the bottom with `id="notifications"` (8.3).

States:

- Loading: `Skeleton` header (round 96 px + two lines) and three section skeletons, `aria-busy`, `aria-label="Loading your profile"`.
- Error: destructive `Alert` "Your profile could not be loaded." with Retry (`refetch`). `ChangePasswordForm` still renders (it does not need the profile).
- No picture: initials. No signature: preview shows only the sign-off, with "No signature yet" in muted text.

### 6.4 Components (new unless stated)

| Component | File | Notes |
| --- | --- | --- |
| `UserAvatar` | `components/common/UserAvatar.tsx` | Props `{ person: { name: string; avatar?: AvatarRef \| null }; size?: 'sm' \| 'default' \| 'lg' \| 'xl'; decorative?: boolean }`. shadcn `Avatar` + `AvatarImage` (object URL from `useUserAvatarContentQuery(avatar.id, { skip: !avatar })`) + `AvatarFallback` (initials). `xl` = `className="size-24"` on the root (size only, 9.2 row). `decorative` sets `aria-hidden` when the name is shown next to it; otherwise `alt` = name. A failed image falls back to initials with no message. |
| `PersonChip` | `components/common/PersonChip.tsx` | `UserAvatar size="sm" decorative` + name + " (inactive)". `ServiceAssignee` uses it (its look stays). |
| `AvatarCropDialog` | `components/profile/AvatarCropDialog.tsx` | shadcn `Dialog` (`sm:max-w-lg`). Square stage with a round mask; drag to move (pointer events, `touch-action: none`); zoom `Slider` 1x to 4x; keyboard: arrows move, `+`/`-` zoom, with a visible hint. Save draws the visible square to a 512 x 512 canvas and `toBlob('image/jpeg', 0.92)`; Cancel discards. Shows the original's name and size; errors inline `role="alert"`. Uses `createImageBitmap`/`<img>` only; no library. |
| `AvatarField` | `components/profile/AvatarField.tsx` | Preview, Upload/Replace (over a visually hidden `input type="file" accept="image/png,image/jpeg,image/webp"`), Remove with `AlertDialog`, `Progress` while uploading (as `CompanyLogoField`), server field message inline. Props `{ person, onUpload(file, progressKey), onRemove(), disabled? }` so `/profile` and the admin dialog share it. |
| `EmailSignatureField` | `components/profile/EmailSignatureField.tsx` | Editor + counters + preview (6.3). Props `{ value, senderName, onSave(value \| null), saving, error }`; `layout: 'split' \| 'stacked'` (stacked in the admin dialog). |
| `ProfileHeaderCard`, `WorkInfoCard`, `ProfileView` | `components/profile/` | As 6.3. |
| `ChangePasswordForm` (changed) | `components/auth/ChangePasswordForm.tsx` | `variant` prop only. |
| `UserEditDialog` (changed) | `components/users/UserEditDialog.tsx` | Becomes a wide two-pane dialog (`ScrollDialogContent`, `sm:max-w-4xl`, pinned footer): left 18rem column `AvatarField` (saves on its own, with `uploadUserAvatar` / `removeUserAvatar`); right the existing Name and Email form plus `EmailSignatureField layout="stacked"`; one Save for name, email and signature (sends only changed fields). Title "Edit {name}". Stacks on phones. Opened from "Edit details" as today, only when `actions.editDetails`. |
| `SendDocumentForm` (changed), `SendTaxInvoiceDialog`, `AskForDocumentsDialog` | existing | Under the message, a read-only block "Your signature" (`whitespace-pre-line text-sm`, `bg-muted/40 rounded-xl p-3`) from `useGetMyProfileQuery`, with a "Change in your profile" link (`/profile#signature`). No signature: one muted line "No email signature. Add one in your profile." Loading or error of the profile query never blocks sending. |

### 6.5 Where pictures appear (client)

| Surface | Component(s) | Size |
| --- | --- | --- |
| Header menu trigger and menu label | `UserMenu` | `lg` trigger (as today), `default` in the label |
| Users list name cell; team detail members and manager | `UserTable`, team member list in `components/teams/` | `sm` |
| People pickers | `PersonSelect` option rows (so `OwnerSelect`, `FollowUpAssigneeSelect`, and the reassign / hand-over pickers), `UserCombobox` | `sm` before the name |
| Owner / assignee column | `LeadTable`, `AccountTable`, `ContactTable`, `DealTable`, `FollowUpTable` | `PersonChip` |
| Record headers (owner) | `LeadHeader`, `DealHeader`, company and contact detail headers (`AccountDetailView`, `ContactDetailView`) | `PersonChip` |
| Timeline | `ActivityEntry` / `ActivityCompactEntry` author, `HistoryEntry` actor | `sm` |
| Service work | `ServiceAssignee` (via `PersonChip`) | `sm` |

Lists stay dense: the chip keeps the row height `h-10`.

### 6.6 shadcn primitives

- Install: `slider` (`npx shadcn@latest add slider`). If the CLI wants to overwrite or downgrade anything already installed (as happened with `chart` in 26 A2), stop and ask the developer.
- Already installed and used: `avatar`, `alert-dialog`, `alert`, `badge`, `button`, `dialog`, `field`, `label`, `progress`, `separator`, `skeleton`, `textarea`, `sonner`.

### 6.7 Registry (docs-keeper)

New entries: `UserAvatar`, `PersonChip`, `AvatarCropDialog`, `AvatarField`, `EmailSignatureField`, `ProfileView` (with `ProfileHeaderCard`, `WorkInfoCard`), `Slider (shadcn)`. Updated: `UserMenu`, `ChangePasswordForm` (`variant`), `UserTable`, `PersonSelect`, `SendDocumentForm`, `ServiceAssignee`/`ServiceTable` notes, `UserEditDialog` (wide two-pane).

## 7. Tests

The developer's standing direction is lean testing: a manual test plus one review pass per feature; DB and e2e suites go to the combined test pass. So 7.1 is written with the build, 7.2 and 7.3 are listed for the combined pass.

### 7.1 Unit specs (with the build)

- `common/image-size.spec.ts`: WebP `VP8 `, `VP8L`, `VP8X` sizes; cut-short and wrong headers return null.
- `common/transforms.spec.ts` (`normalizeSignature`): CRLF, tabs, zero-width and bidi characters, trailing spaces, blank edges, triple blank lines, empty → null.
- Validator spec for `IsSignatureLines` (8 lines pass, 9 fail, blank lines count).
- `mail/templates/quotation.template.spec.ts`: with a signature `<b>Sam</b> & "Co"\nDirect: 050`, the HTML part has `&lt;b&gt;Sam&lt;/b&gt; &amp; &quot;Co&quot;<br>Direct: 050` and no raw tag; the text part has the signature as written after one blank line, before the link line; without a signature both parts equal today's output.
- `mail/templates/document-request.template.spec.ts`: signature between requester and company, escaped; reminders unchanged.
- `user-avatars.service.spec.ts` (mocks): refusals happen before `storage.save`; the transaction deletes the old row, marks the old key due, creates the new row, settles the new key and writes `user.avatar_changed` with no bytes, key or file name; a storage failure calls `abandon`; remove with no picture writes nothing.
- `profile.service.spec.ts`: unchanged signature writes no audit row; changed writes `user.updated` with only `emailSignature`.

### 7.2 Guard and scope tests (combined pass)

Per built-in role (Super Admin, Admin, Manager, Sales, Service staff) and a custom role:

- `GET/PATCH /profile`, `POST/DELETE /profile/avatar`: 200 for every role; 401 without a session. `PATCH /profile` with `email` → 400 (not whitelisted); with `name` → 400 unless Q1 = yes.
- `POST/DELETE /users/:id/avatar`, `PATCH /users/:id` with `emailSignature`: roles without `USERS.edit` → 403. `USERS.edit` at Own scope on someone else → 404. Team scope: inside `teamScopeUserIds` → 200, outside → 404. Admin on a Super Admin → 403 "Only a Super Admin can manage this user." Admin on a role wider than theirs → 403. Super Admin on anyone in the company → 200. A user id of another company → 404.
- `GET /user-avatars/:id/content`: every role → 200 for a colleague's picture (inactive colleague included); another company's avatar id → 404; unknown id → 404; no session → 401. Response headers as 4.5.

### 7.3 Invariant tests (combined pass; DB)

- The stored bytes are a 256 x 256 WebP (or PNG) whatever was uploaded; a JPEG with EXIF GPS and an orientation tag is stored with no `Exif` marker and upright.
- Replacing a picture leaves one `UserAvatar` row for the person; the old file is gone after the commit or picked up by the clean-up job; no `FileCleanup` row is left for the new key.
- A failed DB write after the file save leaves no file behind (clean-up job removes it); a lost answer after commit is reported as success.
- Two parallel uploads for one person: one row at the end, no orphan file.
- The audit log rows for picture changes contain no bytes, key or file name; `AuditLog` triggers still reject update and delete.
- DB CHECKs: signature of 501 characters, a non-square avatar row, content type `image/jpeg`, byte size 0: all refused.
- Emails: quotation, proforma, tax invoice and first document emails carry the sender's current signature; payment reminders and document follow-ups never do; automatic proformas follow the Q2 answer.
- The record lists of 4.6 return the same rows and totals as before for each role (only the `avatar` field is added).

### 7.4 Manual test (no build-plan test line exists for 28d; this is it)

1. As any user, open `/profile` at desktop width: header card with initials, role badge, team, member since; four sections; no `max-w-xl` column.
2. Upload a phone photo (JPEG, portrait, with location data). The crop dialog opens; drag and zoom; save. The header avatar and the profile card update without a reload.
3. Download the image from the browser's network tab: 256 x 256, WebP, upright, no EXIF (check with any EXIF viewer).
4. Open Leads, Companies, Contacts, Deals and Follow-ups lists, a lead and a deal page, a timeline with your notes and history, `/settings/users`, the owner picker in Reassign, and the service work board: your picture shows; people without one show initials.
5. Replace the picture; it changes everywhere after the lists refresh. Remove it; initials come back. Check the audit log viewer: "Picture changed" and "Picture removed" entries, no file details.
6. Try a 3 MB file (after crop it is small, so use the API or a tool to post one directly): 413 "The picture must be 2 MB or smaller". Try a `.png` that is really a PDF: "Use a PNG, JPEG or WebP picture".
7. Write a signature with 9 lines: "Keep the signature to 8 lines". Write `<b>Direct</b> 050 123 4567` on two lines; the preview shows it as typed. Save.
8. Send a quotation to a test inbox (Mailtrap or similar): the signature is under "Kind regards, {name}", the `<b>` shows as text in the HTML view and as written in the text view. Repeat for a proforma, a tax invoice and "Ask the client for documents".
9. Let a payment reminder go out: it has no signature.
10. As Admin, open `/settings/users` → Edit details on a Sales user: change their picture and signature; save. Try the same on the Super Admin: the action is not offered (and the API answers 403).
11. As Sales (no `USERS.edit`): `/profile` works fully; `/settings/users` stays hidden; `POST /users/{other}/avatar` by hand → 403.
12. Repeat 1, 2 and 7 at 390 px width (sections stack; the crop dialog works by touch) and in dark view.
13. Change the password from `/profile`: works as before.

## 8. Work split

### 8.1 Agents and order

1. `db-schema`: section 3 (schema, migration `20261229090300_add_user_profile` with the CHECKs, applied with `migrate deploy`, empty `migrate diff`, client generated). No seed change.
2. In parallel, once step 1 has generated the client (sections 3 to 6 are complete):
   - `backend-api`: 4 and 5 (users module files, `PdfService.squareImage`, `image-size` WebP, transforms and validator, constants, audit types, the `PERSON_REF_SELECT` swap in the modules of 4.6, `/auth/me`, the mail template and sender changes of 5.9, `library-docs.md` puppeteer note on orientation and WebP encoding).
   - `frontend-ui`: 6 (types, `usersApi.ts`, helpers, `slider` install, profile components and page, admin dialog, avatars on the surfaces of 6.5, signature block in the send dialogs).
3. `test-writer`: 7.1 only (7.2 and 7.3 are added to the combined test pass list in `progress-tracker.md`).
4. `invariant-reviewer`: one pass on the diff.
5. `docs-keeper`: `build-plan.md` (28d entry, Phase 10, between 28 and 28c), `progress-tracker.md`, `ui-registry.md` (6.7), `architecture.md` storage table row, `db-schema.md` (`User.emailSignature`, `UserAvatar`), `deploy.md` backup line, `project-overview.md` `/profile` line.

### 8.2 Hand-off notes

- `backend-api` must not change any scope, permission or filter in the modules of 4.6; only the select fragment and the response type.
- If `UsersModule` → `PdfModule` creates a module cycle, stop and report it.
- `frontend-ui` must not edit `components/ui/*`.

### 8.3 Effect on 28c

28c section 6.5 says `/profile` "adds `NotificationSettings` under `ChangePasswordForm`". With this layout it becomes one more full-width `ContentSurface` at the bottom of `ProfileView` with `id="notifications"`. The orchestrator updates that line in the 28c plan when this plan is answered (no other 28c change).

## 9. Open questions

### 9.1 Questions for the developer

1. **May a person change their own name from `/profile`?** Recommended: **No, admin-only (as email).** The name prints on quotations and proformas as `{sender}`, and on reports; an admin fixes typos in `/settings/users`. The profile shows "Ask an admin to change your name or email." (If yes: `PATCH /profile` gains `name`, audited as `user.updated`; the contract in 4.2 and 6.3 already covers both answers.)
2. **Signatures on automatic emails.** Recommended: the **automatic first proforma** and **automatic later-period proformas** use the signature of the person they already sign as (`{sender}` and reply-to: the quotation sender or the deal owner), and none when they fall back to the company name. **Scheduled client reminders** (payment, document follow-ups) carry **no** signature; they sign as the company. **No company-wide signature** for now (it would belong with editable wording in `/settings/templates`).
3. **Who can see a colleague's picture?** Recommended: **any signed-in person in the same company**, not limited by `USERS` scope, because owner names are already visible on every record they can see. The alternative (only people inside your `USERS` scope) would show initials for owners on records you can open, which defeats the feature.
4. **Cropping.** Recommended: **a crop dialog on the client** (drag and a zoom slider, needs the shadcn `slider` installed) **plus a centre crop on the server** for direct uploads. The simpler alternative is no dialog, only the server's centre crop (off-centre faces get cut).
5. **The signature text in the audit log.** Recommended: **store the old and new text** in `user.updated`, as for name and email (it is at most 500 characters of business contact details). The alternative is recording only "signature changed" with no text.

**Answered (developer, 2026-12-25): "all recommended".** Q1 name stays admin-only; Q2 automatic proformas use the signature of the person they already sign as, none when they fall back to the company name, scheduled client reminders none, no company-wide signature; Q3 any signed-in user of the same company sees a colleague's picture; Q4 browser crop dialog with the shadcn `slider` plus the server centre crop; Q5 the audit log keeps the old and new signature text.

### 9.2 Known-conflicts rows to add to `CLAUDE.md` (orchestrator, when answered; added 2026-12-25)

| Docs say | Use |
| --- | --- |
| db-schema `User` has no picture or signature; architecture storage table has no profile pictures | Plan 28d: table `UserAvatar` (one per user, new row per upload, re-encoded 256 x 256 WebP or PNG) and `User.emailSignature` (plain text, at most 500 characters and 8 lines); pictures under `users/{companyId}/avatars/{userId}/{uuid}.{ext}`, served by `GET /user-avatars/:id/content` to any signed-in user of the same company, cached as immutable (developer decision, 2026-12-25) |
| project-overview `/profile` (password only) | Plan 28d: `/profile` has a header card, picture, email signature, read-only work info and password; admins with `USERS` Edit change another person's picture and signature in `/settings/users` (developer decision, 2026-12-25) |
| code-standards approved list has no image library | Plan 28d: pictures are cropped and re-encoded by the existing puppeteer Chromium (canvas), which also strips metadata; no `sharp` or other image package (developer decision, 2026-12-25) |
| Staff document emails are the staff message plus the footer; client-facing wording is fixed | Plan 28d: the sender's own signature follows the message in quotation, proforma and tax invoice emails and in the first document request email; scheduled client reminders have none; automatic proformas per plan 28d Q2 (developer decision, 2026-12-25) |
| ui-rules: keep generated geometry; shadcn `Avatar` sizes `sm`, `default`, `lg` | Plan 28d: `UserAvatar size="xl"` sets `size-24` on the `Avatar` root for the profile header (size only, shape unchanged) (developer decision, 2026-12-25) |
| ui-rules: record forms use a wide right side sheet | Plan 28d: the admin "Edit details" for a user is a wide two-pane dialog (picture left, name, email and signature right) (developer decision, 2026-12-25) |

### 9.3 Gaps stated, not planned around

- HEIC/HEIF pictures are refused (5.4).
- The EXIF orientation and the WebP encoder are expected from Chromium's defaults; `backend-api` confirms them on the installed version and the server falls back to PNG when WebP encoding is missing.
- Pictures on surfaces outside 6.5 (dashboard, reports, billing, audit viewer, kanban cards, filters, bell) come later; their data already carries `avatar` where it shares `PersonRef`.
