# Feature 28: Meta Lead Ads Integration

Build-plan entry: `context/build-plan.md` → 28 "Meta Lead Ads Integration" (developer decision, 2026-12-24): Settings → Integrations; connect Facebook (Facebook Login for Business); choose Pages and lead forms; per-form source, assignee and field mapping; leadgen webhook with signature check; fetch missed leads; dedupe on the Meta lead id; tokens stored encrypted.

**Status of this contract:** answered for Q1 to Q18 on 2026-12-24 (see "Answered 2026-12-24" in section 9): Q2 and Q3 changed, Q12 and Q14 confirmed, the rest as recommended. Sections 3 to 7 reflect the answers. The public legal pages (section 2, Part A) added Q19 to Q25, answered on 2026-12-24 (see section 9).

Built in two parts, each with its own build check, manual test and commit:

- **Part A — Connect and receive.** Encryption helper, Meta tables, Settings → Integrations, connect / reconnect / disconnect, Pages and forms, per-form settings, the webhook (verify + signed POST), the database-polled intake timer, the lead create path, the activity list, deauthorize and data-deletion callbacks (Meta needs these before the app can go Live).
- **Part B — Catch up and stay healthy.** Fetch missed leads (last 90 days, paged), the 6-hourly health check (token validity, data-access expiry, Page subscription repair), admin alerts, the "possible duplicate" hint and the "From Facebook form …" line on the lead page.

Facts found while planning that the orchestrator should know:

- **Leads are already prepared for automatic intake** (plan 10 §"Ready for automatic leads"): `Lead.intakeKey` (unique per company, CHECK not blank), `createdById` nullable only when `intakeKey` is set (CHECK `Lead_creator_or_intake`), `sourceId` nullable, `Lead.intakeAnswers` JSON with a shape CHECK (≤ 50 pairs, ≤ 64 KB), `toIntakeAnswers()` / `readIntakeAnswers()` in `server/src/leads/lead-intake.ts` (nothing calls `toIntakeAnswers` yet), the "Added automatically" header line (`LeadHeader.tsx`) and the form-answers card (`LeadNeeds.tsx`). Plan 10 said: "Page, form, campaign and ad ids go on a later intake record, not on `Lead`." This plan's `MetaLeadEvent` is that record.
- **The Meta lead source exists**: `LeadSource.systemKey = META_LEAD_ADS` (seeded as "Meta Ads"; can be renamed or deactivated, never deleted).
- **No lead-create path without a signed-in user exists.** `LeadsService.insertWithin` sets `createdById: user.id`, validates strictly and calls `lockAssignee` with the caller's scope. Imports run as the person who started them (`UsersService.actingUserFor`). This plan adds `LeadsService.intakeWithin` (5.6).
- **No encryption helper exists** in `server/src/common/`. Only HMAC (`sales-documents/link-token.ts`). This plan adds `common/crypto/secret-box.ts` (AES-256-GCM, `node:crypto`, no package).
- **Raw body is already on**: `main.ts` creates the app with `rawBody: true` (Stripe). The Stripe webhook controller is the pattern (`@Public()`, no DTO, signature over raw bytes, not throttled).
- **The response envelope** (`ResponseInterceptor`) wraps everything except `StreamableFile`. The webhook GET must answer the bare `hub.challenge` string, so it returns a `StreamableFile` of the challenge with `text/plain`.
- **Audit with no person** is supported: `AuditActor = { companyId, id: string | null }`. `FORBIDDEN_KEY = /pass|hash|token|secret|link|url/i` rejects payload keys with those words, so no payload key may contain them.
- **System notifications** are written with `NotificationsService.create({ companyId, userId, kind, title, body, link, dedupeKey }, tx)` after checking the person with `UsersService.recipientFor` (pattern: `proformas/auto-proforma.service.ts`).
- **Default permissions today**: only Super Admin has `SETTINGS.configure` (Admin has SETTINGS View only). Admin has `LEADS` Configure and Assign at Company scope.
- **`server/src/integrations/`** exists but holds only the `AccountingProvider` (manual Tally). Meta gets its own module (5.1).
- **Reference read** (vistamanage `facebookRoutes.ts`, `settingsRoutes.ts`, `facebook-integration-settings.tsx`): OAuth popup → `me/accounts` → first Page only, else `me/businesses` → `owned_pages` first Page; Page token in plain Setting JSON; `POST /{page}/subscribed_apps?subscribed_fields=leadgen`; webhook GET verify; POST answers 200 then processes inline with no signature check, no dedupe, row-count lead numbers, a hard-coded field switch, `selectedFormIds` filter. All weak spots are fixed below: signature check (5.4), encrypted tokens (5.2), every chosen Page (5.3), dedupe on leadgen id (5.5), DB-backed queue (5.5), no row-count numbering (leads have no number in this app; nothing to number), Business-owned Pages merged with personal ones (5.3).

---

## 1. Goal

When done, a person with the new **Integrations** right (Admin and Super Admin by default) opens **Settings → Integrations**, sees a **Meta (Facebook and Instagram lead ads)** card and presses **Connect**. They sign in with Facebook (Facebook Login for Business), come back to the app, and see every Facebook Page they manage, including Pages owned by the firm's Business portfolio. They switch on the Pages that run lead ads; the app lists each Page's lead forms. For each form they choose the lead source, a **holding person** (who holds new leads until a manager or admin assigns them) and which questions fill the lead's name, email, phone, company and job title; every other answer is written into the lead's **What they need** text, one line per question. When someone fills that form on Facebook or Instagram, a **New** lead appears in Leads within about a minute, held by that person, marked **Needs assigning**, with "Added automatically", the chosen source, the answers under What they need, and a line "From Facebook form *Free consultation*". The holding person gets a bell notice. A manager or admin filters Leads by **Needs assigning** and reassigns each lead by hand (or keeps it with the holding person); the marker then goes away. A repeated delivery never makes a second lead. The integration page lists every lead received, with its result (added, skipped and why, failed and why) and a **Retry** for failures. **Fetch missed leads** pulls a form's leads from up to 90 days back. If Facebook access is lost (password change, permission removed, app removed), the card shows **Needs attention** with **Reconnect**, admins get one bell notice, waiting leads are kept and are added after reconnecting. Who can see each new lead follows the normal Leads scope.

---

## 2. Scope

### In

- **Part A**
  - Permission module `INTEGRATIONS` (View, Configure; Company scope only, DB CHECK); Admin on by default (Q1).
  - `common/crypto/secret-box.ts`: AES-256-GCM encrypt / decrypt bound to the row (AAD), key from `INTEGRATIONS_ENCRYPTION_KEY`.
  - Env validation for `META_APP_ID`, `META_APP_SECRET`, `META_LOGIN_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN`, `INTEGRATIONS_ENCRYPTION_KEY` (set together; without them the integration is off and the card says so).
  - Tables `MetaConnection`, `MetaPage`, `MetaLeadForm`, `MetaLeadEvent`, `MetaOAuthState`, `MetaDataDeletion`; one new column `Lead.assignPendingSince` (the "Needs assigning" marker).
  - `MetaGraphClient` provider interface (token `META_GRAPH`) with a `fetch`-based implementation (no axios).
  - Connect (state → Facebook dialog → callback page → finish), reconnect (same flow), disconnect.
  - Pages: list (personal + Business-owned), switch on/off (subscribe / unsubscribe the Page to `leadgen`).
  - Forms: refresh from Meta, per-form settings (on/off, source, holding person, field mapping).
  - Leads: the **Needs assigning** marker (badge, list filter, "Keep with <person>" action), cleared by any reassignment, handover or conversion.
  - Fallback owner for the connection.
  - `GET` + `POST /webhooks/meta` (verify token; `X-Hub-Signature-256` over raw bytes; enqueue; quick answer).
  - `MetaIntakeService` timer: claims queued events, reads the lead from Graph, creates it through `LeadsService.intakeWithin` owned by the form's holding person and marked Needs assigning, retries with back-off, pauses on lost access.
  - Activity list of received leads with Retry.
  - `POST /webhooks/meta/deauthorize` and `POST /webhooks/meta/data-deletion` (signed request), `GET /public/meta/data-deletion/:code` and a public status page (Q13).
  - A bell notice to the holding person for each Meta lead (Q8) and admin attention notices.
  - Audit rows for every settings change and for each lead created (no secrets).
  - **Public legal pages** (developer request, 2026-12-24; Meta needs the privacy policy URL, WhatsApp in 29 reuses them): `/privacy-policy`, `/terms-of-service` and one `/data-deletion` page ("Delete my data": how to ask, plus the Meta deletion status when opened with `?code=`). No sign-in, outside the protected layout, readable, light and dark, print-friendly, linked from the sign-in page footer and from each other. The text is a **draft the firm must review**, clearly marked until approved (Q19). The firm's legal name, address, email and phone are not written into the pages: they come from the existing `COMPANY_PROFILE` setting through one small public read route (Q20).
- **Part B**
  - Fetch missed leads for one form (date from, max 90 days back, paged by the timer, 5,000 cap).
  - Health check every 6 hours: `debug_token` for the user and Page tokens, store expiry and data-access expiry, re-subscribe a Page that lost its subscription, alert 14 days before data access expires.
  - Lead page: "From Facebook form *X* · Page *Y*" (or Instagram) line for leads received from Meta (Q15) and a "Possible duplicate" hint using the existing duplicates route (Q4).
- **Developer setup outside the code (instructions, in scope as a checklist for the developer; verify each screen against Meta's current dashboard at build time and record what was seen in `library-docs.md`):**
  1. developers.facebook.com → My Apps → **Create app** → app type **Business**, linked to the firm's Business portfolio.
  2. Add products **Facebook Login for Business** and **Webhooks**.
  3. App settings → Basic: copy **App ID** (`META_APP_ID`) and **App secret** (`META_APP_SECRET`); set App domains, **Privacy policy URL** `https://<client-host>/privacy-policy`, **Terms of Service URL** `https://<client-host>/terms-of-service`, and the **Data deletion callback URL** `https://<api-host>/webhooks/meta/data-deletion` (if Meta asks for an instructions URL instead, use `https://<client-host>/data-deletion`). The legal pages must be approved by the firm before this step (Q19).
  4. App settings → Advanced: switch on **Require app secret** (the server sends `appsecret_proof` on every call).
  5. Facebook Login for Business → Settings: **Valid OAuth redirect URIs** `https://<client-host>/settings/integrations/meta/callback` (plus `http://localhost:3000/settings/integrations/meta/callback` for development); **Deauthorize callback URL** `https://<api-host>/webhooks/meta/deauthorize`.
  6. Facebook Login for Business → **Configurations** → Create: access token type **User access token**; assets **Pages**; permissions `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `pages_manage_ads`, `leads_retrieval`, `business_management`. Copy the **Configuration ID** (`META_LOGIN_CONFIG_ID`).
  7. Make up a long random string for `META_WEBHOOK_VERIFY_TOKEN`. Webhooks → object **Page** → Subscribe: callback URL `https://<api-host>/webhooks/meta`, verify token = that string → Verify and save → subscribe the field **leadgen**. (The server must be running and reachable over HTTPS for the verify step.)
  8. App roles: while the app uses Standard access, every Super Admin and Admin who will press Connect or Reconnect needs a role on the Meta app (Administrator or Developer): App Dashboard → App roles → Roles → Add people (Q12).
  9. Switch the app to **Live** (needs the privacy policy and data deletion URLs). Real `leadgen` webhooks are delivered only to Live apps.
  10. Meta Business Suite → Business settings → Integrations → **Leads access**: if the Page restricts leads access, allow this app.
  11. Generate the key: 32 random bytes, base64 (`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`) → `INTEGRATIONS_ENCRYPTION_KEY`. Keep it with the database backup secrets; losing it means reconnecting.
  12. Test: developers.facebook.com/tools/lead-ads-testing → choose the Page and form → **Create lead** (7.3).
  13. Local development needs a public HTTPS address for steps 3, 5 and 7: a Cloudflare quick tunnel: `cloudflared tunnel --url http://localhost:4000` (approved 2026-12-24 as a local development tool, not an npm dependency; documented in `code-standards.md` → Dependencies → Developer tools, Q14). The printed `https://….trycloudflare.com` address changes on every start, so steps 3, 5 and 7 must be updated each time; the Webhooks verify step needs the server running. Alternative: test webhooks on the VPS deployment.

### Out

- A stored privacy-request inbox (table, staff screen, admin notices): the Delete my data page prepares an email to the firm instead (Q23).
- Cookie banner: the app sets only sign-in and preference cookies (Q19 content).
- Translations of the legal pages.
- WhatsApp (feature 29), even though it may reuse `secret-box.ts`, the `INTEGRATIONS` module and the Integrations page.
- A generic inbound webhook or web-form intake endpoint like vistamanage's `CrmWebhook` (Q7; ties to the open decision "Whether a public lead-intake endpoint (web form) is in v1").
- Zoho, Google Ads, LinkedIn or any other integration card.
- Sending lead status back to Meta (Conversions API / CRM integration events).
- Ad, ad set and campaign **names**, spend, cost per lead (needs `ads_read`; ids are stored).
- More than one Meta connection per company (Q6).
- Any automatic assignment: round-robin, load-based, working hours or by answer (Q3: leads are assigned by hand).
- The Needs assigning marker on leads that are not from Meta (manual and imported leads always have a chosen owner).
- Automatic follow-up plan or tags on Meta leads (a New lead starts no plan today; unchanged).
- Encryption key rotation tooling (the ciphertext carries a version prefix so it can be added later).
- Redis-backed throttling (`code-standards.md` says "feature 28"; that was written when 28 was Hardening; see section 9 conflicts).
- Multi-company webhook routing beyond "a Page belongs to at most one company" (single company per deployment in v1).

---

## 3. Prisma changes

Migrations (hand-written SQL, applied with `prisma migrate deploy`; verify with an empty `prisma migrate diff`):

1. `20261229090000_add_meta_lead_ads_enums`: `ALTER TYPE` adds (separate migration because `ADD VALUE` cannot be used in the same transaction as the rows that use it):
   - `PermissionModule`: `INTEGRATIONS`
   - `AuditEntity`: `META_CONNECTION`, `META_PAGE`, `META_FORM`, `META_LEAD_EVENT`
   - `NotificationKind`: `NEW_LEAD`, `INTEGRATION_ATTENTION`
   - new enums `MetaConnectionStatus`, `MetaProblem`, `MetaFieldTarget`, `MetaEventStatus`, `MetaEventVia`, `MetaIgnoreReason`, `MetaBackfillStatus`
2. `20261229090100_add_meta_lead_ads`: the tables, foreign keys, indexes, partial unique indexes and CHECKs below.
3. `20261229090200_add_integrations_permission_rows`: one `INTEGRATIONS` row for every role that has permission rows (Admin `canView`, `canConfigure` true; others all false; scope `COMPANY`), and CHECK `RolePermission_integrations_company_only`: `"module" <> 'INTEGRATIONS' OR ("scope" = 'COMPANY' AND NOT "canCreate" AND NOT "canEdit" AND NOT "canDelete" AND NOT "canImport" AND NOT "canExport" AND NOT "canAssign" AND NOT "canSend")` (raw SQL; same shape as `RolePermission_audit_log_view_only`).

### Enums

```prisma
enum MetaConnectionStatus {
  CONNECTED
  NEEDS_RECONNECT // a token stopped working or a permission is missing; settings kept, events wait
  DISCONNECTED    // staff pressed Disconnect or Meta sent deauthorize / data deletion; no tokens kept
}

enum MetaProblem {
  TOKEN_INVALID        // Graph error 190 (expired, password changed, session invalid)
  PERMISSIONS_MISSING  // a required permission was declined or removed
  APP_REMOVED          // deauthorize callback, or 190 / subcode 458
  LEADS_ACCESS_DENIED  // the Page's Leads access does not include this app
  DATA_ACCESS_EXPIRED  // data_access_expires_at passed
}

enum MetaFieldTarget {
  NAME          // full name
  FIRST_NAME    // joined with LAST_NAME into Lead.name
  LAST_NAME
  EMAIL
  PHONE
  COMPANY_NAME
  JOB_TITLE
  REQUIREMENT   // a "Question: answer" line in Lead.requirement ("What they need"); default for every other question
  IGNORE
}

enum MetaEventStatus {
  PENDING  // waiting for the timer (also while the connection needs reconnecting)
  DONE     // a lead was created, or it already existed (leadId set)
  IGNORED  // deliberately not added; ignoredReason says why
  FAILED   // gave up after META_INTAKE_MAX_ATTEMPTS, or an error that retrying cannot fix
}

enum MetaEventVia {
  WEBHOOK
  BACKFILL
  RETRY // staff pressed Retry on an earlier failure (same row, recorded for the list)
}

enum MetaIgnoreReason {
  FORM_OFF        // the form is not switched on
  PAGE_OFF        // the Page is not switched on
  DISCONNECTED    // the integration was disconnected before it was processed
  DELETED_AT_META // Graph says the lead no longer exists (deleted or older than 90 days)
}

enum MetaBackfillStatus {
  RUNNING
  DONE
  FAILED
  CANCELLED
}
```

### Models

```prisma
// One per company. Tokens are AES-256-GCM ciphertext from common/crypto/secret-box.ts, never returned by the API.
model MetaConnection {
  id                  String               @id @default(uuid()) @db.Uuid
  companyId           String               @unique @db.Uuid
  status              MetaConnectionStatus
  problem             MetaProblem?
  problemAt           DateTime?            @db.Timestamptz(3)
  // Missing permission names when problem = PERMISSIONS_MISSING (max 10, CHECK).
  missingPermissions  String[]             @default([])
  // App-scoped Facebook user id of the person who connected, for deauthorize / deletion callbacks.
  facebookUserId      String?
  facebookUserName    String?
  userTokenCipher     String?
  userTokenExpiresAt  DateTime?            @db.Timestamptz(3)
  dataAccessExpiresAt DateTime?            @db.Timestamptz(3)
  connectedById       String?              @db.Uuid
  connectedAt         DateTime?            @db.Timestamptz(3)
  // Holds leads when a form's holding person cannot own leads (5.7). Defaults to connectedById.
  fallbackOwnerId     String?              @db.Uuid
  lastCheckedAt       DateTime?            @db.Timestamptz(3)
  lastWebhookAt       DateTime?            @db.Timestamptz(3)
  disconnectedAt      DateTime?            @db.Timestamptz(3)
  createdAt           DateTime             @default(now()) @db.Timestamptz(3)
  updatedAt           DateTime             @updatedAt @db.Timestamptz(3)

  company       Company    @relation(fields: [companyId], references: [id], onDelete: Restrict)
  connectedBy   User?      @relation("MetaConnectedBy", fields: [connectedById], references: [id], onDelete: Restrict)
  fallbackOwner User?      @relation("MetaFallbackOwner", fields: [fallbackOwnerId], references: [id], onDelete: Restrict)
  pages         MetaPage[]

  @@index([facebookUserId])
}

model MetaPage {
  id               String    @id @default(uuid()) @db.Uuid
  companyId        String    @db.Uuid
  connectionId     String    @db.Uuid
  // Meta's Page id (numeric string).
  metaPageId       String
  name             String
  // Set when the Page was found through a Business portfolio (owned_pages).
  businessId       String?
  businessName     String?
  tokenCipher      String?
  // False when the last connect no longer listed this Page (token cleared).
  available        Boolean   @default(true)
  isSelected       Boolean   @default(false)
  subscribedAt     DateTime? @db.Timestamptz(3)
  // Short Graph error code when subscribing failed (no message text).
  subscribeError   String?
  formsRefreshedAt DateTime? @db.Timestamptz(3)
  createdAt        DateTime  @default(now()) @db.Timestamptz(3)
  updatedAt        DateTime  @updatedAt @db.Timestamptz(3)

  company    Company        @relation(fields: [companyId], references: [id], onDelete: Restrict)
  connection MetaConnection @relation(fields: [connectionId], references: [id], onDelete: Cascade)
  forms      MetaLeadForm[]

  @@unique([companyId, metaPageId])
  @@index([connectionId])
}

model MetaLeadForm {
  id                     String              @id @default(uuid()) @db.Uuid
  companyId              String              @db.Uuid
  pageId                 String              @db.Uuid
  metaFormId             String
  name                   String
  // Meta's status as text (ACTIVE, ARCHIVED, DELETED, DRAFT...), shown only.
  metaStatus             String
  locale                 String?
  // Snapshot of the form's questions: [{ key, label, type }] (CHECK array, <= 50).
  questions              Json
  // [{ key, target }] for every question key (CHECK array, <= 50).
  fieldMap               Json
  isEnabled              Boolean             @default(false)
  sourceId               String?             @db.Uuid
  // Owns new leads until a manager or admin reassigns them (5.7). Required to switch the form on.
  holdingOwnerId         String?             @db.Uuid
  enabledAt              DateTime?           @db.Timestamptz(3)
  updatedById            String?             @db.Uuid
  backfillStatus         MetaBackfillStatus?
  backfillSince          DateTime?           @db.Timestamptz(3)
  // Graph paging cursor ("after"); opaque, not a secret.
  backfillCursor         String?
  backfillFound          Int                 @default(0)
  backfillStartedById    String?             @db.Uuid
  backfillStartedAt      DateTime?           @db.Timestamptz(3)
  backfillFinishedAt     DateTime?           @db.Timestamptz(3)
  createdAt              DateTime            @default(now()) @db.Timestamptz(3)
  updatedAt              DateTime            @updatedAt @db.Timestamptz(3)

  company           Company            @relation(fields: [companyId], references: [id], onDelete: Restrict)
  page              MetaPage           @relation(fields: [pageId], references: [id], onDelete: Cascade)
  source            LeadSource?        @relation(fields: [sourceId], references: [id], onDelete: SetNull)
  holdingOwner      User?              @relation("MetaFormHoldingOwner", fields: [holdingOwnerId], references: [id], onDelete: Restrict)
  updatedBy         User?              @relation("MetaFormUpdatedBy", fields: [updatedById], references: [id], onDelete: Restrict)
  backfillStartedBy User?              @relation("MetaFormBackfillBy", fields: [backfillStartedById], references: [id], onDelete: Restrict)
  events            MetaLeadEvent[]

  @@unique([companyId, metaFormId])
  @@index([pageId])
  @@index([sourceId])
  @@index([holdingOwnerId])
}

// One row per Meta lead (leadgen id), from the webhook or a backfill. The queue and the
// "intake record" plan 10 promised. Holds ids only: answers go straight into the Lead.
model MetaLeadEvent {
  id            String            @id @default(uuid()) @db.Uuid
  companyId     String            @db.Uuid
  leadgenId     String            @unique
  metaPageId    String
  metaFormId    String
  formId        String?           @db.Uuid
  adId          String?
  adsetId       String?
  campaignId    String?
  // "fb" or "ig" from Graph (null until read).
  platform      String?
  isOrganic     Boolean?
  isTest        Boolean           @default(false)
  metaCreatedAt DateTime?         @db.Timestamptz(3)
  via           MetaEventVia
  status        MetaEventStatus   @default(PENDING)
  ignoredReason MetaIgnoreReason?
  attempts      Int               @default(0)
  nextAttemptAt DateTime          @default(now()) @db.Timestamptz(3)
  // Short code only ("GRAPH_190", "NO_OWNER", "HTTP_TIMEOUT"); never a name, address or answer (CHECK <= 64).
  lastErrorCode String?
  leadId        String?           @db.Uuid
  receivedAt    DateTime          @default(now()) @db.Timestamptz(3)
  processedAt   DateTime?         @db.Timestamptz(3)
  updatedAt     DateTime          @updatedAt @db.Timestamptz(3)

  company Company       @relation(fields: [companyId], references: [id], onDelete: Restrict)
  form    MetaLeadForm? @relation(fields: [formId], references: [id], onDelete: SetNull)
  lead    Lead?         @relation("MetaLeadEventLead", fields: [leadId], references: [id], onDelete: SetNull)

  @@index([companyId, receivedAt])
  @@index([formId, receivedAt])
  @@index([leadId])
}

// One-use "state" for the Facebook dialog. Only the SHA-256 of the state is stored.
model MetaOAuthState {
  id        String    @id @default(uuid()) @db.Uuid
  companyId String    @db.Uuid
  userId    String    @db.Uuid
  stateHash String    @unique
  expiresAt DateTime  @db.Timestamptz(3)
  usedAt    DateTime? @db.Timestamptz(3)
  createdAt DateTime  @default(now()) @db.Timestamptz(3)

  company Company @relation(fields: [companyId], references: [id], onDelete: Restrict)
  user    User    @relation("MetaOAuthStateUser", fields: [userId], references: [id], onDelete: Cascade)

  @@index([expiresAt])
}

// Meta's data deletion callback (Q13). No personal data beyond the app-scoped id.
model MetaDataDeletion {
  id               String    @id @default(uuid()) @db.Uuid
  confirmationCode String    @unique
  facebookUserId   String
  companyId        String?   @db.Uuid
  receivedAt       DateTime  @default(now()) @db.Timestamptz(3)
  completedAt      DateTime? @db.Timestamptz(3)
}
```

Back-relations to add: `Company` (all seven), `User` (`MetaConnectedBy`, `MetaFallbackOwner`, `MetaFormUpdatedBy`, `MetaFormBackfillBy`, `MetaFormHoldingOwner`, `MetaOAuthStateUser`), `LeadSource.metaForms`, `Lead.metaEvents`.

Leads from Meta use `intakeKey = 'meta:' || leadgenId` (the existing `@@unique([companyId, intakeKey])` is the final dedupe).

### Change to `Lead` (Q3)

```prisma
  // Set when an automatic lead arrives with a holding person; cleared by LeadsService on any
  // reassignment, handover, conversion or "Keep with". Not null = shown as "Needs assigning".
  assignPendingSince       DateTime?              @db.Timestamptz(3)
```

Why a stored timestamp, not a derived rule ("intake lead whose owner never changed"): the existing list filters, counts and exports work on columns, a derived rule would need the audit history in every list query, and it could not tell "kept with the holding person on purpose" from "never looked at". The timestamp also lets the list sort the oldest waiting lead first.

Raw SQL (migration 2): CHECK `Lead_assign_pending_needs_intake`: `"assignPendingSince" IS NULL OR "intakeKey" IS NOT NULL`; partial index `Lead_assign_pending` on `("companyId", "assignPendingSince") WHERE "assignPendingSince" IS NOT NULL`.

### Raw SQL in migration 2

- Partial unique index `MetaPage_one_company_per_selected_page` on `("metaPageId") WHERE "isSelected"`: a switched-on Page belongs to exactly one company, so the webhook can route by `page_id`.
- Partial index `MetaLeadEvent_due` on `("nextAttemptAt") WHERE "status" = 'PENDING'`.
- Partial index `MetaLeadForm_backfill_running` on `("backfillStartedAt") WHERE "backfillStatus" = 'RUNNING'`.
- CHECK `MetaConnection_tokens_by_status`: `("status" = 'DISCONNECTED' AND "userTokenCipher" IS NULL) OR ("status" <> 'DISCONNECTED' AND "userTokenCipher" IS NOT NULL)`.
- CHECK `MetaConnection_problem_by_status`: `("status" = 'NEEDS_RECONNECT') = ("problem" IS NOT NULL)`.
- CHECK `MetaConnection_missing_permissions_max`: `cardinality("missingPermissions") <= 10`.
- CHECK `MetaPage_selected_needs_available`: `NOT "isSelected" OR "available"`.
- CHECK `MetaLeadForm_questions_shape` and `MetaLeadForm_field_map_shape`: `jsonb_typeof(...) = 'array' AND jsonb_array_length(...) <= 50`.
- CHECK `MetaLeadForm_backfill_counts`: `"backfillFound" >= 0`.
- CHECK `MetaLeadEvent_ignored_reason`: `("status" = 'IGNORED') = ("ignoredReason" IS NOT NULL)`.
- CHECK `MetaLeadEvent_done_has_processed_at`: `"status" <> 'DONE' OR "processedAt" IS NOT NULL`. (Not "DONE needs `leadId`": `leadId` is SetNull on delete, so a future hard lead delete must not fail here. Leads are archived, not deleted, so `leadId` stays set in practice.)
- CHECK `MetaLeadEvent_error_code_length`: `"lastErrorCode" IS NULL OR char_length("lastErrorCode") <= 64`; `MetaLeadEvent_attempts`: `"attempts" >= 0`.
- CHECK `MetaLeadEvent_platform`: `"platform" IS NULL OR "platform" IN ('fb', 'ig')` (other values are stored as null).

### Legal pages (no migration)

`COMPANY_PROFILE` (JSON `Setting`, `server/src/settings/company-profile.ts`) gains one optional field `privacyEmail: string | null` (same email check as `email`; edited in Settings → Company under "Contact for privacy requests"; empty = use `email`) (Q21). JSON, so no migration; `readCompanyProfile` defaults it to null for stored rows.

### Seed

- `server/prisma/seed/built-in-roles.ts`: `INTEGRATIONS: p('COMPANY', 'V Cf')` for Admin; `NONE_COMPANY` for Manager, Sales and Service staff. `buildPermissionMatrix` treats `INTEGRATIONS` like `AUDIT_LOG` (always Company scope; only view and configure can be true).
- No dev records: Meta data cannot be faked usefully. The existing dev seed's automatic leads (`seed:lead-1`…) stay.

---

## 4. API contract

All responses use the `{ success, data }` envelope unless stated. `UserRef = { id: string; name: string; isActive: boolean }`. Every staff route returns **503** "The Meta integration is not set up on the server" when the five env vars are not all set, except `GET /integrations/meta`, which returns `configured: false`.

### 4.1 Shared types

```ts
type MetaQuestion = { key: string; label: string; type: string }; // type as Meta sends it: FULL_NAME, EMAIL, PHONE, CUSTOM...
type MetaFieldMapItem = { key: string; target: MetaFieldTarget };

type MetaFormItem = {
  id: string;
  metaFormId: string;
  name: string;
  metaStatus: string;
  enabled: boolean;
  source: { id: string; name: string; isActive: boolean } | null;
  holdingOwner: UserRef | null;    // owns new leads until someone assigns them
  questions: MetaQuestion[];
  fieldMap: MetaFieldMapItem[];
  leadsAdded: number;              // DONE events of this form (integration figure, not a lead list)
  lastLeadAt: string | null;
  backfill: {
    status: 'RUNNING' | 'DONE' | 'FAILED' | 'CANCELLED';
    since: string;                 // YYYY-MM-DD
    found: number;
    startedBy: UserRef | null;
    finishedAt: string | null;
  } | null;
  problems: ('NO_HOLDING_PERSON' | 'HOLDING_PERSON_CANNOT_OWN' | 'SOURCE_INACTIVE' | 'FORM_NOT_ACTIVE_AT_META')[];
};

type MetaPageItem = {
  id: string;
  metaPageId: string;
  name: string;
  businessName: string | null;
  available: boolean;
  selected: boolean;
  subscribed: boolean;
  subscribeError: string | null;   // plain-word message mapped from the stored code
  formsRefreshedAt: string | null;
  forms: MetaFormItem[];           // [] until the Page is switched on and forms are refreshed
};

type MetaIntegrationState = {
  configured: boolean;
  status: 'NOT_CONNECTED' | 'CONNECTED' | 'NEEDS_RECONNECT' | 'DISCONNECTED';
  problem: MetaProblem | null;
  missingPermissions: string[];
  facebookUserName: string | null;
  connectedBy: UserRef | null;
  connectedAt: string | null;
  dataAccessExpiresAt: string | null;
  fallbackOwner: UserRef | null;
  lastWebhookAt: string | null;
  counts: { waiting: number; failed: number; addedLast7Days: number };
  pages: MetaPageItem[];
};

type MetaEventItem = {
  id: string;
  receivedAt: string;
  via: 'WEBHOOK' | 'BACKFILL' | 'RETRY';
  status: 'PENDING' | 'DONE' | 'IGNORED' | 'FAILED';
  ignoredReason: MetaIgnoreReason | null;
  errorText: string | null;        // plain words mapped from lastErrorCode
  attempts: number;
  nextAttemptAt: string | null;    // PENDING only
  form: { id: string; name: string } | null;
  pageName: string | null;
  platform: 'fb' | 'ig' | null;
  isTest: boolean;
  lead: { id: string; name: string } | null; // only when the reader may open the lead (LEADS view + scope); else null
  leadHidden: boolean;             // true when a lead exists but the reader may not open it
  canRetry: boolean;
};
```

### 4.2 Staff routes (`server/src/meta-leads/meta-leads.controller.ts`, base path `/integrations/meta`)

| # | Method, path | Guard | Body / query | `data` | Errors |
|---|---|---|---|---|---|
| 1 | `GET /integrations/meta` | `@RequirePermission(INTEGRATIONS, 'view')` | none | `MetaIntegrationState` | 401, 403 |
| 2 | `POST /integrations/meta/connect/start` | `INTEGRATIONS, 'configure'` | none (no body; `@HttpCode(200)`) | `{ dialogUrl: string }` | 403, 503 |
| 3 | `POST /integrations/meta/connect/finish` | `INTEGRATIONS, 'configure'` | `FinishMetaConnectDto` | `MetaIntegrationState` | 400 `state` "This sign-in link has expired or was already used. Start again."; 400 `code` "Facebook did not accept the sign-in. Start again."; 400 "Facebook did not give the permissions the app needs: …" (lists missing); 409 "Facebook is connected by another account. Disconnect it first." (different `facebookUserId` while CONNECTED / NEEDS_RECONNECT; Q6); 502 "Facebook did not answer. Try again in a minute."; 503 |
| 4 | `POST /integrations/meta/disconnect` | `INTEGRATIONS, 'configure'` | none | `MetaIntegrationState` | 409 "Not connected"; 503 |
| 5 | `PATCH /integrations/meta/fallback-owner` | `INTEGRATIONS, 'configure'` | `SetMetaFallbackOwnerDto` | `MetaIntegrationState` | 400 `ownerId` (same message as lead owner: not eligible / not in your scope); 403 when another person is chosen without `LEADS.assign`; 409 "Not connected" |
| 6 | `PATCH /integrations/meta/pages/:id` | `INTEGRATIONS, 'configure'` | `UpdateMetaPageDto` | `MetaPageItem` | 400 `:id` not a UUID; 404 "Page not found"; 409 "Reconnect Facebook first" (status not CONNECTED); 409 "This Page is not available to the connected Facebook account. Reconnect with an account that manages it." (`available` false); 409 "This Page is already receiving leads in another company" (partial unique); 502 (subscribe failed; nothing saved) |
| 7 | `POST /integrations/meta/pages/:id/forms/refresh` | `INTEGRATIONS, 'configure'` | none | `MetaPageItem` | 404; 409 "Switch the Page on first" / "Reconnect Facebook first"; 502 |
| 8 | `PUT /integrations/meta/forms/:id` | `INTEGRATIONS, 'configure'` | `UpdateMetaFormDto` | `MetaFormItem` | 400 field errors (5.8); 403 choosing a holding person other than yourself without `LEADS.assign`; 404 "Form not found"; 409 "Reconnect Facebook first" (only when switching on) |
| 9 | `POST /integrations/meta/forms/:id/fetch-missed` (Part B) | `INTEGRATIONS, 'configure'` | `FetchMissedMetaLeadsDto` | `MetaFormItem` | 400 `since` (future, or more than 90 days back); 404; 409 "Switch the form on first"; 409 "Already fetching leads for this form"; 409 "Reconnect Facebook first" |
| 10 | `POST /integrations/meta/forms/:id/fetch-missed/cancel` (Part B) | `INTEGRATIONS, 'configure'` | none | `MetaFormItem` | 404; 409 "Nothing is being fetched" |
| 11 | `GET /integrations/meta/events` | `INTEGRATIONS, 'view'` | `ListMetaEventsDto` | `{ items: MetaEventItem[]; total; page; limit }` | 400 |
| 12 | `POST /integrations/meta/events/:id/retry` | `INTEGRATIONS, 'configure'` | none | `MetaEventItem` | 404 "Not found"; 409 "Only failed or skipped-because-off leads can be retried" (allowed: `FAILED`, or `IGNORED` with `FORM_OFF` / `PAGE_OFF` once the form and Page are on) |

### 4.2a Lead routes changed (in `LeadsModule`)

| Method, path | Guard | Body / query | `data` | Errors |
|---|---|---|---|---|
| `GET /leads` (existing) | `LEADS, 'view'` | `ListLeadsDto` gains `@IsOptional() @IsIn(['true']) needsAssigning?: 'true'` (ANDed with scope and every other filter) | `LeadListItem` gains `needsAssigning: boolean` | as today |
| `GET /leads/:id` (existing) | `LEADS, 'view'` | none | `LeadDetail` gains `needsAssigning: boolean`, `assignPendingSince: string \| null`, `actions.keepOwner: boolean` (true when `needsAssigning`, the reader has `LEADS.assign` and the lead is in scope) | as today |
| `POST /leads/:id/keep-owner` (new, body-less) | `LEADS, 'assign'` | none | `LeadDetail` | 404 lead not visible; 409 "This lead does not need assigning" |
| Leads export (existing) | `LEADS, 'export'` | the same `needsAssigning` filter | existing columns plus "Needs assigning" (Yes / blank) | as today |

`:id` everywhere is our row id (`ParseUUIDPipe`), never a Meta id. Every lookup is `{ id, companyId: user.companyId }`; another company's id is 404.

### 4.3 DTOs (`server/src/meta-leads/dto/`)

```ts
// finish-meta-connect.dto.ts
class FinishMetaConnectDto {
  @IsString() @Length(1, 2048) code: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{43}$/) state: string; // 32 random bytes, base64url
}

// set-meta-fallback-owner.dto.ts
class SetMetaFallbackOwnerDto {
  @IsUUID() ownerId: string;
}

// update-meta-page.dto.ts
class UpdateMetaPageDto {
  @IsBoolean() selected: boolean;
}

// update-meta-form.dto.ts  (PUT: the whole setting each time)
class MetaFieldMapItemDto {
  @IsString() @Length(1, 200) key: string;
  @IsEnum(MetaFieldTarget) target: MetaFieldTarget;
}
class UpdateMetaFormDto {
  @IsBoolean() enabled: boolean;
  @IsOptional() @IsUUID() sourceId: string | null;          // null = the Meta source by systemKey (5.6)
  @IsOptional() @IsUUID() holdingOwnerId: string | null;    // required (400) when enabled is true
  @IsArray() @ArrayMaxSize(INTAKE_ANSWERS_MAX) @ValidateNested({ each: true }) @Type(() => MetaFieldMapItemDto)
  fieldMap: MetaFieldMapItemDto[];
}

// fetch-missed-meta-leads.dto.ts (Part B)
class FetchMissedMetaLeadsDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsISO8601({ strict: true }) since: string; // company-time date
}

// list-meta-events.dto.ts
class ListMetaEventsDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
  @IsOptional() @Transform(splitCsv) @IsArray() @ArrayMaxSize(4) @IsEnum(MetaEventStatus, { each: true }) statuses?: MetaEventStatus[];
  @IsOptional() @Transform(splitCsv) @IsArray() @ArrayMaxSize(50) @IsUUID(undefined, { each: true }) formIds?: string[];
  @IsOptional() @IsIn(['true']) failedOnly?: 'true';
}

// meta-signed-request.dto.ts (deauthorize and data deletion; form-urlencoded)
class MetaSignedRequestDto {
  @IsString() @Length(10, 8192) signed_request: string;
}
```

Use the existing comma-list transform helper from `common/transforms.ts` for `splitCsv`. Sort of the events list: `receivedAt desc, id desc` only (no `sort` param; documented exception to "accept sort", like the audit log).

### 4.4 Public routes (`server/src/meta-leads/meta-webhook.controller.ts`, `@Public()`, not throttled)

| Method, path | Input | Answer | Errors |
|---|---|---|---|
| `GET /webhooks/meta` | query `hub.mode`, `hub.verify_token`, `hub.challenge` (read raw from `@Query()` as strings; no DTO because the names contain dots; checked in the service) | 200 `text/plain` body = the challenge (as `StreamableFile`, so no envelope), only when mode = `subscribe` and the token matches `META_WEBHOOK_VERIFY_TOKEN` (`timingSafeEqual` on equal-length buffers) and the challenge is 1 to 200 characters `[A-Za-z0-9_-]` | 403 otherwise; 503 when not configured |
| `POST /webhooks/meta` | raw JSON; header `X-Hub-Signature-256: sha256=<hex>` | 200 `{ success: true, data: { received: true } }` after the events are stored | 403 missing or wrong signature (nothing stored, nothing parsed); 400 body is not JSON or not `object: "page"` after a valid signature (logged as a count); 500 only when storing failed, so Meta redelivers; 503 when not configured |
| `POST /webhooks/meta/deauthorize` | `MetaSignedRequestDto` (form-urlencoded) | 200 `{ received: true }` | 400 bad signature or shape |
| `POST /webhooks/meta/data-deletion` | `MetaSignedRequestDto` | 200 **raw JSON (not the envelope)** `{ url: "<CLIENT_URL>/data-deletion?code=<code>", confirmation_code: "<code>" }`, as Meta requires; returned as `StreamableFile` with `application/json` | 400 bad signature or shape |
| `GET /public/meta/data-deletion/:code` | `:code` `^[A-Za-z0-9]{16}$` | `{ receivedAt: string; completedAt: string \| null }` | 404 unknown code |

The POST webhook has no DTO on purpose (same exception as `StripeWebhookController`): the signature over the raw bytes is the validation, and the payload is parsed by a hand-written narrowing parser (`meta-webhook.parse.ts`) that keeps only `entry[].changes[]` with `field === "leadgen"` and string `leadgen_id`, `page_id`, `form_id` (each `^\d{1,32}$`), optional `ad_id`, `adgroup_id`, numeric `created_time`. At most 1,000 changes per delivery; more → 400.

### 4.4a Public legal route (`server/src/settings/public-legal.controller.ts`, `@Public()`)

| Method, path | Input | `data` | Errors |
|---|---|---|---|
| `GET /public/legal-entity` | none | `{ legalName: string; addressLines: string[]; email: string \| null; privacyEmail: string \| null; phone: string \| null; website: string \| null }` | 500 generic |

Reads only those six fields from `COMPANY_PROFILE` of the deployment's company (v1 has one company per deployment: the oldest `Company` row; with no profile row, `legalName` is `Company.name` and the rest null). `privacyEmail` falls back to `email`. Never TRN, bank details or anything else. Cached by the browser for 5 minutes (`Cache-Control: public, max-age=300`). Throttled like other public routes once 30 adds limits; today it is a cheap read with no input.

### 4.5 Graph API calls (`server/src/meta-leads/meta-graph.client.ts`)

Constant `META_GRAPH_VERSION` (newest version in Meta's changelog on the build day, Q17), base `https://graph.facebook.com/${META_GRAPH_VERSION}`. Dialog: `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`.

| Purpose | Call |
|---|---|
| Login dialog | `GET /dialog/oauth?client_id={META_APP_ID}&redirect_uri={CLIENT_URL}/settings/integrations/meta/callback&state={state}&config_id={META_LOGIN_CONFIG_ID}&response_type=code&override_default_response_type=true` (built by the server, opened by the browser) |
| Code → short-lived user token | `GET /oauth/access_token?client_id&client_secret&redirect_uri&code` (same `redirect_uri` byte for byte) |
| Short → long-lived user token (about 60 days) | `GET /oauth/access_token?grant_type=fb_exchange_token&client_id&client_secret&fb_exchange_token={short}` |
| Who connected | `GET /me?fields=id,name` |
| Granted permissions | `GET /me/permissions` (required: `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `pages_manage_ads`, `leads_retrieval`; `business_management` optional, only for Business-owned Pages) |
| Personal Pages + Page tokens | `GET /me/accounts?fields=id,name,access_token,tasks&limit=100`, following `paging.next` up to `META_PAGES_MAX` |
| Business portfolios | `GET /me/businesses?fields=id,name&limit=100` |
| Business-owned Pages | `GET /{business-id}/owned_pages?fields=id,name,access_token&limit=100` (paged). A Page found both ways is stored once; the token from `me/accounts` wins |
| Token facts | `GET /debug_token?input_token={token}` with app token `{app-id}|{app-secret}` → `is_valid`, `expires_at`, `data_access_expires_at`, `scopes` |
| Subscribe Page | `POST /{page-id}/subscribed_apps?subscribed_fields=leadgen` with the Page token |
| Check subscription (Part B) | `GET /{page-id}/subscribed_apps` with the Page token; our app id present with `leadgen` |
| Unsubscribe Page | `DELETE /{page-id}/subscribed_apps` with the Page token (best effort) |
| Forms of a Page | `GET /{page-id}/leadgen_forms?fields=id,name,status,locale,questions{key,label,type},created_time&limit=100` (paged, up to `META_FORMS_PER_PAGE_MAX`) |
| One lead | `GET /{leadgen-id}?fields=id,created_time,form_id,ad_id,adset_id,campaign_id,is_organic,platform,field_data` with the Page token |
| Leads of a form (Part B) | `GET /{form-id}/leads?fields=id,created_time&filtering=[{"field":"time_created","operator":"GREATER_THAN","value":<unix>}]&limit=100&after={cursor}` with the Page token |

Every call:
- Uses global `fetch` (Node 24) with `AbortSignal.timeout(META_HTTP_TIMEOUT_MS)`; no axios.
- Sends the token in the `Authorization: Bearer` header, never in the URL, plus `appsecret_proof = HMAC-SHA256(token, META_APP_SECRET)` hex as a query parameter (the dashboard's "Require app secret" is on).
- Exception: the two `oauth/access_token` calls carry `client_secret` in the query because Meta requires it; their URLs are never logged.
- Maps failures to `MetaGraphError { httpStatus, code, subcode, kind }`, `kind` ∈ `TOKEN_INVALID` (190, or 102), `APP_REMOVED` (190/458), `PERMISSION` (10, 200–299), `LEADS_ACCESS` (code 200 with the leads-access subcode, verified at build time and noted in `library-docs.md`), `RATE_LIMIT` (4, 17, 32, 613, 80001), `NOT_FOUND` (100 with subcode 33), `TEMPORARY` (1, 2, 5xx, timeout, network), `OTHER`. Only `code`, `subcode` and `kind` are logged, never the message (it can quote data) or `fbtrace_id` with a token.
- Retries nothing itself; the caller decides (timer back-off, or 502 to staff).

---

## 5. Service rules

### 5.1 Module layout and boundaries

New module `server/src/meta-leads/` (`MetaLeadsModule`), imported by `AppModule`:

- `meta-leads.controller.ts` (staff routes), `meta-webhook.controller.ts` (public), `meta-deletion.controller.ts` (public status).
- `meta-leads.service.ts`: state, connect, disconnect, pages, forms, events list, retry.
- `meta-graph.client.ts` implementing `MetaGraph` (interface in `meta-graph.ts`, token `META_GRAPH`), so tests and a future SDK swap use the interface (extensibility rule 4).
- `meta-webhook.service.ts`: signature check, parse, enqueue, deauthorize, data deletion.
- `meta-intake.service.ts`: the timer (5.5) and the backfill pager (Part B).
- `meta-health.service.ts` (Part B): the 6-hour check.
- `meta-field-map.ts` (pure): default mapping from question types, applying a mapping to `field_data` (including the What they need text), test-lead detection.
- `meta-config.ts`: reads the env once (`readMetaConfig` in `common/config/env.ts`).

It writes leads only through `LeadsService.intakeWithin` (exported service), checks owners through `UsersService`, resolves sources through `LeadSourcesService`, notifications through `NotificationsService`, audit through `AuditService`. It never touches `Lead`, `User`, `LeadSource` or `Notification` tables itself. `LeadsModule` does not import `MetaLeadsModule`. The lead page's Meta line (Part B) is served by `GET /leads/:id/meta-origin` in `MetaLeadsModule`, which first calls `LeadsService.assertCanView(user, id)`; see 6.4.

### 5.2 Secrets (`common/crypto/secret-box.ts`)

- `sealSecret(plain: string, aad: string): string` and `openSecret(sealed: string, aad: string): string`. AES-256-GCM, random 12-byte IV, 16-byte tag, output `v1.<iv>.<tag>.<data>` (base64url). `aad` = `${companyId}:${table}:${rowId}` so a ciphertext copied to another row does not open.
- Key: `INTEGRATIONS_ENCRYPTION_KEY`, base64 of exactly 32 bytes, read once at start; a wrong length fails `validateEnv` with "INTEGRATIONS_ENCRYPTION_KEY must be 32 bytes, base64" (never the value).
- Tokens are decrypted only inside `MetaGraphClient` calls' callers, kept in local variables, never returned by any route, never logged, never in audit payloads, never in error messages. `select` never includes `*Cipher` columns except in the two places that call Graph (`meta-intake`, `meta-leads` connect/pages/forms, `meta-health`).
- A decrypt failure (wrong key) sets the connection `NEEDS_RECONNECT` with `TOKEN_INVALID` and logs `[meta:openSecret] failed connection=<id>`.

### 5.3 Connect, reconnect, disconnect

- **Start** (`POST connect/start`): 32 random bytes → base64url state; insert `MetaOAuthState { companyId, userId, stateHash: sha256(state), expiresAt: now + META_OAUTH_STATE_TTL_MS }`; delete this person's expired rows; return the dialog URL. The client navigates the same tab to it (Q10).
- **Finish** (`POST connect/finish`):
  1. In one short transaction: find the state by hash, `FOR UPDATE`; require same `companyId` and `userId`, `usedAt` null, not expired; set `usedAt`. Otherwise 400 on `state`.
  2. Outside any transaction: exchange code → short token → long-lived token; `GET /me`; `GET /me/permissions` (missing required ones → 400 listing them in plain words, nothing saved); list Pages (personal, then Business-owned if `business_management` was granted); `debug_token` for the user token (`expires_at`, `data_access_expires_at`).
  3. If a connection is CONNECTED or NEEDS_RECONNECT with a different `facebookUserId` → 409 (Q6). Same person or DISCONNECTED → continue (reconnect keeps every Page and form setting).
  4. One transaction under `pg_advisory_xact_lock(hashtext(companyId || ':meta'))`: upsert `MetaConnection` (status CONNECTED, problem null, sealed token, ids, names, `connectedById`, `connectedAt`, `fallbackOwnerId` = existing value or the person connecting); upsert each Page by `(companyId, metaPageId)` (name, business, sealed Page token, `available` true); Pages not listed any more → `available` false, token null, `isSelected` false (audit `metapage.unselected` with `reason: "not_available"`); events `PENDING` stay `PENDING` (they are picked up now that the status is CONNECTED). Audit `metaconnection.connected` (or `metaconnection.reconnected`).
  5. After commit, re-subscribe every selected Page (best effort; failures stored in `subscribeError`, shown on the Page row).
- **Disconnect**: best-effort `DELETE /{page}/subscribed_apps` for each selected Page (outside the transaction, errors logged as codes); then one transaction: status DISCONNECTED, problem null, user token and every Page token null, `disconnectedAt`; every Page `isSelected` false (this also frees the partial unique index); forms keep their settings for a later reconnect; PENDING events → IGNORED `DISCONNECTED`; a running backfill → CANCELLED. Audit `metaconnection.disconnected` with `before: { pageIds }` (the Pages that were on) and `after: { reason: "staff" }`. The app's permission on the person's Facebook account is not revoked. On reconnect, Pages are not switched back on automatically; the person switches them on again and their forms' settings are still there (Q11).
- **Deauthorize callback**: verify `signed_request` (5.4); for the connection with that `facebookUserId`, the same effect as Disconnect (status DISCONNECTED, tokens wiped, Pages off, PENDING events IGNORED `DISCONNECTED`), actor null, audit `metaconnection.disconnected` with `reason: "removed_at_facebook"`, and one `INTEGRATION_ATTENTION` notice "Facebook access was removed. Connect again to keep receiving leads." It is DISCONNECTED, not NEEDS_RECONNECT, because no token may be kept (CHECK `MetaConnection_tokens_by_status`).
- **Data deletion callback**: verify `signed_request`; insert `MetaDataDeletion { confirmationCode: 16 random alphanumerics, facebookUserId, companyId }`; run the deauthorize effect (wipes `facebookUserId`, `facebookUserName` and tokens); set `completedAt`. Leads already created are the firm's own business records of people who filled the firm's ad form, not data about the Facebook user who logged in; they are not deleted (this is what the status page states). Q13.

### 5.4 Webhook

- **Signature**: `X-Hub-Signature-256` must be `sha256=` + 64 hex. Compute `HMAC-SHA256(rawBody, META_APP_SECRET)`; compare with `timingSafeEqual` on equal-length buffers. Missing `rawBody` (should not happen) → 403. Nothing is parsed before the check.
- **Signed request** (deauthorize, deletion): `signed_request = <sig>.<payload>` base64url; `sig` must equal `HMAC-SHA256(payload, META_APP_SECRET)`; payload JSON `algorithm === "HMAC-SHA256"` and string `user_id`.
- **Enqueue**: for each `leadgen` change, look up the switched-on Page by `metaPageId` (`isSelected = true`, connection not DISCONNECTED). Unknown Page → skipped, counted in the log line. Known Page: `INSERT … ON CONFLICT ("leadgenId") DO NOTHING` a `MetaLeadEvent { companyId, leadgenId, metaPageId, metaFormId, formId (if a row exists), adId, adsetId: adgroup_id, metaCreatedAt, via: WEBHOOK }` with `status` PENDING; one `createMany({ skipDuplicates: true })` per delivery. Update `MetaConnection.lastWebhookAt`. No Graph call in the request. Answer 200.
- Log line: `[meta:webhook] changes=<n> stored=<n> duplicate=<n> unknown_page=<n>`; never ids of people, never names.
- The route is excluded from the auth throttler (it is not under `AuthThrottlerGuard` anyway).

### 5.5 Intake timer (`MetaIntakeService`)

Same shape as `OnlinePaymentReconcileService` / `ImportRunnerService` (library-docs "Scheduled jobs without a queue"): not started under tests or when not configured; first run `META_INTAKE_FIRST_RUN_MS` after start, then every `META_INTAKE_POLL_MS`; `unref`'d; one run at a time; stopped on shutdown.

Each tick:

1. **Claim** in one short transaction: `SELECT … FROM "MetaLeadEvent" e JOIN "MetaPage" p … JOIN "MetaConnection" c … WHERE e.status = 'PENDING' AND e."nextAttemptAt" <= now() AND c.status = 'CONNECTED' ORDER BY e."nextAttemptAt" LIMIT META_INTAKE_BATCH FOR UPDATE OF e SKIP LOCKED`; set `nextAttemptAt = now() + META_INTAKE_LEASE_MS`, `attempts = attempts + 1`. Events whose connection is NEEDS_RECONNECT are not claimed, so they wait without using attempts.
2. For each claimed event, outside any transaction:
   - Form gate: the form row exists (`metaFormId` match; if the row is missing, refresh nothing and mark IGNORED `FORM_OFF`), `isEnabled`; the Page `isSelected`. Otherwise IGNORED `FORM_OFF` / `PAGE_OFF` (retryable later from the list).
   - Read the lead: `GET /{leadgen-id}` with the Page token. `NOT_FOUND` → IGNORED `DELETED_AT_META`. `TOKEN_INVALID` / `APP_REMOVED` / `PERMISSION` / `LEADS_ACCESS` → connection `NEEDS_RECONNECT` with that problem (one transaction, audit `metaconnection.needs_reconnect`, one admin notice per problem per day), the event goes back to PENDING with `attempts - 1`. `RATE_LIMIT` / `TEMPORARY` → back-off.
   - Map (5.6, 5.9) and pick the owner (5.7).
3. **Create** in one transaction (`DEFAULT_TX_OPTIONS`, retried once on deadlock):
   - Re-read the event `FOR UPDATE`; if it is no longer PENDING with the attempt number taken, stop (another server finished it).
   - Pick the owner (the form's holding person, else the fallback chain) with `UsersService.lockIntakeOwner` (5.7).
   - `LeadsService.intakeWithin(tx, …)` (5.6). A unique violation on `(companyId, intakeKey)` (P2002, the same lead arrived by another path) → find that lead's id by `intakeKey` through `LeadsService.idByIntakeKey(tx, companyId, key)` and mark DONE with it (no second lead, no second audit row).
   - Event → DONE, `leadId`, `processedAt`, `platform`, `isOrganic`, `isTest`, `adId`/`adsetId`/`campaignId`, `metaCreatedAt`, `lastErrorCode` null.
   - New-lead notice to the owner (the holding person, or the fallback) (Q8) via `NotificationsService.create` in the same transaction: kind `NEW_LEAD`, title "New Facebook lead to assign" / "New Instagram lead to assign", body "<lead name> · <form name>", link `/leads/<id>`, `dedupeKey` `meta-lead:<leadId>`. Only after `recipientFor` confirms the owner may view the lead (they own it, so Own scope is enough).
4. **Failure** of steps 2–3: `attempts < META_INTAKE_MAX_ATTEMPTS` → PENDING, `nextAttemptAt = now + min(60 s × 2^(attempts−1), META_INTAKE_BACKOFF_MAX_MS)`, `lastErrorCode`; else FAILED and one `INTEGRATION_ATTENTION` notice per form per day ("Leads from <form> could not be added").
5. **House-keeping** once an hour inside the tick: delete `MetaOAuthState` rows expired more than a day; delete `IGNORED` events older than `META_IGNORED_RETENTION_DAYS` (30). DONE and FAILED rows are kept (they are the lead's origin record).

At least once, never twice: a crash after commit but before nothing else is harmless (DONE is in the same transaction as the lead); a crash between the Graph read and the commit leaves the event PENDING after the lease, and the retry hits P2002 at worst.

Log lines: `[meta:intake] claimed=<n> done=<n> ignored=<n> retry=<n> failed=<n>`; per failure `[meta:intake] event=<id> code=<code>`.

### 5.6 The lead create path (`LeadsService.intakeWithin`)

New exported method next to `importWithin`:

```ts
type AutomaticLeadInput = {
  companyId: string;
  ownerId: string;              // already locked and checked by the caller (5.7)
  sourceId: string | null;
  intakeKey: string;            // "meta:<leadgenId>"
  name: string;
  email: string | null;
  phone: string | null;
  companyName: string | null;
  jobTitle: string | null;
  requirement: string | null;     // the What they need text built in 5.9
  answers: IntakeAnswerInput[];   // [] unless the requirement text was cut (5.9)
  assignPending: true;            // Meta leads always arrive Needs assigning
  audit: { via: 'META'; metaFormId: string; metaEventId: string }; // our row ids
};
intakeWithin(tx: Prisma.TransactionClient, input: AutomaticLeadInput): Promise<string>; // lead id
idByIntakeKey(tx, companyId, intakeKey): Promise<string | null>;
```

Rules (the same lead the create form would make, relaxed only where plan 10 already allows it for automatic leads):

- `status` NEW, `createdById` null, `intakeKey` set (satisfies `Lead_creator_or_intake`).
- Source: `input.sourceId` if that source is still active (`LeadSourcesService.lockForUse`); otherwise the source with `systemKey = META_LEAD_ADS` if active; otherwise null (allowed for automatic leads). The form row stores the admin's choice; a deactivated choice shows as a form problem `SOURCE_INACTIVE`.
- Name: trimmed, spaces collapsed, cut to `LEAD_NAME_MAX_LENGTH`; empty → "Facebook lead" / "Instagram lead" (5.9 decides the order of fallbacks).
- Email: trimmed, cut to the email column limit; `normalizedEmail` and `normalizedDomain` only when it passes the same `isEmail` check the form uses; otherwise stored as received with null normalized values (plan 10: "may be unusable on an automatic lead").
- Phone: `normalizePhone(raw)` from `common/normalize/phone.ts` (google-libphonenumber, default region AE as today). Valid → `phone` as received and `normalizedPhone` E.164. Invalid → raw kept, `normalizedPhone` null. Meta sends numbers with a `+` and country code in most cases; a number without one is read with the default region.
- `companyName` / `normalizedCompanyName`, `jobTitle`, `requirement` with the same max lengths as the DTO (cut, not rejected).
- `intakeAnswers`: `toIntakeAnswers(input.answers)` (the only writer; empty → SQL NULL, `Prisma.DbNull`). For Meta leads it is empty unless the What they need text had to be cut (5.9).
- `assignPendingSince = now()` when `assignPending` is true.
- No tags, no follow-up plan (status NEW starts none), `nextFollowUpAt` null.
- Duplicates are **not** blocked (Q4): a Meta lead is a new enquiry even when the person is already on file.
- Audit: `AuditService.record(tx, { companyId, id: null }, [{ action: 'lead.created', entityId, after: { ownerId, via: 'META', metaFormId, metaEventId, assignPending: true } }])`. Add `via`, `metaFormId`, `metaEventId`, `assignPending` to the `lead.created` allow-list. The History of the lead therefore says "Added automatically".
- Logs: `[leads:intake] lead=<id> owner=<id>` only.

### 5.7 Who receives the lead

`UsersService.lockIntakeOwner(tx, companyId, userId): Promise<boolean>`: share-locks the user row (`FOR SHARE`, conflicts with `deactivate`), requires active and same company, and `RolesService.lockRoleAllowing(tx, companyId, roleId, [LEADS], ['view', 'edit'])` (the role checks `lockAssignee` makes, without the caller-scope part, because there is no caller). Returns false instead of throwing.

There is no automatic assignment (Q3). Each enabled form names one **holding person**. The intake gives the lead to the first of these that `lockIntakeOwner` accepts: the form's holding person → the connection's `fallbackOwnerId` → the oldest active Super Admin of the company (by `createdAt`, `id`) → else the event is FAILED `NO_OWNER`. Any step past the holding person sends one `INTEGRATION_ATTENTION` notice per form per day to the admins of 5.12: "<holding person> can no longer hold leads from <form>, so they went to <name>. Choose another holding person." The form row then shows the problem `HOLDING_PERSON_CANNOT_OWN`.

Every Meta lead arrives with `assignPendingSince` set. Managers and admins assign it by hand with the existing reassign flow (single or bulk on the Leads list and lead page, or handover). The marker is cleared, in the same transaction:

- by `LeadsService.reassign` for every lead it moves (single, bulk and handover all use it): `data: { ownerId, assignPendingSince: null, updatedAt }`;
- by `POST /leads/:id/keep-owner` ("Keep with <name>", when the holding person should keep it): lead locked with `lockRow`, in the caller's LEADS scope, `LEADS.assign`; sets it null; audit `lead.assignment_kept` `{ ownerId }`;
- by the conversion (`completeConversion` sets it null; undoing a conversion does not set it again).

Archiving keeps it (an archived lead is out of the default list anyway). Who sees a waiting lead is the normal Leads scope of its owner: an Admin (Company scope) sees all of them; a Manager (Team scope) sees them only when the holding person is in their team or reports to them. So the holding person is usually the Admin or Manager who hands the leads out; the dialog says so.

Saving a form (5.8) or the fallback person checks the **person saving**: choosing anyone other than yourself needs `LEADS.assign` (403 otherwise, like creating a lead for someone else), and the chosen person must pass `UsersService.lockAssignee(tx, user, id, [LEADS], 'holdingOwnerId')` (in the saver's LEADS scope, active, role with LEADS view and edit). The scope rule is never loosened: an Admin with Company scope can pick anyone eligible; a custom role with Team LEADS scope can pick only their team.

### 5.8 Form settings (`PUT /integrations/meta/forms/:id`)

One transaction, form row `FOR UPDATE`:

- `enabled: true` needs: connection CONNECTED, Page selected, and a holding person (400 `holdingOwnerId` "Choose who holds new leads until they are assigned"). `enabled: false` allows saving without one, so a draft can be kept.
- `sourceId`: null or an active source of the company (400 `sourceId` "Choose an active lead source").
- `fieldMap`: every key must exist in the stored `questions` (400 `fieldMap` "This form changed on Facebook. Refresh the forms and try again."); every question key appears exactly once (missing keys are filled with the default from 5.9 before validation, so the client may send only changes); `NAME`, `FIRST_NAME`, `LAST_NAME`, `EMAIL`, `PHONE`, `COMPANY_NAME`, `JOB_TITLE` at most once each (400 "Only one question can go to <target>"); `NAME` together with `FIRST_NAME`/`LAST_NAME` → 400 "Use full name or first and last name, not both"; at least one of `NAME`, `FIRST_NAME`, `EMAIL`, `PHONE` when enabling (400 "Map at least a name, email or phone").
- Audit `metaform.updated` with `before` / `after` of `enabled`, `sourceId`, `holdingOwnerId`, `fieldMap` (changed fields only).
- Switching a form off leaves PENDING events of that form; the timer marks them IGNORED `FORM_OFF`.

### 5.9 Field mapping defaults and test leads (`meta-field-map.ts`, pure)

- Default target by Meta question `type`: `FULL_NAME` → NAME; `FIRST_NAME` → FIRST_NAME; `LAST_NAME` → LAST_NAME; `EMAIL`, `WORK_EMAIL` → EMAIL (the first one; later ones → REQUIREMENT); `PHONE`, `WORK_PHONE_NUMBER` → PHONE (first; later → REQUIREMENT); `COMPANY_NAME` → COMPANY_NAME; `JOB_TITLE` → JOB_TITLE; everything else (`CUSTOM`, `CITY`, `DATE_TIME`, …) → REQUIREMENT (Q2).
- Applying: `field_data[] = { name, values[] }`; `name` is the question key. Values joined with ", ". A key in `field_data` that is not in the stored `questions` (form edited at Meta after the last refresh) → REQUIREMENT, its label being the key turned into words (`what_service_do_you_need` → "What service do you need").
- **What they need** (Q2): every answer whose target is REQUIREMENT (the default for every answer not mapped to a lead field, plus any question the admin sends there) becomes one line `"<label>: <answer>"`, in form order (the order of the stored `questions`, then unknown keys in `field_data` order). Several values of a multi-choice answer are joined with ", ". The label is the stored question `label` (fallback: the key in words). Lines are joined with a newline; the card already keeps line breaks (`whitespace-pre-wrap`). Empty answers make no line.
- **Length**: `Lead.requirement` holds at most `LEAD_REQUIREMENT_MAX_LENGTH` (2,000) characters. When the text is longer it is cut at the last line end that fits, else mid-line, to at most 1,999 characters plus "…". Only in that case the same REQUIREMENT-bound answers are also stored in full in `intakeAnswers` (`toIntakeAnswers`; at most 50 pairs, 2,000 characters each), so nothing is lost; they show under "From the form" in the same What they need card. Otherwise `intakeAnswers` stays empty, so no answer shows twice. IGNORE answers are dropped.
- Name order: NAME → FIRST_NAME + LAST_NAME → the email → the phone → "Facebook lead" / "Instagram lead".
- `custom_disclaimer_responses` are ignored.
- **Test leads** (Q5): a lead is a test when every non-empty `field_data` value starts with `<test lead:` (Meta's Lead Ads Testing Tool fills dummy values that way; the builder confirms the exact text with one real test lead and records it in `library-docs.md`). Test leads are added like any other lead (so the manual test shows the full path), with `MetaLeadEvent.isTest = true`; the activity list shows a **Test** badge. Their dummy phone fails normalisation and stays raw.

### 5.10 Fetch missed leads (Part B)

- Start: form enabled, connection CONNECTED, no RUNNING backfill on this form; `since` is a company-time date not in the future and not before today − `META_BACKFILL_MAX_DAYS` (90; Graph keeps leads 90 days). Sets `backfillStatus` RUNNING, `backfillSince`, cursor null, `backfillFound` 0, `backfillStartedById`, `backfillStartedAt`. Audit `metaform.backfill_started` `{ since }`.
- The intake tick, after step 4, takes at most one RUNNING backfill (`FOR UPDATE SKIP LOCKED` on the form row), reads one page (`/{form-id}/leads`, `limit=100`, `after=cursor`), inserts the ids as `MetaLeadEvent { via: BACKFILL }` with `skipDuplicates` (leadgen ids already known are not touched), adds to `backfillFound` only the new ones, stores the next cursor. No next page, or `backfillFound` reached `META_BACKFILL_MAX_LEADS` → DONE with `backfillFinishedAt`. Token errors → connection NEEDS_RECONNECT, backfill stays RUNNING and resumes after reconnect. Other errors three times in a row → FAILED.
- Leads found this way are created by the same intake path, with the same holding person and Needs assigning marker.
- Cancel: RUNNING → CANCELLED; events already queued are still processed.

### 5.11 Health check (Part B, `MetaHealthService`)

Every `META_HEALTH_INTERVAL_MS` (6 h; first run 2 min after start) per CONNECTED or NEEDS_RECONNECT connection:

- `debug_token` on the user token and each selected Page token: `is_valid` false → NEEDS_RECONNECT `TOKEN_INVALID`; store `userTokenExpiresAt`, `dataAccessExpiresAt`; past → `DATA_ACCESS_EXPIRED`; within `META_DATA_ACCESS_WARN_DAYS` (14) → one notice per week "Facebook access ends on <date>. Reconnect to keep receiving leads."
- Required scopes missing from the token → `PERMISSIONS_MISSING` with the names.
- For each selected Page, `GET /{page}/subscribed_apps`; our app missing or without `leadgen` → subscribe again; failure stored in `subscribeError` and one notice.
- A NEEDS_RECONNECT connection whose tokens are valid again (rare: permission re-granted on Facebook) goes back to CONNECTED.
- Sets `lastCheckedAt`. Logs codes and counts only.

### 5.12 Admin notices

`INTEGRATION_ATTENTION` goes to active users whose role has `INTEGRATIONS` configure (Super Admin included), at most 20, ordered by id (same query shape as `UsersService.moduleAdminIds`, with `canConfigure`; add `UsersService.moduleConfigurerIds(companyId, module, limit)`), each checked with `recipientFor` before writing. Link `/settings/integrations/meta`. `dedupeKey` `meta:<connectionId>:<problem>:<yyyy-mm-dd>` (or per form). In-app only; no email in this feature.

`NotificationKind` gains `NEW_LEAD` and `INTEGRATION_ATTENTION`; every `switch` over it (server and client `NotificationRow` icons) must stay exhaustive.

### 5.13 Audit rows

New `AuditEntity` values and actions (all in `AUDIT_FIELD_ALLOW_LIST`, matching `^[a-z]+\.[a-z_]+$`; payload keys never contain pass/hash/token/secret/link/url):

| Action | Entity | Payload |
|---|---|---|
| `metaconnection.connected`, `metaconnection.reconnected` | `META_CONNECTION` | after `{ facebookUserName, pageCount, grantedPermissions }` |
| `metaconnection.disconnected` | `META_CONNECTION` | before `{ pageIds }`, after `{ reason: "staff" \| "removed_at_facebook" \| "data_deletion" }` |
| `metaconnection.needs_reconnect` | `META_CONNECTION` | after `{ problem }` (actor null) |
| `metaconnection.fallback_changed` | `META_CONNECTION` | before/after `{ fallbackOwnerId }` |
| `metapage.selected`, `metapage.unselected` | `META_PAGE` | after `{ metaPageId, name, reason? }` |
| `metaform.updated` | `META_FORM` | changed fields of 5.8 |
| `metaform.backfill_started`, `metaform.backfill_cancelled` | `META_FORM` | `{ since }` / `{}` |
| `metaleadevent.retried` | `META_LEAD_EVENT` | `{ fromStatus }` |
| `lead.assignment_kept` | `LEAD` | `{ ownerId }` (the lead's History shows "Kept with <name>") |
| `lead.created` (existing) | `LEAD` | adds `via`, `metaFormId`, `metaEventId` |

The audit log viewer (feature 27 D) needs the three entities in `audit/audit-kinds.ts` and its client labels ("Meta connection", "Meta Page", "Meta form", "Meta lead"). Actor null renders as "System".

### 5.14 Invariants from `architecture.md` that apply

- "Controllers contain no Prisma calls and no business logic." The webhook controllers pass raw bytes and headers to the service, as the Stripe controller does.
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter." The events list returns a lead's name only after checking it with `LeadsService` scope for the reader (batch `LeadsService.visibleIds(user, ids)`); otherwise `lead: null, leadHidden: true`. The intake job has no current user: it creates the lead for an owner checked by role (5.7), and the lead is then visible exactly as any lead owned by that person.
- "`PrismaService` is the only way modules touch the database."
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." Exceptions, as for Stripe: `POST /webhooks/meta` (signature is the validation; hand-written narrowing parser) and the body-less `connect/start`, `disconnect`, `forms/refresh`, `fetch-missed/cancel`, `events/:id/retry`.
- "A record has exactly one owner; ownership changes go through the reassign flow and write `AuditLog`." The owner is set at creation only; later changes use the existing reassign flow.
- "Duplicate detection normalizes email (lowercase/trim), phone (E.164-style digits) and domain (lowercase, no `www.`) before comparison; uniqueness on normalized values is enforced per company where the model declares it." Same normalisers; unusable values stay unnormalised.
- "Reminder and notification fan-out is idempotent through `(userId, dedupeKey)`."
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request." Graph calls are external calls: wrapped, mapped to 502 for staff routes, retried by the timer.
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." Through exported services and the `MetaGraph` provider.
- "Frontend components never call `fetch`/`axios` directly; Redux slices never hold server data." The callback page uses an RTK Query mutation; the dialog URL is a plain browser navigation (`window.location.assign`), not a fetch.
- "Every RTK Query mutation defines correct `invalidatesTags`."
- "Records are archived (`archivedAt`) rather than hard-deleted…": leads are never deleted by this feature; Meta rows are configuration and queue rows, not owned records.
- `code-standards.md`: "Every scheduled/BullMQ processor is idempotent and safe to run twice … row claims use `FOR UPDATE SKIP LOCKED`." and "Job logs carry counts, ids and reasons only."

No domain events are emitted or consumed (the change-feed/no-event decisions of features 17 and 21–25 apply: the lead is created inside the intake transaction).

### 5.15 Constants (`server/src/common/constants.ts`; the client mirrors only those marked UI)

```ts
export const META_GRAPH_VERSION = 'vNN.0';            // Q17, set on the build day
export const META_HTTP_TIMEOUT_MS = 10_000;
export const META_OAUTH_STATE_TTL_MS = 10 * 60_000;
export const META_INTAKE_FIRST_RUN_MS = 20_000;
export const META_INTAKE_POLL_MS = 15_000;
export const META_INTAKE_BATCH = 20;
export const META_INTAKE_LEASE_MS = 2 * 60_000;
export const META_INTAKE_MAX_ATTEMPTS = 8;
export const META_INTAKE_BACKOFF_MAX_MS = 60 * 60_000;
export const META_IGNORED_RETENTION_DAYS = 30;
export const META_HEALTH_INTERVAL_MS = 6 * 60 * 60_000;
export const META_DATA_ACCESS_WARN_DAYS = 14;
export const META_PAGES_MAX = 100;
export const META_FORMS_PER_PAGE_MAX = 200;
export const META_BACKFILL_MAX_DAYS = 90;              // UI
export const META_BACKFILL_PAGE_SIZE = 100;
export const META_BACKFILL_MAX_LEADS = 5_000;          // UI
export const META_WEBHOOK_MAX_CHANGES = 1_000;
```

### 5.16 Environment (`common/config/env.ts`, `readMetaConfig`)

`META_APP_ID` (digits), `META_APP_SECRET` (32 hex), `META_LOGIN_CONFIG_ID` (digits), `META_WEBHOOK_VERIFY_TOKEN` (16 to 200 characters), `INTEGRATIONS_ENCRYPTION_KEY` (base64, 32 bytes): all five or none ("META_APP_ID, META_APP_SECRET, META_LOGIN_CONFIG_ID, META_WEBHOOK_VERIFY_TOKEN and INTEGRATIONS_ENCRYPTION_KEY must be set together"). None → integration OFF (no timers, 503 on routes, card "Not set up on the server"). Problems name the variable, never the value. `CLIENT_URL` is reused for the OAuth redirect and the deletion status URL; no new URL variable. Add the rows to `code-standards.md` → Environment Variables and `server/.env.example`.

---

### 5.17 Legal pages

- No business data on the pages except the six public company fields. Nothing is written by them (Q23: the deletion request is an email the visitor sends).
- `GET /public/legal-entity` is served by `SettingsService.publicLegalEntity()`; the controller has no logic. It reads the one company by the oldest `createdAt`. If a second company is ever added, this route must take a company key first (noted for the docs).
- The text lives in the client (`client/src/lib/legal/privacy-policy.ts`, `terms-of-service.ts` as structured sections, not JSX strings scattered in components), with `LEGAL_TEXT_STATUS: 'DRAFT' | 'APPROVED'` and `LEGAL_EFFECTIVE_DATE` (`YYYY-MM-DD` or null) in `client/src/lib/legal/legal-status.ts`. While `DRAFT`, every page shows the draft banner (6.5) and no effective date. Approving is a code change by the developer after the firm signs off (Q19).
- **Privacy policy sections** (plain words; written for a finance, tax and accounting firm's CRM; nothing claimed that the app does not do):
  1. Who we are: the firm (from the public route), that this policy covers the firm's client platform, the firm's contact.
  2. What we collect: enquiry details from the firm's website forms, Facebook and Instagram lead forms and lists the firm imports (name, email, phone, company, job title, what you need); contacts at client companies; quotations, proformas, signed acceptances (typed name, drawn signature, time, IP address as the e-signature record of feature 19b; the builder confirms the stored fields), tax invoice records issued in Tally, payment records (Stripe processes card details; the firm stores amount, date, reference, never card numbers); emails the firm sends you; WhatsApp messages with the firm (from feature 29; the section is written now and marked "when WhatsApp is in use"); notes and files staff add while providing services; sign-in details of staff users.
  3. Why we use it: answering enquiries, preparing quotations and invoices, providing the services you bought (accounting, VAT, corporate tax and similar), reminders about payments, documents and deadlines, keeping records the law requires, security.
  4. Legal basis: written around UAE Federal Decree-Law No. 45 of 2021 on the Protection of Personal Data: providing the service you asked for or a contract with you, legal obligations (for example tax and accounting record keeping), and your consent where needed (for example the lead form you submit). Marked for the firm's adviser to confirm, including whether a free-zone regime (DIFC, ADGM) applies instead.
  5. Who we share it with: Meta (when you use a Facebook or Instagram lead form, and WhatsApp when in use), Stripe (online payments), the firm's email provider, the firm's hosting provider (location per Q25), the firm's professional advisers and authorities when the law requires. "We do not sell your personal data."
  6. Security: access by role and need, encrypted connections, sign-in with hashed passwords, stored access keys for Facebook and WhatsApp kept encrypted, an audit log of changes, backups. No absolute guarantees.
  7. How long we keep it: as long as needed for the purpose, and as long as UAE law requires for accounting and tax records (periods filled in by the firm; Q19).
  8. Your rights: to ask for access, correction, deletion, to object or withdraw consent, to complain to the UAE Data Office; how to ask (privacy email, the Delete my data page); the firm answers within the time the law sets.
  9. Cookies: only what is needed to keep staff signed in and remember screen preferences (theme, layout); clients opening a quotation or proforma link get no tracking cookies; Stripe's payment page sets its own cookies under Stripe's policy. No advertising or analytics cookies.
  10. International transfers: where the hosting and service providers are (Q25).
  11. Changes to this policy, with the effective date.
  12. Contact: legal name, address, privacy email, phone (from the public route).
- **Terms of service sections**: 1. Who we are and what this covers (the firm's client platform: quotation and proforma links, online acceptance and signature, online payment, emails and WhatsApp messages); 2. Using the links (keep them private; the firm may switch a link off); 3. Accepting a quotation online and electronic signature (what it means, the record kept); 4. Payments (processed by Stripe; amounts and VAT as on the document; refunds handled by the firm); 5. Your information is handled under the Privacy policy; 6. Messages (email and WhatsApp; how to stop optional messages, from 29); 7. Availability and liability, limited as far as the law allows (adviser to confirm); 8. Governing law and courts (Q22); 9. Changes; 10. Contact.
- **Delete my data**: who can ask (anyone whose details the firm holds), what the firm needs to find the data (name, email, phone, company), what cannot be deleted (records the law requires the firm to keep, for example tax invoices, for the required period), how long it takes, and the Meta status block when `?code=` is present (5.3).

## 6. Frontend contract

### 6.1 Data layer: `client/src/store/api/metaLeadsApi.ts`

New tag `MetaIntegration` (add to `TAG_TYPES` in `client/src/lib/constants.ts`; conflict row for the code-standards tag list). Types in `client/src/types/index.ts` mirror 4.1.

| Endpoint | Kind | Tags |
|---|---|---|
| `getMetaIntegration` → `GET /integrations/meta` | query | provides `{ type: 'MetaIntegration', id: 'STATE' }` |
| `startMetaConnect` → `POST /integrations/meta/connect/start` | mutation | none (no data changes) |
| `finishMetaConnect` → `POST /integrations/meta/connect/finish` | mutation | invalidates `MetaIntegration` STATE and LIST-EVENTS |
| `disconnectMeta` | mutation | invalidates `MetaIntegration` STATE, EVENTS |
| `setMetaFallbackOwner` | mutation | invalidates STATE |
| `updateMetaPage` | mutation | invalidates STATE |
| `refreshMetaForms` | mutation | invalidates STATE |
| `updateMetaForm` | mutation | invalidates STATE |
| `keepLeadOwner` → `POST /leads/:id/keep-owner` (in `leadsApi.ts`) | mutation | invalidates `{ type: 'Lead', id }`, `Lead` LIST, `Dashboard` |
| `fetchMissedMetaLeads`, `cancelFetchMissedMetaLeads` (Part B) | mutation | invalidates STATE, EVENTS |
| `listMetaEvents` → `GET /integrations/meta/events` | query | provides `{ type: 'MetaIntegration', id: 'EVENTS' }` |
| `retryMetaEvent` | mutation | invalidates EVENTS, STATE, `Lead` LIST, `Dashboard` |
| `getLeadMetaOrigin` → `GET /leads/:id/meta-origin` (Part B) | query | provides `{ type: 'Lead', id }` |
| `getMetaDeletionStatus` → `GET /public/meta/data-deletion/:code` | query (public) | none |

While a backfill is RUNNING or events are PENDING, the integration page polls STATE and EVENTS every 10 s with the existing `usePollWhileVisible`. The Leads list is not polled (it refreshes as today).

### 6.2 Routes and navigation

- `SETTINGS_ITEMS` in `client/src/lib/navigation.ts`: **Integrations**, `/settings/integrations`, icon `PlugSocketIcon`, `requires: { module: "INTEGRATIONS", action: "view" }`, placed after Imports. `PAGE_META`: "Integrations"; `/settings/integrations/meta` → "Meta lead ads"; `/settings/integrations/meta/callback` → "Connecting to Facebook".
- `client/src/app/(protected)/settings/integrations/page.tsx`: `PermissionGate module="INTEGRATIONS" action="view"` → `IntegrationsOverview`.
- `client/src/app/(protected)/settings/integrations/meta/page.tsx`: same gate → `MetaIntegrationManagement`.
- `client/src/app/(protected)/settings/integrations/meta/callback/page.tsx`: gate `INTEGRATIONS configure` → `MetaConnectCallback`.
- `client/src/app/(legal)/data-deletion/page.tsx`: the one public "Delete my data" page (6.5); with `?code=` it also shows the Meta deletion status.
- Permission matrix in Settings → Roles: `INTEGRATIONS` shows only View and Configure, Company scope fixed (as AUDIT_LOG); label "Integrations".

### 6.3 Components (new files under `client/src/components/integrations/`)

Reuse from `ui-registry.md`: `ContentSurface`, `SettingsTabs`, `SettingRow`, `PermissionGate`, `AccessDenied`, `OptionSelect`, `PersonSelect` / `MemberPicker`, `ChoiceButtons`, `DatePicker`, `ScrollDialogContent`, `useExitableDialog`, `ListPagination`, `MultiFilterSelect`, `ActiveFilterChips`, "Could-not-be-refreshed alert", `ApiError` convention, `usePollWhileVisible`, `useCompanyToday`, `UserStatusBadge`-style badge rules. shadcn primitives: all already installed (`card`, `badge`, `button`, `switch`, `alert`, `alert-dialog`, `dialog`, `select`, `table`, `skeleton`, `tooltip`, `separator`, `checkbox`). **No new shadcn primitive to install.** Icons: Hugeicons `Facebook01Icon`, `InstagramIcon`, `PlugSocketIcon` (all present in `@hugeicons/core-free-icons`).

- **`IntegrationsOverview`**: one `ContentSurface` with a responsive grid of integration cards (only Meta today). `MetaIntegrationCard`: Facebook and Instagram icons, title "Meta lead ads", one plain line "Add leads from Facebook and Instagram lead forms automatically.", `IntegrationStatusBadge` (solid badges with white text, text always present: **Connected**, **Needs attention**, **Not connected**, **Not set up on the server**), and one solid blue button: **Connect** (configure right, not connected) or **Manage** (otherwise; View-only people get **View**). Loading: one `Skeleton` card. Error: destructive `Alert` "Integrations could not be loaded" with Retry.
- **`MetaIntegrationManagement`** (one `ContentSurface`, `divide-y` sections using `SettingRow`):
  1. **Connection** row: status badge; "Connected as <Facebook name> by <person> on <date>"; problem `Alert` with plain words per `MetaProblem` (e.g. TOKEN_INVALID: "Facebook stopped accepting the connection, for example after a password change. Reconnect to keep receiving leads. Leads that arrive meanwhile are kept and added after you reconnect."); `dataAccessExpiresAt` within 14 days → warning line. Buttons: **Reconnect** (outline) and **Disconnect** (`AlertDialog`: "Disconnect Facebook? New leads stop arriving. Your form settings are kept for when you connect again." / confirm **Disconnect**). Not connected → **Connect with Facebook** (solid blue). Not configured → `Alert` "The Meta integration is not set up on the server. Ask whoever runs the server to add the Meta settings." and no buttons.
  2. **When nobody can receive a lead** row: `PersonSelect` for the fallback owner (only people the viewer could assign leads to; disabled without `LEADS.assign`, showing the current person).
  3. **Pages** section: one dense row per Page (`MetaPageRow`): name, business name (muted), "Not available to this Facebook account" when `available` false, `subscribeError` text, and a `Switch` "Receive leads" (disabled while saving; aria-label "Receive leads from <Page>"). A switched-on Page shows its forms below it (`MetaFormList`), with **Refresh forms** (outline, `icon-sm` + text) and "Forms checked <time ago>". Empty: "No Pages found. The Facebook account you connected does not manage any Page, or the Page was not chosen when you signed in. Reconnect and choose the Page." 
  4. **Forms** (`MetaFormRow`, dense `divide-y`, no nested cards): form name, Meta status (`Badge` outline text, e.g. "Archived at Facebook"), on/off `Switch` (switching on with missing settings opens the dialog instead), source name, "Waits with Sara until assigned", problems as small warning text (e.g. "No holding person", "Sara can no longer hold leads", "Lead source is switched off"), "<n> leads added · last <time ago>", and a menu: **Settings**, **Fetch missed leads** (Part B), **Cancel fetching** (Part B, when running). Backfill running: inline "Fetching leads since <date>… <n> found so far" with a `Progress`-free text (no total is known).
  5. **Recent leads** section: `MetaEventsTable` — columns Received, Form, Platform (Facebook / Instagram icon + text), Result (`MetaEventStatusBadge`: **Added**, **Waiting**, **Skipped**, **Failed**, plus **Test** outline badge), Lead (link to `/leads/<id>` when visible; "Hidden" muted text when `leadHidden`; nothing otherwise), Details (plain-words reason or error), and **Retry** (outline `sm`) when `canRetry` and the viewer has configure. Filters inline: Result (`MultiFilterSelect`), Form (`MultiFilterSelect`); URL keys `status`, `form`, `page`. `ListPagination` 25 per page. Empty: "No leads received yet. When someone fills a switched-on form, it shows here." Loading: 6 `Skeleton h-11`. Error: destructive `Alert` + Retry; after data: the could-not-be-refreshed alert.
- **`MetaFormSettingsDialog`**: wide two-pane dialog per the developer's wide-dialog rule (`ScrollDialogContent` `sm:max-w-5xl`, full screen on phones, footer pinned, close hidden while saving). Left pane: **Receive leads from this form** `Switch`; **Lead source** `OptionSelect` (active sources; default "Meta Ads"); **Holding person** `PersonSelect` (people the saver could give leads to), hint "New leads wait with this person, marked Needs assigning, until a manager or admin assigns them. Pick someone whose leads the people assigning them can see, usually an Admin." Right pane: **Where each answer goes**: one row per question — question label, Meta type in muted text, `Select` with plain targets ("Name", "First name", "Last name", "Email", "Phone", "Company", "Job title", "What they need", "Don't keep"); default "What they need" for everything that is not a contact field. A muted note under the list: "Answers going to What they need are written one per line: question, then answer." Defaults pre-filled (5.9). Field errors under their control with `role="alert"`. Footer: Cancel (outline), **Save** (solid, disabled until changed and while saving). A 400 "This form changed on Facebook" shows **Refresh forms** inside the alert.
- **`FetchMissedLeadsDialog`** (Part B): `Dialog` `sm:max-w-md`; text "Add leads this form received since:"; `DatePicker` (min today − 90 days, max today; default today − 7 days); note "Leads already added are skipped. Up to 5,000 leads." Footer Cancel / **Fetch leads**.
- **`MetaConnectCallback`**: reads `code`, `state`, `error`, `error_reason` from the URL. With `code` and `state`: calls `finishMetaConnect` once (guarded against React strict-mode double effects with a ref), shows a centered spinner and "Connecting to Facebook…", then `router.replace('/settings/integrations/meta')` and a sonner toast "Facebook connected". `error=access_denied` → "You cancelled the Facebook sign-in." with **Back to integrations**. API error → the message from the server and **Try again** (starts the connect flow again). The URL `code` is removed from history with `router.replace` as soon as it is read.
- **Connect flow on the client**: `startMetaConnect` → `window.location.assign(dialogUrl)` (same tab, Q10).
- **Lead page (Part B)**: in `LeadHeader`'s muted line for automatic leads, append "· From Facebook form *Free consultation*" (or Instagram) from `getLeadMetaOrigin` (skipped when the lead has `createdBy` set). For automatic leads, `LeadDuplicateHint` calls the existing `GET /leads/duplicates` with `excludeId` and shows the existing `DuplicateWarning` list read-only with title "Possible duplicate" when matches exist (Open only; no Link / Create anyway).
- **Leads (Part A)**: `NeedsAssigningBadge` (`components/leads/NeedsAssigningBadge.tsx`): shadcn `Badge` with the text "Needs assigning" and an icon (never colour alone), colour from an existing `ui-tokens.md` status token, no raw colours. Shown in the Leads list name cell, on board cards and in `LeadHeader` beside the status. Leads filter panel: a new `MultiFilterSelect` "Assignment" with one option "Needs assigning" (URL key `assign=needed` → `needsAssigning=true`), also added to the shared list filter fields so the export dialog has it. `LeadHeader`: when `actions.keepOwner`, a **Keep with <owner name>** button (outline) beside the existing reassign action; success toast "Kept with <name>". The existing Reassign (single and bulk) clears the marker on the server; the UI only invalidates `Lead`.
- **Notifications**: `NotificationRow` icon for `NEW_LEAD` (`Target02Icon`, the Leads icon) and `INTEGRATION_ATTENTION` (`PlugSocketIcon`); exhaustive switch.

All texts are plain words; "webhook", "token", "leadgen", "subscription" never appear in the UI. Mobile: rows stack; the events table scrolls horizontally; controls 40 px, 44 px touch targets (Known-conflicts row on control heights).

### 6.5 Public legal pages (Part A)

- Route group `client/src/app/(legal)/` with its own `layout.tsx` (not `(public)`, whose `robots: noindex` and "client documents" purpose do not fit; the legal pages should be indexable): `bg-background text-foreground`, centered `max-w-3xl` readable column (`px-4 py-10 sm:px-6`), a small header with `BrandMark` linking to `/login` and links "Privacy policy · Terms of service · Delete my data", a footer with the same links and the company name. No `AuthGate`: only `(protected)` uses it, so nothing has to be let through (unlike vistamanage's `AuthProvider` list). `metadata`: `robots: { index: true, follow: true }`, `referrer: 'no-referrer'`.
- Pages: `(legal)/privacy-policy/page.tsx`, `(legal)/terms-of-service/page.tsx`, `(legal)/data-deletion/page.tsx`. Titles "Privacy policy", "Terms of service", "Delete my data" (`metadata.title`; the page `h1`).
- Components (`client/src/components/legal/`): `LegalDocument` (renders the structured sections: `h1`, numbered `h2`s, paragraphs, lists; tokens only: `text-foreground`, `text-muted-foreground`, links `text-primary underline-offset-4 hover:underline`), `LegalDraftBanner` (shadcn `Alert`: "Draft — this text is being reviewed by <legal name> and may change."), `LegalContactBlock` (the six fields; `mailto:` and `tel:` links; skeleton lines while loading; on error, the block says "Contact details could not be loaded" and the rest of the page still shows), `DataDeletionRequest` (6.5 below), `MetaDeletionStatus` (with `?code=`: "We received your request on <date>" and "Your Facebook connection data was deleted on <date>" or "is being deleted"; unknown code: "We could not find this request").
- `DataDeletionRequest` (Q23): fields Full name, Email, Phone (`PhoneInput`), Company (optional), "Anything that helps us find your details" (`Textarea`), and a required `Checkbox` "I understand that records the law requires us to keep, such as tax invoices, are kept for the required period". **Prepare email** opens `mailto:<privacyEmail>` with subject "Request to delete my personal data" and a body listing the fields; a secondary **Copy text** copies the same text (`navigator.clipboard`, toast "Copied"). Nothing is sent to the server. If no privacy email is set, the button is disabled with "The contact email is not set yet".
- Data: `client/src/store/api/legalApi.ts`: `getLegalEntity` → `GET /public/legal-entity` (public request; no auth header, as `baseApi`'s `/public/` rule already does), provides `{ type: 'Setting', id: 'LEGAL' }`; `updateCompanyProfile` (existing) also invalidates it.
- Print: `print:` utilities hide header links, footer links and buttons, drop backgrounds and the draft banner's colour (the banner text stays), keep headings with their text (`break-after-avoid`), and print link targets for email addresses.
- Sign-in page: `AuthPageShell` (or `LoginForm`'s bottom) gets a muted footer row "Privacy policy · Terms of service" (`text-xs text-muted-foreground`, links). The `(public)` layout for quotation and proforma pages gets the same footer row.
- Settings → Company: `CompanySettingsForm` adds "Contact for privacy requests" (email `Input`, optional, hint "Shown on the privacy pages. Leave empty to use the company email.").
- Registry entries: `LegalDocument`, `LegalDraftBanner`, `LegalContactBlock`, `DataDeletionRequest`, `MetaDeletionStatus`, the `(legal)` layout.

### 6.4 `GET /leads/:id/meta-origin` (Part B; lives in `MetaLeadsModule`)

`@RequirePermission(LEADS, 'view')`; service calls `LeadsService.assertCanView(user, id)` first (404 when not visible), then reads the DONE event by `leadId`. `data`: `{ formName: string | null; pageName: string | null; platform: 'fb' | 'ig' | null; receivedAt: string; isTest: boolean } | null`. No ad or campaign ids in the UI (out of scope).

---

## 7. Tests

Per the lean-testing decision (developer, 2026-12-14): no per-feature automated test run beyond the unit `npm test`; guard and DB tests go into the combined test pass. The unit specs below are written with the code (fast, no DB).

### 7.1 Unit specs (with the build)

- `common/crypto/secret-box.spec.ts`: round trip; different IV each time; wrong AAD fails; tampered tag fails; wrong key fails; malformed input fails without echoing it.
- `meta-webhook.service.spec.ts`: valid signature accepted; missing header, wrong prefix, wrong length, one flipped hex digit → 403 and nothing parsed or stored; verify GET: right token + subscribe returns the challenge, wrong token 403, bad challenge 403; signed request parse (good, bad signature, wrong algorithm).
- `meta-webhook.parse.spec.ts`: keeps only `leadgen` changes; rejects non-digit ids; caps 1,000 changes; ignores unknown fields.
- `meta-field-map.spec.ts`: defaults by type; second email to What they need; unknown key in words; one line per question in form order; multi-choice joined with ", "; first + last name join; name fallbacks in order; the 2,000-character cut ends with "…" and only then fills `intakeAnswers`; test-lead detection (all dummy → test; one real value → not test).
- `leads.service` spec for the marker: `reassign` clears `assignPendingSince` on moved leads only; keep-owner clears it and writes `lead.assignment_kept`; keep-owner on a lead without the marker → 409; conversion clears it.
- `meta-graph.client.spec.ts` (fake `fetch`): token in the header not the URL; `appsecret_proof` present; error code → `kind` table; timeout → `TEMPORARY`; paging stops at the cap.
- `meta-intake.service.spec.ts` (fake Graph and fake Prisma layer, as the import runner specs do): DONE path; P2002 → DONE with the existing lead; form off → IGNORED; token error → connection NEEDS_RECONNECT and event back to PENDING without using an attempt; back-off schedule; FAILED after the max; holding person; holding person deactivated → fallback person and one admin notice; no owner → FAILED `NO_OWNER`.
- `leads.service` spec for `intakeWithin`: invalid email and phone stored raw with null normalized values; source fallback chain; audit row with actor null and the three new keys; answers through `toIntakeAnswers`.
- `env.spec.ts`: the five Meta variables together or none; key length; no value in messages.
- `permission-matrix.spec.ts`: `INTEGRATIONS` forced to Company scope and only view/configure.

- `company-profile.spec.ts`: `privacyEmail` accepted, invalid rejected, missing in stored JSON reads as null.
- `public-legal` spec: returns only the six fields; `privacyEmail` falls back to `email`; works with no profile row.

### 7.2 Guard and scope tests (combined test pass, not run per feature)

For each built-in role (Super Admin, Admin, Manager, Sales, Service staff) and a custom role:

- Every `/integrations/meta/*` route: Super Admin and Admin allowed (view routes and configure routes); Manager, Sales, Service staff 403; a custom role with INTEGRATIONS View only → `GET` routes 200, every configure route 403.
- `PUT /integrations/meta/forms/:id` by a custom role with INTEGRATIONS Configure and LEADS **Team** scope + Assign: may choose a team member as holding person; someone outside the team → 400 `holdingOwnerId`; without LEADS Assign, choosing anyone but themselves → 403.
- `POST /leads/:id/keep-owner`: Admin 200; Manager (LEADS Assign at Team scope by default) 200 for a lead in their team, 404 outside it; Sales and Service staff 403. `GET /leads?needsAssigning=true` never returns leads outside the reader's scope.
- Fallback owner: same rules as above.
- Events list: a reader with INTEGRATIONS View and LEADS Own scope sees `lead` only for leads they own; others `leadHidden: true` with no name.
- `GET /leads/:id/meta-origin`: 404 for a lead outside the reader's LEADS scope; 403 without LEADS View.
- Other company's ids on every `:id` route → 404.
- Public routes without login: webhook GET/POST, deauthorize, data deletion, deletion status work without a session; every staff route returns 401 without one.
- Created leads: Sales owner (Own scope) sees the Meta lead in Leads; another Sales person does not; their Manager (Team) does; Admin (Company) does.

### 7.3 Invariant tests (combined test pass; DB)

- The same webhook delivered twice, and the same lead from webhook + backfill → one `MetaLeadEvent`, one `Lead`, one `lead.created` audit row.
- Two intake runs at once (two connections) on the same events → each event processed once (`SKIP LOCKED`).
- A Page switched on in two companies → the second gets 409 (partial unique index).
- `MetaConnection_tokens_by_status`: DISCONNECTED with a token, or CONNECTED without one, is rejected.
- No token, secret or Facebook message text in `AuditLog`, `MetaLeadEvent.lastErrorCode` or logs (grep the test log output).
- A deactivated holding person is replaced by the fallback; deactivating them during intake waits on the share lock.
- `Lead_assign_pending_needs_intake` rejects the marker on a lead without `intakeKey`.
- Ignored events older than 30 days are removed; DONE events are kept.

### 7.4 Manual test (developer, browser)

`build-plan.md` has no manual test text for 28; this is it. Setup steps 1–12 of section 2 done; the server reachable over HTTPS (tunnel or VPS).

Part A:
1. Log in as Admin. Settings shows **Integrations**. The Meta card says **Not connected**. (Without the env vars it says **Not set up on the server** and has no button.)
2. Log in as a Sales user: no Integrations tab; `/settings/integrations` shows Access denied.
3. As Admin press **Connect**, sign in with Facebook, choose the Page(s), allow. You return to Meta lead ads with **Connected as <your Facebook name>**. Every Page you manage is listed, including a Business-owned one.
4. Switch a Page on. Its forms appear. Open a form's **Settings**: name, email and phone are matched; other questions go to "What they need". Choose source "Meta Ads" and yourself (Admin) as holding person, save, switch the form on.
5. In the Lead Ads Testing Tool create a test lead for that form. Within about a minute **Recent leads** shows it as **Added** with a **Test** badge, and Leads shows a New lead: "Added automatically", source Meta Ads, a **Needs assigning** badge, owner = you, and under What they need one line per other question ("Question: answer"). You get a bell notice "New Facebook lead to assign".
6. Filter Leads by Assignment: **Needs assigning**: the lead is listed. Reassign it to a Sales user: the badge disappears and it drops out of the filter. Log in as that Sales user: they see the lead. Create a second test lead (the tool may require deleting the first one at Meta) and press **Keep with <you>**: the badge disappears and History says "Kept with".
7. In Meta's webhook test (or by resending the same lead from the testing tool's "Track status"), deliver the same lead again: no second lead; the list still shows one row.
8. Switch the form off and create a test lead: Recent leads shows **Skipped — form switched off**; no lead. Switch it back on and press **Retry**: the lead is added.
9. Make a Sales user the holding person, then deactivate them; create a test lead: it goes to the fallback person, admins get one notice, and the form row says the holding person can no longer hold leads. Reactivate them afterwards. (A form with long or many answers shows the What they need text ending with "…" and the full answers under "From the form".)
10. On Facebook (Settings → Business integrations) remove the app. Within seconds the card shows **Not connected** / an attention notice; admins get one bell notice. Connect again: Pages are listed; switch the Page on; the form settings are still there.
11. Change the Admin's Facebook password (or revoke `leads_retrieval`), create a test lead: the card shows **Needs attention** with **Reconnect**; the lead row shows **Waiting**. Reconnect: the waiting lead is added.
12. **Disconnect**: confirm dialog; the card shows **Not connected**; a test lead created now never appears.
13. Settings → Audit log shows the connect, Page, form and disconnect entries, and the lead's History shows "Added automatically" with no person; no entry shows a token or secret.
14. Phone layout (390 px): the page stacks, the form settings dialog is full screen, the table scrolls sideways. Dark view readable.

Legal pages (Part A):

15a. Signed out, open `/privacy-policy`, `/terms-of-service` and `/data-deletion`: they open without sign-in, show the Draft banner, and the contact block shows the legal name, address, email and phone from Settings → Company. Change the phone in Settings → Company: after a reload (up to 5 minutes cache) the pages show the new one.
15b. Set "Contact for privacy requests": the privacy page and Delete my data use it. Clear it: the company email is used.
15c. On Delete my data, fill the form, tick the box, press **Prepare email**: your mail app opens with the subject and the details. **Copy text** copies the same text.
15d. Open `/data-deletion?code=<code from a Meta deletion test>`: the status block shows the dates; a made-up code says it was not found.
15e. The sign-in page footer links to both pages; light and dark view readable; Print preview of the privacy policy shows only the text and contact block; 390 px readable.
15f. Paste `https://<client-host>/privacy-policy` into the Meta app's Basic settings: Meta accepts it.

Part B:
15. With a form that already has leads at Meta from the past weeks, **Fetch missed leads** since 30 days ago: the row shows "Fetching… <n> found", then the leads are added, held by the holding person and marked Needs assigning; already added ones are not repeated. A date more than 90 days back cannot be picked.
16. Open a Meta lead: the header line ends with "· From Facebook form <name>" (or Instagram). For a Meta lead whose email matches an existing lead, a "Possible duplicate" list appears.
17. Wait for (or trigger) the health check after removing the Page's app subscription in Business settings: the subscription is restored, or the Page row shows why it could not be.

---

## 8. Work split

1. **`db-schema`** (first, alone): migrations 1–3 of section 3, `schema.prisma`, seed `built-in-roles.ts`, `buildPermissionMatrix` rule for `INTEGRATIONS` is backend (not db-schema). Generates the client.
2. **`backend-api`** and **`frontend-ui`** in parallel, once the developer has answered section 9 and `db-schema` is done (sections 3 to 6 are complete on the recommended answers; any answer that differs needs this plan updated first):
   - `backend-api`: `common/crypto/secret-box.ts`, `common/config/env.ts` (`readMetaConfig`), constants, `meta-leads/` module (5.1), `LeadsService.intakeWithin` / `idByIntakeKey` / `visibleIds` / `keepOwner`, the marker in `reassign` and `completeConversion`, the list filter, detail and export, `UsersService.lockIntakeOwner` / `moduleConfigurerIds`, permission matrix rule, audit types and allow-list, `audit-kinds.ts`, `NotificationKind` switches, `.env.example`, `COMPANY_PROFILE.privacyEmail` and `GET /public/legal-entity`, and the unit specs of 7.1.
   - `frontend-ui`: `metaLeadsApi.ts`, tag, types, navigation and page meta, the three protected pages, the public deletion page, components of 6.3, the Needs assigning badge, filter and Keep action on Leads, roles matrix label, notification icons, audit viewer labels, the `(legal)` pages and their components, `legalApi.ts`, the sign-in and public-layout footers, the privacy email field in Settings → Company.
   - Part A first (both agents), developer test, commit; then Part B (both agents).
3. **`test-writer`**: not run per feature (lean-testing decision); the 7.2 and 7.3 lists are added to the combined test pass in `progress-tracker.md`.
4. **`invariant-reviewer`**: one pass per part on the diff, with special attention to: no token in responses, logs or audit; the signature check before parsing; the holding-person rule in 5.7 not loosened; the marker cleared in every owner-change path; `FOR UPDATE SKIP LOCKED` on claims.
5. **`docs-keeper`**: build-plan 28, progress-tracker, ui-registry (new components), `library-docs.md` (a "Meta Graph API" section with the verified version, dialog parameters, error codes, test-lead text, leads-access error), `db-schema.md` (new tables, `INTEGRATIONS`, `AuditEntity`, `NotificationKind`), `architecture.md` (module in the repo tree, routes, the intake flow), `code-standards.md` (env vars, RTK tag, module list).

---

## 9. Open questions

### Answered 2026-12-24

The developer answered Q1 to Q18:

- **Q2 (changed):** every form answer that is not mapped to a lead field (name, first and last name, email, phone, company, job title) is written into the lead's Requirement (shown as **What they need**), one line per question, "Question label: answer", multi-choice values joined with ", ", in form order; a question the admin explicitly sends to What they need is included the same way. `intakeAnswers` is not written for Meta leads, so nothing shows twice in the What they need card, except when the text is longer than 2,000 characters: then Requirement is cut to 1,999 characters plus "…" and the full answers are also kept in `intakeAnswers` (shown under "From the form"). Built into 3 (`MetaFieldTarget` without `ANSWERS`), 5.6, 5.9, 6.3, 7.
- **Q3 (changed):** no automatic assignment, no round-robin. Each form names one **holding person** (an active user whose role can own leads; choosing someone other than yourself needs `LEADS.assign` within your Leads scope). New leads arrive owned by that person, with the stored marker `Lead.assignPendingSince` shown as **Needs assigning** (badge and Leads filter) and a bell notice to the holding person. Managers and admins reassign by hand; any reassignment, handover or conversion clears the marker, and **Keep with <person>** clears it when the holding person keeps the lead. If the holding person can no longer own leads, the connection's fallback person (then the oldest active Super Admin) gets it and admins are notified. `MetaAssignMode`, `MetaFormAssignee`, the turn pointer and the take-turns UI are removed. Built into 3, 4.1 to 4.3, 4.2a, 5.5 to 5.8, 6.3, 7.
- **Q12:** Super Admin and Admin connect and configure (`INTEGRATIONS` View and Configure on for Admin by default; Super Admin always). While the Meta app uses Standard access, each of them needs a role on the Meta app (Administrator or Developer): setup step 8.
- **Q14:** `cloudflared` is approved as a local development tool, not an npm dependency. It is documented in `code-standards.md` → Dependencies → a new "Developer tools (not installed by npm)" list; setup step 13.
- **Q1, Q4 to Q11, Q13, Q15 to Q18:** as recommended.
- **Q19 to Q25 (legal pages, answered 2026-12-24):** as recommended, with these specifics:
  - **Q21:** the privacy contact is the optional `COMPANY_PROFILE.privacyEmail`; the firm sets it to its general info address in Settings → Company (not hard-coded; falls back to `email`).
  - **Q22:** the firm is licensed in a UAE free zone that is not DIFC or ADGM (the developer calls it "ANZ free zone", understood as Ajman NuVentures Centre Free Zone), so UAE federal law applies, including Federal Decree-Law No. 45 of 2021; courts: the courts of the Emirate of Ajman. Kept in `client/src/lib/legal/legal-status.ts` as `LEGAL_GOVERNING_EMIRATE = "Ajman"` so it changes in one place; the adviser confirms it as part of the Q19 approval.
  - **Q25:** the hosting country is not yet known. `legal-status.ts` holds `LEGAL_HOSTING_COUNTRY: string | null` (null for now); while null, the international-transfers section says the data is stored with the firm's hosting provider and may be held outside the UAE with appropriate safeguards. Meta and Stripe are named; hosting and email providers are described by role.
  - **Q19, Q20, Q23, Q24:** as recommended (draft banner until approved; details from `COMPANY_PROFILE` via `GET /public/legal-entity`; the deletion form prepares an email, nothing stored; one `/data-deletion` page).

The questions below are kept as asked, for the record. Q19 to Q25 (the legal pages) were answered on 2026-12-24 above.

### Questions

1. **Which permission controls the integration?** Recommended: a new permission module **`INTEGRATIONS`** with View and Configure only, always Company scope (DB CHECK, like `AUDIT_LOG`), on for Admin by default (Super Admin always). Choosing who receives leads additionally needs `LEADS.assign` and follows the saver's Leads scope. Alternatives: `SETTINGS.configure` (today only Super Admin has it, so Admins could not manage Meta) or `LEADS.configure` (mixes lead lists with Facebook access). Feature 29 (WhatsApp) can reuse `INTEGRATIONS`. Note: a person with Integrations View sees per-form counts of leads added (not the leads themselves).
2. **Where do answers other than name, email and phone go?** You said "other answers into requirement". The app already has a place built for this: the lead's **Form answers** (`intakeAnswers`, shown as questions and answers on the lead page; plan 10 reserved it for Meta). Recommended: company name and job title go to their own fields; every other answer goes to **Form answers** by default, and in a form's settings any question can be sent to **Requirement** instead (several are joined as "Question: answer" lines) or dropped. Alternative: everything else into Requirement as text.
3. **How are leads assigned?** Recommended: per form, **One person** or **Take turns** among 2 to 20 chosen people in a set order; inactive people or people whose role can no longer see and edit leads are skipped; if nobody can receive it, the lead goes to a **fallback person** set once for the connection (default: whoever connected), and admins get one notice a day. No load balancing, working hours or rules by answer in this feature.
4. **What if the Meta lead looks like someone already on file?** Recommended: always add it (a new enquiry is never dropped) and show a "Possible duplicate" list on the lead's page (Part B), using the duplicate check that already exists. Alternative: skip it and record it as a duplicate.
5. **Test leads from Meta's Lead Ads Testing Tool**: Recommended: add them as normal New leads so you can see the whole path, marked **Test** in the integration's list; staff mark them Junk afterwards. Alternative: record them in the list only and never create a lead.
6. **Several Facebook accounts, Pages and Business portfolios.** Recommended: one Facebook connection per company; it lists every Page that account manages, personal and Business-owned (all portfolios it can see); you switch on any number of Pages; a Page can be on in only one company. Connecting a different Facebook account while one is connected asks you to disconnect first.
7. **A general "inbound webhook" for other sources (website forms, Zapier), like vistamanage's CrmWebhook?** Recommended: not in 28. Add it as its own build-plan feature later; it also answers the open decision "Whether a public lead-intake endpoint (web form) is in v1".
8. **Should the person who receives a Meta lead get a bell notice?** Recommended: yes, an in-app notice "New lead from Facebook/Instagram" with the lead's name and form, linking to the lead (no email). (Architecture says "you were given a lead" messages come later with real-time notifications; this is the first one, limited to Meta leads.)
9. **Fetch older leads when a form is first switched on?** Recommended: no automatic fetch; a **Fetch missed leads** action per form with a start date up to 90 days back (Meta keeps leads 90 days), up to 5,000 leads per run.
10. **Facebook sign-in in a popup or the same tab?** Recommended: same tab (Facebook page, then back to the app). Popups are blocked on some browsers and phones; vistamanage used a popup.
11. **What does Disconnect do?** Recommended: stop receiving (remove the Page links at Facebook), delete every stored Facebook access, keep form settings for a later reconnect, switch Pages off (you switch them on again after reconnecting), and leave the app's permission on your Facebook account alone (you can remove it in Facebook's settings).
12. **Meta app review and access level.** Recommended: keep the app for the firm's own use: Standard access, Live mode, and only people who have a role on the Meta app (Administrator or Developer) press Connect. Business verification and Advanced access are needed only if staff without an app role must connect. Please confirm who will press Connect.
13. **Meta's data deletion requirement.** Recommended: a data deletion **callback** (automatic: wipes the stored Facebook access and name, answers Meta with a confirmation code and a small public status page). Alternative: a static "data deletion instructions" page on the firm's website. Leads already added stay: they are the firm's records of people who filled its form. Please confirm that wording is acceptable to the firm.
14. **Local development needs a public HTTPS address** for Facebook to reach the webhook. Recommended: Cloudflare quick tunnel (`cloudflared`, no account needed) as a developer tool, added to `code-standards.md` (it is not an npm package and is not on the approved list; it needs your approval). Alternative: ngrok, or test webhooks only on the VPS (srv617319) once deployed.
15. **Show where a Meta lead came from on the lead page?** Recommended: yes, one muted line "From Facebook form *X*" or "From Instagram form *X*" (Part B). Ad and campaign names are out (they need another Meta permission).
16. **Name of the encryption key variable.** Recommended: `INTEGRATIONS_ENCRYPTION_KEY` (32 random bytes, base64), shared later with WhatsApp (29). Losing it means reconnecting Facebook; it must be backed up with the server's other secrets.
17. **Graph API version.** Recommended: pin the newest version in Meta's changelog on the build day in one constant, and record it in `library-docs.md`; Meta supports each version for about two years.
18. **Instagram leads: same source as Facebook?** Recommended: yes, the form's chosen source; the lead page line and the list say Facebook or Instagram. Alternative: a separate "Instagram Ads" source chosen automatically for Instagram leads.

19. **Legal text: who writes, approves and dates it?** Recommended: this feature ships a draft written for the firm (5.17), marked "Draft" on every page until the firm (or its adviser) approves it; approval is a code change that removes the banner and sets the effective date. The firm also fills in the record-keeping periods (section 7 of the policy) and confirms the legal basis wording, including whether a free-zone regime (DIFC, ADGM) applies. The Meta app must not go Live with a draft.
20. **Where do the firm's name, address, email and phone come from?** Recommended: the existing `COMPANY_PROFILE` setting (Settings → Company), through one public read route that returns only those fields, so the quotation footer and the legal pages never disagree. Alternative: environment variables (a second copy to keep in step).
21. **Contact email for privacy requests.** Recommended: an optional "Contact for privacy requests" email in Settings → Company, falling back to the company email. Please say which address the firm wants (for example a privacy@ mailbox).
22. **Governing law and courts in the Terms.** Recommended: the laws of the UAE as applied in the Emirate of Dubai, and the courts of Dubai. Please confirm (and whether the firm is in a free zone with its own courts).
23. **Delete my data: store requests and notify admins, or prepare an email?** Recommended for now: prepare an email to the privacy contact (like vistamanage's page), with nothing stored or sent by the server, so no public write route exists before feature 30 adds rate limiting. A stored inbox with admin notices can come later. Alternative: a `PrivacyRequest` table, a public POST with spam protection, and a staff screen.
24. **One page or two for deletion?** Recommended: one public **Delete my data** page at `/data-deletion` that explains how to ask and, when opened from Meta's link with `?code=`, also shows that request's status. Meta's callback answer points there. Alternative: a separate `/meta-data-deletion` status page.
25. **Where is the server hosted, and should providers be named?** The policy's "international transfers" section needs the hosting location (the Hostinger VPS srv617319: which country?). Recommended: name Meta and Stripe (the visitor deals with them directly) and describe the hosting and email providers by role and country, not by brand.

### Conflicts with the context docs (Known-conflicts rows)

| Docs say | Use |
| --- | --- |
| `architecture.md` repo tree and `code-standards.md` module list have no Meta module; `integrations/` holds AccountingProvider adapters | Plan 28: new module `server/src/meta-leads/`; `integrations/` unchanged (developer decision, 2026-12-24) |
| `architecture.md` extensibility rule 7: company options as `Setting` JSON keys | Plan 28: Meta connection, Pages, forms and lead events are tables (encrypted tokens, relations, row locks); tokens never in `Setting` (developer decision, 2026-12-24) |
| `db-schema.md` `PermissionModule` list | Plan 28: adds `INTEGRATIONS`, View and Configure only, always Company scope (DB CHECK); Admin on by default, Super Admin always (developer decision, 2026-12-24) |
| Plan 10 / `db-schema.md`: an automatic channel writes custom form questions to `Lead.intakeAnswers` | Plan 28: Meta answers not mapped to a lead field go into `Lead.requirement` ("What they need"), one "Question: answer" line each in form order; `intakeAnswers` only when that text is cut at 2,000 characters (developer decision, 2026-12-24) |
| `db-schema.md` Setting `DEFAULT_LEAD_OWNER` (never built); plan 10 Q1 "one default person … with automatic leads" | Plan 28: no automatic assignment; each Meta form has a holding person, plus a fallback person on the connection; no `DEFAULT_LEAD_OWNER` key (developer decision, 2026-12-24) |
| `db-schema.md` `Lead` fields | Plan 28: `Lead.assignPendingSince` ("Needs assigning", CHECK only on automatic leads), cleared by reassign, handover, conversion or "Keep with" (`POST /leads/:id/keep-owner`, `LEADS.assign`) (developer decision, 2026-12-24) |
| `architecture.md`: "you were given a lead" notifications come with real-time notifications later | Plan 28: a bell notice to the holding person for each Meta lead; `NotificationKind` adds `NEW_LEAD`, `INTEGRATION_ATTENTION` (developer decision, 2026-12-24) |
| `architecture.md` invariant "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO" | Plan 28: `POST /webhooks/meta` has none (signature over the raw bytes plus a narrowing parser), as the Stripe webhook (developer decision, 2026-12-24) |
| `code-standards.md` list endpoints accept `search` and `sort` | Plan 28: the Meta lead events list is newest first with no `search` or `sort`, like the audit log (developer decision, 2026-12-24) |
| `code-standards.md` RTK tag list | Plan 28: adds `MetaIntegration` (developer decision, 2026-12-24) |
| `code-standards.md` Environment Variables | Plan 28: adds `META_APP_ID`, `META_APP_SECRET`, `META_LOGIN_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN`, `INTEGRATIONS_ENCRYPTION_KEY` (all five or none) (developer decision, 2026-12-24) |
| `code-standards.md` approved list has no tunnel tool | `cloudflared` approved as a local development tool, not an npm dependency, listed under Dependencies → Developer tools (developer decision, 2026-12-24) |
| `code-standards.md`: `@nestjs/throttler` "in-memory until Redis-backed storage in feature 28" | Feature 28 is now Meta lead ads; Redis-backed throttling belongs to 30 Hardening (developer decision, 2026-12-24) |
| `project-overview.md` pages list | Plan 28: `/settings/integrations`, `/settings/integrations/meta` (+ `/callback`), and public `/privacy-policy`, `/terms-of-service`, `/data-deletion` (developer decision, 2026-12-24) |
| `ui-rules.md`: record create/edit forms use a wide right side sheet | Plan 28: Meta form settings use the developer's wide two-pane dialog (not a record form) (developer decision, 2026-12-24) |
| `db-schema.md` company boundary: services derive `companyId` from the signed-in user | Plan 28: `GET /public/legal-entity` and the Meta webhook have no user; they use the deployment's one company (oldest row) and the switched-on Page's company respectively (single company per deployment in v1) (Q20, developer decision, 2026-12-24) |
| `COMPANY_PROFILE` fields (legal name, address, TRN, phones, email, website) | Plan 28: adds optional `privacyEmail` (falls back to `email`) (Q21, developer decision, 2026-12-24) |
| Plan 10: "Page, form, campaign and ad ids go on a later intake record" | Plan 28: that record is `MetaLeadEvent` (no ad ids on `Lead`) (developer decision, 2026-12-24) |
