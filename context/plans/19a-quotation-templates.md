# 19a Quotation Templates

Written 2026-12-19 against the committed tree (`950f91a`, feature 19 as built). Where the docs lag, the code is right. Feature 19b (online customer link, e-signature, offline signed copy, payment link) is **not** planned here; this plan only leaves the extension points 19b needs (5.13).

Amended 2026-12-19 with the developer's answers to both open questions (numbering, and the seed content taken from the firm's two Word quotations); both are now developer decisions under section 9 "Picked here".

Developer decisions this plan follows (2026-12-19):

- **D1.** Quotation PDFs are HTML templates rendered with headless Chromium through `puppeteer` (now on the approved list in `code-standards.md`). The same HTML drives the PDF now and the customer's online page in 19b.
- **D2.** Two features: 19a is templates and the new PDF; 19b is the online link, e-signature, signed-copy upload and payment link.

## 1. Goal

An Admin opens **Settings > Quotation templates** and finds two templates made from the firm's Word quotations: "Accounting, VAT and Corporate Tax" (the default) and "AML Compliance". They open one and see its details (name, description, number prefix such as `VAT`), two brand colours, five image slots (cover photo, brand watermark, client logos, footer brand strip, QR code) and an ordered list of sections: Cover, Introduction, About us, Our existing clients, Scope of services, Costing and structure (the pricing table), Packages and plans, Proposed terms and conditions, Client responsibilities, Acceptance (signature), plus any custom text sections. Each section can be switched on or off, renamed, moved and set to start on a new page. Text sections are edited as blocks (headings, paragraphs, bulleted and numbered lists, highlighted-label lists, tables such as "SERVICES WE OFFER", page breaks) with **bold** and highlight marks. They upload a cover photo, press **Preview PDF** and see an A4 PDF filled with sample data: a cover page with the photo, green and blue swoosh artwork, the logo top left and QR top right, "Submitted to" the client, date, reference and "Service :- …"; then pages with the logo and QR at the top, a faint brand watermark, a footer with phone numbers, email, website and address, the brand strip along the bottom edge and page numbers. They duplicate a template, make another one the default and archive one.

A salesperson then creates a quotation from a deal. With more than one template they pick one (the default is preselected). The draft copies the template's content; in the editor they can change the service title, the contract period, the introduction, the scope and the terms for this quotation only, or switch to another template. **Download PDF** shows the new design marked DRAFT. Once sent, that version's PDF and HTML are stored and never change again, even if the template is edited or archived, the logo is replaced or the company address changes. Under **Settings > Quotations** the number format can be set to `{PREFIX}/{YYYY}/{MM}/{SEQ}` with a starting number, so the firm can continue with `VAT/2026/12/204`.

## 2. Scope

**Already there and reused**

- Plan 19 as built: `Quotation`, `QuotationItem`, `NumberSequence`, the freeze triggers (`20261219100000_tighten_quotation_freeze`), the three-step send with lease (plan 19 5.5), `quotation-totals.ts`, `quotation-status.ts`, `quotation-number.ts` (`allocateNumberValue`, `peekNumberValue`, `periodOf`), `quotation-document.ts`, `SalesDocument` in `pdf/pdf.types.ts`, `pdf/pdf-format.ts` (money, dates, period words).
- `SettingsService`: `companyProfile`, `vatRate`, `currencies`, `quotationSettings`, the logo upload, open and remove flow (`logo-upload.ts`, `LOGO_UPLOAD_OPTIONS`, `LogoTooLargeInterceptor`).
- Storage: `StorageProvider`, `FileCleanupService` (`expect`, `settleWithin`, `dueNowWithin`, `claim`, `remove`), `StoredContentRegistry`, `storage/settle-upload.ts`.
- `common/file-type.ts` (`detectFileType`), `common/image-size.ts`, `common/money.ts`, `common/company-time.ts`, `lockCompany`, `DEFAULT_TX_OPTIONS`, `AuditService`.
- `CatalogService.snapshot` and the package lines (plan 19 4.4).
- Fonts `server/assets/fonts/NotoSans-Regular.ttf` and `NotoSans-Bold.ttf` (now present; `OFL.txt` still missing).
- `QUOTATIONS` and `SETTINGS` permission rows as seeded: Admin `QUOTATIONS` `V C E D Ex As Se Cf` (Company) and `SETTINGS` `V`; Manager and Sales `QUOTATIONS` `V C E Se`; Service staff none.
- Client: `QuotationEditor`, `QuotationReadOnly`, `DealQuotationsTab`, `QuotationSettingsForm`, `CompanySettingsForm`, `CompanyLogoField`, `SettingRow`, `ChoiceButtons`, `UnsavedChangesDialog`, `useUnsavedChangesGuard`, `useExitableDialog`, `ScrollDialogContent`, `BackButton`, `ContentSurface`, `lib/upload-fetch.ts`, `lib/file-response.ts`, `lib/download.ts`, `@dnd-kit/sortable`.

**In**

- New models `QuotationTemplate`, `BrandImage`, `QuotationImage`; new columns on `Quotation` (`templateId`, `content`, `htmlStorageKey`); widened `NumberSequence` and `Quotation_number` checks; trigger changes; two migrations.
- `server/src/document-html/` (new, pure functions): the template content schema and parser, HTML escaping, inline marks, block and section renderers, the page frame (cover, running header and footer, watermark, page numbers), CSS from the brand colours, fonts, asset tokens, slot markers, sample data for previews.
- `server/src/pdf/` rewritten: `PdfService.renderSalesDocument` builds HTML through `document-html` and prints it with one shared Chromium (`ChromiumPool`); `PdfService.checkImage`. The pdfkit renderer is removed (5.10).
- `server/src/branding/` (new): `BrandImage` upload, byte checks, list, stream, delete-if-unused, data for rendering. The company logo moves onto it (same routes and responses).
- `server/src/quotation-templates/` (new): CRUD, duplicate, archive and unarchive, make default, options for pickers, PDF preview with sample data, the two standard templates, the snapshot builder.
- Quotations: choose a template on create, snapshot, per-quotation overrides (service title, contract period, introduction, scope, terms), change template on a draft, snapshot of seller, client and logo at send, stored HTML next to the stored PDF, the configurable number pattern.
- Settings: `QUOTATIONS` setting gains the number pattern, minimum digits, restart rule and a "next number" control and loses the default terms; `COMPANY_PROFILE` gains up to two extra phone numbers; `COMPANY_BRANDING` points at a `BrandImage`.
- Seeds: the two standard templates for every company (idempotent), with the text of the firm's two Word quotations (section 3).
- Client: `quotationTemplatesApi.ts`, `brandImagesApi.ts`, Settings > Quotation templates (list and editor), the block editor and viewer, template picker on create, change template, the document fields in the quotation editor, numbering fields, extra phones.

**Out**

- Everything of 19b: the public quotation link and page, e-signature, signed-copy upload, the payment link. 19a renders the signature block as blank lines for a wet signature and leaves the `signature` and `pay-now` slots empty (5.13).
- A QR code generated per quotation (for example linking to the 19b page). In 19a the QR is an uploaded image; generating one needs a QR library that is not approved (19b decides).
- Proforma templates (20 reuses the renderer and may reuse templates; 20 decides).
- Per-quotation switching of sections on or off, editing sections other than introduction, scope and terms, per-quotation images or colours.
- Arabic text and right-to-left layout (Noto Sans has no Arabic), image resizing or compression on the server, WebP or SVG images, links inside the PDF.
- Converting sent quotations made before 19a: they keep their stored pdfkit PDF and have no snapshot.
- A rich-text editor library or an HTML sanitiser library (not needed, 5.3).

## 3. Prisma changes

```prisma
// AuditEntity: add QUOTATION_TEMPLATE, BRAND_IMAGE

enum BrandImageKind {
  LOGO          // the company logo, managed only through /settings/company/logo
  COVER
  WATERMARK
  CLIENT_LOGOS
  FOOTER_STRIP
  QR_CODE
}

enum QuotationPricingStyle {
  SIMPLE    // # · Service · Qty · Amount; Gross total, Discount (when any), VAT n%, Total amount
  DETAILED  // the plan 19 columns: qty, unit price, discount, net, VAT, total
}

// An uploaded image. Immutable: replacing an image creates a new row. A row is
// deleted only when nothing uses it (FKs are Restrict).
model BrandImage {
  id          String         @id @default(uuid()) @db.Uuid
  companyId   String         @db.Uuid
  kind        BrandImageKind
  storageKey  String         @unique
  contentType String         // image/png | image/jpeg (CHECK)
  byteSize    Int
  width       Int
  height      Int
  sha256      String         @db.Char(64)
  // Display name for the library, from the sanitised file name; never logged.
  name        String
  createdById String?        @db.Uuid // null for the logo moved by the migration
  createdAt   DateTime       @default(now()) @db.Timestamptz(3)

  company   Company   @relation(fields: [companyId], references: [id], onDelete: Restrict)
  createdBy User?     @relation("BrandImageCreator", fields: [createdById], references: [id], onDelete: Restrict)
  coverOf        QuotationTemplate[] @relation("TemplateCover")
  watermarkOf    QuotationTemplate[] @relation("TemplateWatermark")
  clientLogosOf  QuotationTemplate[] @relation("TemplateClientLogos")
  footerStripOf  QuotationTemplate[] @relation("TemplateFooterStrip")
  qrCodeOf       QuotationTemplate[] @relation("TemplateQrCode")
  quotationUses  QuotationImage[]

  @@index([companyId, kind, createdAt])
  @@index([createdById])
}

model QuotationTemplate {
  id                 String                @id @default(uuid()) @db.Uuid
  companyId          String                @db.Uuid
  name               String
  normalizedName     String                // lower(collapsed name)
  description        String?
  isDefault          Boolean               @default(false)
  // Replaces the QUOTATIONS prefix in {PREFIX} for quotations made from this template ("VAT").
  numberPrefix       String?
  primaryColor       String                @db.Char(7) // "#1E9E4F", upper case
  accentColor        String                @db.Char(7)
  pricingStyle       QuotationPricingStyle @default(SIMPLE)
  // TemplateContent (4.3), checked by parseTemplateContent; at most 90 000 bytes as JSON text.
  content            Json
  coverImageId       String?               @db.Uuid
  watermarkImageId   String?               @db.Uuid
  clientLogosImageId String?               @db.Uuid
  footerStripImageId String?               @db.Uuid
  qrCodeImageId      String?               @db.Uuid
  archivedAt         DateTime?             @db.Timestamptz(3)
  createdById        String?               @db.Uuid // null for seeded templates
  createdAt          DateTime              @default(now()) @db.Timestamptz(3)
  updatedAt          DateTime              @updatedAt @db.Timestamptz(3)

  company     Company     @relation(fields: [companyId], references: [id], onDelete: Restrict)
  createdBy   User?       @relation("QuotationTemplateCreator", fields: [createdById], references: [id], onDelete: Restrict)
  coverImage       BrandImage? @relation("TemplateCover", fields: [coverImageId], references: [id], onDelete: Restrict)
  watermarkImage   BrandImage? @relation("TemplateWatermark", fields: [watermarkImageId], references: [id], onDelete: Restrict)
  clientLogosImage BrandImage? @relation("TemplateClientLogos", fields: [clientLogosImageId], references: [id], onDelete: Restrict)
  footerStripImage BrandImage? @relation("TemplateFooterStrip", fields: [footerStripImageId], references: [id], onDelete: Restrict)
  qrCodeImage      BrandImage? @relation("TemplateQrCode", fields: [qrCodeImageId], references: [id], onDelete: Restrict)
  quotations  Quotation[]

  @@unique([companyId, normalizedName])
  @@index([companyId, archivedAt])
  @@index([coverImageId])
  @@index([watermarkImageId])
  @@index([clientLogosImageId])
  @@index([footerStripImageId])
  @@index([qrCodeImageId])
  @@index([createdById])
}

// The images a quotation version uses, one per slot. Frozen with the quotation (trigger).
model QuotationImage {
  quotationId  String         @db.Uuid
  slot         BrandImageKind
  brandImageId String         @db.Uuid
  companyId    String         @db.Uuid

  quotation  Quotation  @relation(fields: [quotationId], references: [id], onDelete: Cascade) // only drafts are deleted
  brandImage BrandImage @relation(fields: [brandImageId], references: [id], onDelete: Restrict)
  company    Company    @relation(fields: [companyId], references: [id], onDelete: Restrict)

  @@id([quotationId, slot])
  @@index([brandImageId])
  @@index([companyId])
}

// Quotation gains:
//   templateId     String?  @db.Uuid   + relation QuotationTemplate? onDelete: Restrict (templates are never deleted)
//   content        Json?    // QuotationContent (4.3). Null only on versions sent before 19a.
//   htmlStorageKey String?  @unique    // the stored HTML of a version sent after 19a
//   images         QuotationImage[]
//   @@index([templateId])
// Company and User gain the back-relations.
```

**Migrations** (hand-written SQL, applied with `migrate deploy`; never `migrate reset` or `db push`):

1. `20261219120000_add_quotation_templates`: the two enums; `ALTER TYPE "AuditEntity" ADD VALUE 'QUOTATION_TEMPLATE'`, `'BRAND_IMAGE'` (not used in this migration); the three tables, FKs and indexes; the `Quotation` columns; the raw SQL below.
2. `20261219120100_move_logo_and_convert_drafts`: moves the logo and converts existing drafts (below), then adds `Quotation_content_draft`.

Raw SQL (migration 1):

```sql
ALTER TABLE "BrandImage"
  ADD CONSTRAINT "BrandImage_content_type" CHECK ("contentType" IN ('image/png', 'image/jpeg')),
  ADD CONSTRAINT "BrandImage_size" CHECK ("byteSize" BETWEEN 1 AND 5242880),
  ADD CONSTRAINT "BrandImage_dimensions" CHECK ("width" BETWEEN 1 AND 6000 AND "height" BETWEEN 1 AND 6000),
  ADD CONSTRAINT "BrandImage_sha256" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "BrandImage_name" CHECK (btrim("name") <> '' AND char_length("name") <= 120);

ALTER TABLE "QuotationTemplate"
  ADD CONSTRAINT "QuotationTemplate_name" CHECK (btrim("name") <> '' AND char_length("name") <= 100),
  ADD CONSTRAINT "QuotationTemplate_description" CHECK ("description" IS NULL OR char_length("description") <= 300),
  ADD CONSTRAINT "QuotationTemplate_prefix" CHECK ("numberPrefix" IS NULL OR "numberPrefix" ~ '^[A-Z0-9]{1,10}$'),
  ADD CONSTRAINT "QuotationTemplate_colors" CHECK ("primaryColor" ~ '^#[0-9A-F]{6}$' AND "accentColor" ~ '^#[0-9A-F]{6}$'),
  ADD CONSTRAINT "QuotationTemplate_default_active" CHECK (NOT ("isDefault" AND "archivedAt" IS NOT NULL)),
  ADD CONSTRAINT "QuotationTemplate_content" CHECK (
    jsonb_typeof("content") = 'object' AND jsonb_typeof("content"->'sections') = 'array'
    AND octet_length("content"::text) <= 90000);
CREATE UNIQUE INDEX "QuotationTemplate_one_default" ON "QuotationTemplate"("companyId") WHERE "isDefault";

ALTER TABLE "Quotation"
  ADD CONSTRAINT "Quotation_content_shape" CHECK (
    "content" IS NULL OR (jsonb_typeof("content") = 'object' AND octet_length("content"::text) <= 120000)),
  ADD CONSTRAINT "Quotation_content_or_terms" CHECK ("content" IS NULL OR "terms" IS NULL),
  ADD CONSTRAINT "Quotation_html" CHECK (
    "htmlStorageKey" IS NULL OR ("status" <> 'DRAFT' AND "content" IS NOT NULL));

-- Numbers may now contain "/" and "." and be up to 40 characters (VAT/2026/12/203).
ALTER TABLE "Quotation" DROP CONSTRAINT "Quotation_number",
  ADD CONSTRAINT "Quotation_number" CHECK ("number" ~ '^[A-Z0-9][A-Z0-9/.-]{0,39}$');
-- Counters per year ("2026"), per month ("2026-12") or never reset ("").
ALTER TABLE "NumberSequence" DROP CONSTRAINT "NumberSequence_period",
  ADD CONSTRAINT "NumberSequence_period" CHECK ("period" = '' OR "period" ~ '^[0-9]{4}(-(0[1-9]|1[0-2]))?$');
```

Trigger changes (migration 1, `CREATE OR REPLACE`):

- `quotation_frozen`: the column list of a non-draft row gains `"templateId"`, `"content"` and `"htmlStorageKey"`. `htmlStorageKey` and `pdfStorageKey` are therefore set only in the `DRAFT` → `SENT` update, as `pdfStorageKey` already is. All other rules stay.
- New `quotation_image_frozen` on `QuotationImage` `BEFORE INSERT OR UPDATE OR DELETE`, the same shape as `quotation_item_frozen` (old and new parent checked; a parent being deleted passes).
- `db-schema` checks with a rolled-back run: changing `content`, `templateId` or `htmlStorageKey` on a sent row, and inserting, changing or deleting a `QuotationImage` of a sent row are each refused; deleting a draft cascades its images.

Migration 2:

- **Logo.** For each `Setting` with key `COMPANY_BRANDING` whose `value->'logo'` is an object: insert a `BrandImage` (`kind = 'LOGO'`, `storageKey`, `contentType`, `byteSize`, `width`, `height` from the JSON, `createdAt` from `uploadedAt`, `name = 'Logo'`, `createdById = NULL`, `sha256` = `'0' x 64`, a placeholder for the migrated row only, documented in a SQL comment), then rewrite the value to `{"logo": {"imageId": "<new id>"}}`. Rows with `"logo": null` stay as they are.
- **Drafts.** Every `Quotation` with `status = 'DRAFT'` gets a classic `content` built with `jsonb_build_object` (template `null`, name "Classic", colours `#1E9E4F` / `#0B3D5C`, pricing `DETAILED`, sections: one `PRICING` and one `TERMS` whose blocks are one paragraph with the old `terms` text, or none), and `terms = NULL`. Non-draft rows are not touched (the trigger would refuse it, and their PDF is stored).
- Then `ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_content_draft" CHECK ("content" IS NOT NULL OR "status" <> 'DRAFT')`.

`migrate diff` afterwards shows only the known raw objects (checks, partial unique indexes, triggers).

**Settings (no migration, parsers change)**

- `QUOTATIONS`: `{ prefix, numberPattern, sequenceDigits, resetEvery, validityDays, emailSubject, emailMessage }`. New defaults keep today's numbers: `numberPattern = "{PREFIX}-{YYYY}-{SEQ}"`, `sequenceDigits = 4`, `resetEvery = "YEAR"`. The parser accepts the old shape (no pattern fields, with `terms`) and fills the defaults; `terms` is read only by the seed (below) and dropped on the next save.
- `COMPANY_PROFILE`: gains `additionalPhones: string[]` (at most 2, E.164); missing means `[]`.
- `COMPANY_BRANDING`: `{ logo: { imageId: string } | null }`. The old shape no longer parses (the migration rewrote it).

**Seed** (`server/prisma/seed/quotation-templates.ts`, called from `runSeed` per company, idempotent): when the company has no `QuotationTemplate`, insert the two standard templates exported by `server/src/quotation-templates/standard-templates.ts` (developer decision 2, 2026-12-19: the content comes from the firm's two real Word quotations): "Accounting, VAT and Corporate Tax" (`isDefault`, prefix `VAT`) and "AML Compliance" (prefix `VAT`, as on the firm's AML quotation `VAT/2026/12/203`). If the company's `QUOTATIONS` setting still holds `terms`, that text is added as a last paragraph of the default template's Terms section. **No images are seeded**: the firm uploads the cover photos, watermark, client logos, brand strip and QR code in Settings. `seed-dev-quotations.ts` is updated so its drafts carry `templateId` and `content` (built with the same snapshot function the service uses) and satisfy `Quotation_content_draft`. `ensureDefault` (5.2) inserts the same two templates.

**Standard template content (exact).** Below is the `TemplateContent` of each template as `standard-templates.ts` must export it. Section `id`s are not shown: the seed and `ensureDefault` give every section a new `randomUUID()`. Every section has `"packageIds": []` unless shown. Editing done on the Word text:

- Fixed: "Filling" to "Filing", "Compliances" to "Compliance", "Client have to provide" to "The client has to provide", "upto" to "up to", "Vista Corporate Group" to "Vista Global Corporate Group", "Centre/Center" to "Centre", and the trailing ":-" and "-:" after headings.
- Client-specific values replaced: client names, city, date and reference come from the quotation (cover); the contract months become `{contractPeriod}`; "[70]" becomes plain 70 (editable per quotation in Scope); "DNFBPs such as real estate brokers" becomes "DNFBPs (designated non-financial businesses and professions) such as yours"; "red flag indicators specific to real estate" becomes "… specific to your industry".
- Not included: the client-logo names (an uploaded image in the Clients section) and the "Costing and Structure" figures (they are the quotation's own lines and server totals).
- The About us text is the accounting version for both templates (it lists Vista Properties, which the AML file left out; the firm can remove it in Settings).
- Sections with an empty `title` (`""`) print no heading, as in the Word files (4.3, 5.3).

`ABOUT` (identical in both templates):

```json
{ "kind": "ABOUT", "enabled": true, "title": "", "newPage": true, "blocks": [
  { "type": "paragraph", "text": "The UAE's vibrant economy is ripe with possibilities, and **Vista Global Corporate Group** is your key to unlocking them. We go beyond just providing services; we're your strategic partner, dedicated to architecting your success story." },
  { "type": "paragraph", "text": "We understand the complexities of establishing and growing a business in the UAE. That's why **Vista Global Corporate Group** offers comprehensive solutions tailored to your needs." },
  { "type": "paragraph", "text": "Our verticals are as diverse as they are integral to our mission. Each vertical is thoughtfully designed to address a specific aspect of your business journey, ensuring comprehensive support that aligns with your goals." },
  { "type": "labelled", "items": [
    { "label": "Vista Accounting and Taxation", "text": "Expert solutions for your accounting, tax and compliance requirements, designed to support and drive your business growth." },
    { "label": "Vista Properties", "text": "Your partner in navigating the Dubai real estate market with personalised and expert guidance for every need." },
    { "label": "Vista Business Setup", "text": "Expert guidance for your Dubai business setup, covering everything from licensing and company registration to visa services and more." },
    { "label": "V Club", "text": "Connect with like-minded professionals at our weekly networking sessions and build valuable relationships." },
    { "label": "Vista Tours", "text": "The world's first global business tour service, delivering exclusive insights into Dubai's business landscape." },
    { "label": "Vista Business Centre", "text": "Modern, flexible workspaces with state-of-the-art amenities, bringing business ideas to life." },
    { "label": "Vista HR Consultancy", "text": "Helping you build, manage, and retain top talent with tailored recruitment and workforce solutions." },
    { "label": "Vista Cafeteria", "text": "Offering a comfortable and vibrant space for employees and visitors, serving fresh, healthy meals and snacks to fuel productivity." },
    { "label": "The Vista Show", "text": "A thought-provoking podcast that brings insights from industry leaders across business, real estate, lifestyle, and market trends, keeping you informed and inspired." }
  ] },
  { "type": "paragraph", "text": "At **Vista Global Corporate Group**, we're not just a service provider – we're a trusted advisor and committed partner. We'll work alongside our reputable clients, bringing their vision to life with exceptional service and a relentless pursuit of success." }
] }
```

**Template 1: "Accounting, VAT and Corporate Tax"** (default, `numberPrefix: "VAT"`, `pricingStyle: "SIMPLE"`, description "Accounting and bookkeeping, VAT registration and filing, corporate tax registration and filing"):

```json
{
  "schema": 1,
  "cover": { "submittedToLabel": "Submitted to", "serviceLabel": "Service :-" },
  "defaults": {
    "serviceTitle": "Accounting and Bookkeeping, Tax Compliance (VAT Registration, Corporate Tax Registration, VAT Filing, Corporate Tax Filing)",
    "contractPeriod": "12 months"
  },
  "sections": [
    { "kind": "COVER", "enabled": true, "title": null, "newPage": false, "blocks": [] },
    { "kind": "INTRO", "enabled": false, "title": null, "newPage": false, "blocks": [] },
    "ABOUT (above)",
    { "kind": "CLIENTS", "enabled": true, "title": "Our Existing Clients", "newPage": true, "blocks": [] },
    { "kind": "SCOPE", "enabled": true, "title": "Scope of Services", "newPage": false, "blocks": [
      { "type": "heading", "level": 2, "text": "1. Accounting & Bookkeeping" },
      { "type": "heading", "level": 3, "text": "1.1 Bookkeeping" },
      { "type": "bullets", "items": [
        "Record day-to-day financial transactions.",
        "Maintain and update the general ledger and subsidiary ledgers.",
        "Classify income and expenses accurately using accounting software (e.g., QuickBooks, Zoho Books, Xero, Tally, etc.).",
        "**Monthly Transaction Limit:** Services are provided for up to 70 transactions per month. Any transactions beyond this limit may incur additional charges."
      ] },
      { "type": "heading", "level": 3, "text": "1.2 Bank and Petty Cash Reconciliation" },
      { "type": "bullets", "items": [
        "Reconcile all bank accounts and petty cash balances on a monthly basis to ensure accuracy and integrity of financial records."
      ] },
      { "type": "heading", "level": 3, "text": "1.3 Quarterly Financial Reporting" },
      { "type": "paragraph", "text": "Provide the following financial reports on a quarterly basis:" },
      { "type": "bullets", "items": [
        "Profit & Loss Statement", "Balance Sheet", "Trial Balance", "Cash Flow Summary", "Receivables and Payables Report"
      ] },
      { "type": "pageBreak" },
      { "type": "heading", "level": 2, "text": "2. VAT Compliance Services" },
      { "type": "paragraph", "text": "The Service Provider shall ensure the client's compliance with applicable VAT laws and regulations in the UAE:" },
      { "type": "heading", "level": 3, "text": "2.1 VAT Registration" },
      { "type": "bullets", "items": [
        "Assess the client's eligibility and obligation for VAT registration.",
        "Prepare and submit the VAT registration application to the Federal Tax Authority (FTA).",
        "Provide guidance on the appropriate type of registration (mandatory, voluntary, or group registration)."
      ] },
      { "type": "heading", "level": 3, "text": "2.2 VAT Return Preparation & Filing" },
      { "type": "bullets", "items": [
        "Collect and review VAT-related financial data and documentation on a quarterly basis.",
        "Prepare VAT returns in compliance with current VAT laws and regulations.",
        "File VAT returns through the client's FTA portal within the prescribed deadlines."
      ] },
      { "type": "heading", "level": 3, "text": "2.3 VAT Advisory & Support" },
      { "type": "bullets", "items": [
        "Respond to routine VAT-related inquiries and provide general advisory support.",
        "Advise on VAT treatment for specific transactions (e.g., exempt supplies, zero-rated sales)."
      ] },
      { "type": "heading", "level": 2, "text": "3. Corporate Tax Filing Services" },
      { "type": "paragraph", "text": "The Service Provider shall assist the client in fulfilling corporate tax obligations under the UAE Corporate Tax Law:" },
      { "type": "bullets", "items": [
        "Prepare and file the annual corporate tax return for one financial year.",
        "Ensure compliance with applicable tax regulations, deadlines, and documentation requirements.",
        "Coordinate with the client to gather necessary financial records and supporting information."
      ] }
    ] },
    { "kind": "RESPONSIBILITIES", "enabled": true, "title": "Client Responsibilities", "newPage": true, "blocks": [
      { "type": "paragraph", "text": "The client shall provide all required documentation necessary for the corporate tax filing, including but not limited to:" },
      { "type": "bullets", "items": [
        "Valid Trade License",
        "Memorandum of Association (MOA)",
        "Invoices related to sales and/or purchases, if available",
        "Passport and Emirates ID (PDF)",
        "The client has to provide us with a bank statement at the end or beginning of every month, with a proper breakdown in Excel format, as otherwise we cannot tell where each payment comes from or goes to."
      ] },
      { "type": "heading", "level": 2, "text": "Scope of Work – Audit Report" },
      { "type": "paragraph", "text": "**If required, the audit report will be quoted separately, depending on company revenue.**" },
      { "type": "paragraph", "text": "To initiate and complete the audit report, the following documents will be required based on the client's financial records status:" },
      { "type": "heading", "level": 3, "text": "If Financials Are Ready" },
      { "type": "paragraph", "text": "The client will provide:" },
      { "type": "bullets", "items": [
        "Trade License", "Memorandum of Association (MOA)", "Passport and Emirates ID of the shareholders",
        "Corporate Tax Registration Certificate", "Trial Balance", "Balance Sheet", "Profit & Loss Statement"
      ] },
      { "type": "heading", "level": 3, "text": "If Financials Are Not Ready" },
      { "type": "paragraph", "text": "The client is requested to provide the necessary data for us to prepare the financials. The required documents include:" },
      { "type": "bullets", "items": [
        "Bank statements for the relevant financial year (January to December)",
        "Sales invoices for that year",
        "Purchase invoices (if any)"
      ] },
      { "type": "paragraph", "text": "Once the above documents are received, we will proceed with preparing the financials (if needed) and then issue the audit report accordingly." }
    ] },
    { "kind": "TERMS", "enabled": true, "title": "Proposed Terms and Conditions", "newPage": false, "blocks": [
      { "type": "heading", "level": 3, "text": "1. Contract Period" },
      { "type": "bullets", "items": [ "The contract will be for {contractPeriod}." ] },
      { "type": "heading", "level": 3, "text": "2. Payment Terms" },
      { "type": "bullets", "items": [
        "The client shall make payments on a 6-monthly basis. An additional **AED 200 discount** will be offered if the full amount is paid upfront."
      ] }
    ] },
    { "kind": "PRICING", "enabled": true, "title": "Costing and Structure", "newPage": false, "blocks": [] },
    { "kind": "PACKAGES", "enabled": false, "title": null, "newPage": false, "blocks": [], "packageIds": [] },
    { "kind": "SIGNATURE", "enabled": false, "title": null, "newPage": false, "blocks": [] }
  ]
}
```

**Template 2: "AML Compliance"** (`numberPrefix: "VAT"`, `pricingStyle: "SIMPLE"`, description "AML/CFT compliance: risk assessment, policies, screening, KYC and goAML filing"):

```json
{
  "schema": 1,
  "cover": { "submittedToLabel": "Submitted to", "serviceLabel": "Service :-" },
  "defaults": { "serviceTitle": "AML Compliance", "contractPeriod": "12 months" },
  "sections": [
    { "kind": "COVER", "enabled": true, "title": null, "newPage": false, "blocks": [] },
    { "kind": "INTRO", "enabled": false, "title": null, "newPage": false, "blocks": [] },
    "ABOUT (above)",
    { "kind": "CLIENTS", "enabled": true, "title": "Our Existing Clients", "newPage": true, "blocks": [] },
    { "kind": "SCOPE", "enabled": true, "title": "AML Compliance", "newPage": false, "blocks": [
      { "type": "paragraph", "text": "At **Vista Global Corporate Group**, we understand that compliance is more than a legal requirement – it is a critical pillar of trust, reputation, and sustainable growth. With regulators across the UAE placing increasing emphasis on AML and CFT obligations, businesses like yours are under closer scrutiny than ever before." },
      { "type": "paragraph", "text": "By partnering with us, you not only safeguard your company against regulatory penalties and reputational damage, but also enhance your ability to attract investors, clients, and international partners who value transparency and integrity." },
      { "type": "paragraph", "text": "Our AML compliance services are designed to be practical, business-friendly, and tailored to your operations, ensuring that you remain fully compliant while focusing on what you do best – growing your core business." },
      { "type": "paragraph", "text": "In today's fast-evolving regulatory landscape, businesses that demonstrate strong compliance frameworks are seen as credible, trustworthy, and globally competitive. Our approach ensures that AML compliance is not just a box-ticking exercise, but a value-adding tool that protects your business from financial crime risks and strengthens your market reputation." },
      { "type": "paragraph", "text": "With the UAE's commitment to meeting FATF international standards, regulators are increasingly focused on DNFBPs (designated non-financial businesses and professions) such as yours. Our services give you the peace of mind that your business is always one step ahead. We combine local regulatory knowledge with global best practices, ensuring that your company's compliance framework is both legally sound and operationally practical." },
      { "type": "paragraph", "text": "Choosing us as your compliance partner means gaining access to a dedicated team of specialists who provide continuous support, regular updates, and hands-on guidance tailored to your industry." },
      { "type": "pageBreak" },
      { "type": "heading", "level": 2, "text": "Basic Service We Propose" },
      { "type": "table", "columns": ["Services We Offer"], "numbered": true, "rows": [
        ["Ensuring Economic Register/EOCN classification."],
        ["Preparation of a **Risk Assessment** in line with **Federal AML Law**, covering customer, product/service, geographic, and delivery channel risks specific to the Ministry."],
        ["**Sanctions List Screening (UNSCR & UAE Local List)**\na) Subscription and ongoing monitoring of:\n• UN Security Council Consolidated List\n• UAE Local Terrorist List\nb) Guidance on integrating other relevant lists (e.g., OFAC, EU, UK) as per MOE requirements."],
        ["**Drafting of AML/CFT/Sanctions Policies and Procedures**\na) Tailored AML/CFT manual to reflect:\n• **UAE Federal AML Law**\n• **FIU and MOE requirements**"],
        ["**KYC and Customer Due Diligence (CDD)/Enhanced Due Diligence (EDD) Procedures**\n• Development of risk-based KYC forms and processes.\n• Enhanced Due Diligence procedures for high-risk clients, PEPs and complex structures."],
        ["**Ongoing Transaction Monitoring Framework**\n• Preparation of monitoring tools and procedures aligned with MOE inspection expectations.\n• Integration of **red flag indicators** specific to your industry."],
        ["Assistance in sourcing or subscribing to a **reliable sanctions & PEP screening software**.\nIntegration of **UN, UAE Local List, and global watchlists** into the system."],
        ["**Filing goAML Reports**\n• Drafting and filing **Suspicious Transaction Reports (STRs)** and **Suspicious Activity Reports (SARs)** through the goAML portal.\nUp to **10 filings per year** included."]
      ] }
    ] },
    { "kind": "TERMS", "enabled": true, "title": "Proposed Terms and Conditions", "newPage": false, "blocks": [
      { "type": "heading", "level": 3, "text": "Packages for the Plans" },
      { "type": "table", "columns": ["Plan", "Annual"], "numbered": false, "rows": [
        ["AML Annual Package (includes the scope of work described above), up to 100 clients", "AED 7,000 (plus VAT)"],
        ["Screening software (approximate)", "AED 1,300 (plus VAT)"]
      ] }
    ] },
    { "kind": "PRICING", "enabled": true, "title": "Costing and Structure", "newPage": false, "blocks": [] },
    { "kind": "RESPONSIBILITIES", "enabled": false, "title": "Client Responsibilities", "newPage": false, "blocks": [] },
    { "kind": "PACKAGES", "enabled": false, "title": null, "newPage": false, "blocks": [], "packageIds": [] },
    { "kind": "SIGNATURE", "enabled": false, "title": null, "newPage": false, "blocks": [] }
  ]
}
```

Notes on this content:

- `"ABOUT (above)"` stands for the `ABOUT` section object above; it is not literal JSON.
- The AML plan prices ("AED 7,000", "AED 1,300") and the accounting "AED 200 discount" are **printed text**, copied from the Word files so the firm keeps its wording. They are not totals and are never added up; the quotation's own lines and server totals in Costing and Structure are what the client is charged. The firm edits these texts per quotation (terms) or in the template.
- The AML Word file had no costing table. The Pricing section is still on (every quotation shows its prices, 5.3); the firm can move it or retitle it.
- Both templates fit well within the limits of 5.3: the largest table cell (AML row 3) is under 300 characters, and each template's content is under 20 kB as JSON.
- `standard-templates.spec.ts` (section 7) checks that both parse with `parseTemplateContent`, stay under the limits and contain neither "Belhaus" nor "KLEOM".

**Brand colours of the standard templates** (sampled by eye from the two PDFs; the firm can correct them in Settings): primary `#1E9E4F` (the green of the "Submitted to" label, the table headers and the swoosh) and accent `#0B3D5C` (the navy at the dark end of the swoosh and the brand strip). The swoosh is drawn as a gradient from primary to accent, which also gives the teal in between (about `#0F6B70` in the PDFs), so no third colour is needed. The AML file's olive table header (`#76923C`) is a Word theme colour and is replaced by the primary green, so both templates look the same.

**Footer contact details → Settings > Company** (`COMPANY_PROFILE`). They all fit the existing profile fields plus the new `additionalPhones`. They are **not seeded** (they are the firm's own data, entered once by the Super Admin, manual test step 0):

| Footer on the Word files | Field | Value to enter |
| --- | --- | --- |
| Company (from the logo) | `legalName` | Vista Financials Accounting and Taxation FZC |
| +971 4 770 0786 (landline icon) | `phone` | +97147700786 (stored E.164; printed "+971 4 770 0786") |
| +971 58 106 4261 (mobile icon) | `additionalPhones[0]` | +971581064261 (printed "+971 58 106 4261") |
| tax@TheVistaCorp.com | `email` | tax@TheVistaCorp.com |
| www.TheVistaCorp.com | `website` | www.TheVistaCorp.com |
| 2001 - 2007, 20th Floor, The Exchange Tower, Business Bay, Dubai. P.O. Box 71706. | `addressLines` | "2001 - 2007, 20th Floor, The Exchange Tower", "Business Bay, Dubai", "P.O. Box 71706" |

The footer prints phones in international format with google-libphonenumber (already approved), the address lines joined with ", ", and small phone, mobile, email, web and pin icons drawn as inline SVG by our own code in the accent colour. The TRN is not printed in the footer (the Word files do not show it).

No role changes: `QUOTATIONS` rows already cover `view`, `create`, `edit` and `configure`.

## 4. API contract

Ids are v4 UUIDs, lower-cased. Fixed paths come before `:id`. Lists return `{ items, total, page, limit }`. `If-Match` carries the quoted `updatedAt` as on quotations: missing gives 428 "Reload and try again", different gives 412 "This template was just changed. Reload and try again" (or the quotation message on quotation routes).

### 4.1 Routes

Module `quotation-templates/` (`QuotationTemplatesController`):

| Route | Permission | Request | `data` |
| --- | --- | --- | --- |
| `GET /quotation-templates` | `QUOTATIONS`, configure | `ListQuotationTemplatesDto` | `Paginated<QuotationTemplateListItem>` |
| `GET /quotation-templates/options` | `QUOTATIONS`, create | none | `QuotationTemplateOption[]` (active only, default first, then name; at most 50) |
| `POST /quotation-templates/preview` (200) | `QUOTATIONS`, configure | `PreviewQuotationTemplateDto` | `application/pdf` (not enveloped), `Content-Disposition: inline; filename="template-preview.pdf"`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` |
| `POST /quotation-templates` (201) | `QUOTATIONS`, configure | `CreateQuotationTemplateDto` | `QuotationTemplateDetail` (standard content, no images) |
| `GET /quotation-templates/:id` | `QUOTATIONS`, configure | none | `QuotationTemplateDetail` |
| `PATCH /quotation-templates/:id` | `QUOTATIONS`, configure | `UpdateQuotationTemplateDto`, `If-Match` required | `QuotationTemplateDetail` |
| `POST /quotation-templates/:id/duplicate` (201) | `QUOTATIONS`, configure | `DuplicateQuotationTemplateDto` | `QuotationTemplateDetail` (the copy, not default) |
| `POST /quotation-templates/:id/make-default` (200) | `QUOTATIONS`, configure | `EmptyBodyDto` | `QuotationTemplateDetail` |
| `POST /quotation-templates/:id/archive` (200) | `QUOTATIONS`, configure | `EmptyBodyDto` | `QuotationTemplateDetail` |
| `POST /quotation-templates/:id/unarchive` (200) | `QUOTATIONS`, configure | `EmptyBodyDto` | `QuotationTemplateDetail` |

Module `branding/` (`BrandImagesController`):

| Route | Permission | Request | `data` |
| --- | --- | --- | --- |
| `GET /brand-images` | `QUOTATIONS`, configure | `ListBrandImagesDto` | `Paginated<BrandImageItem>` (never `LOGO`) |
| `POST /brand-images` (201) | `QUOTATIONS`, configure | query `UploadBrandImageQueryDto`; `multipart/form-data`, one part `file` | `BrandImageItem` |
| `GET /brand-images/:id/content` | `QUOTATIONS`, configure | none | image stream (not enveloped), stored `Content-Type`, `Cache-Control: private, max-age=86400, immutable`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`; `LOGO` rows give 404 |
| `DELETE /brand-images/:id` (200) | `QUOTATIONS`, configure | `EmptyBodyDto` | `{ id: string }` |

Changed routes:

| Route | Change |
| --- | --- |
| `POST /deals/:dealId/quotations` | Body `CreateQuotationDto` (was `EmptyBodyDto`) |
| `PUT /quotations/:id/template` (new, 200) | `QUOTATIONS`, edit; `ApplyQuotationTemplateDto`; `If-Match` required; `QuotationDetail`. Draft only |
| `PATCH /quotations/:id` | `UpdateQuotationDto` gains the document fields; `terms` becomes blocks (4.2) |
| `GET /quotations/:id` | `QuotationDetail` gains `document` (4.3) |
| `GET /quotations/:id/pdf` | Unchanged route; the filename replaces `/` with `-` (`VAT-2026-12-203-v1.pdf`); drafts render with Chromium; a busy or failed renderer gives 503 (4.4) |
| `GET`/`PUT /settings/quotations` | Numbering fields in, `terms` out (4.2) |
| `GET`/`PUT /settings/company` | `additionalPhones` |
| `PUT`/`DELETE`/`GET /settings/company/logo` | Same routes, permission (`SETTINGS`, configure), limits and responses as plan 19; the content is now a `BrandImage` (5.8) |

### 4.2 DTOs

| DTO | Field | Rules |
| --- | --- | --- |
| `ListQuotationTemplatesDto` | `page`, `limit` | as other lists; `limit` max 100, default 50 |
| | `search` | optional, `trimString`, `MaxLength(100)`, name contains (case-insensitive) |
| | `view` | optional, `IsIn(['ACTIVE', 'ARCHIVED'])`, default `ACTIVE` |
| | `sort` | optional, `IsIn` `name`, `-name`, `updatedAt`, `-updatedAt`; default: default template first, then `name` |
| `CreateQuotationTemplateDto` | `name` | `Transform(collapseSpaces)`, `Length(1, 100)` |
| | `description` | optional, `Transform(trimToNull)`, `MaxLength(300)` |
| `DuplicateQuotationTemplateDto` | `name` | as above |
| `UpdateQuotationTemplateDto` | `name`, `description` | optional, as above |
| | `numberPrefix` | optional, `Transform(upper, emptyToNull)`, `Matches(/^[A-Z0-9]{1,10}$/)`, "Use up to 10 letters or digits"; null clears (the Settings > Quotations prefix applies) |
| | `primaryColor`, `accentColor` | optional, `Transform(upper)`, `Matches(/^#[0-9A-F]{6}$/)`, "Enter a colour like #1E9E4F" |
| | `pricingStyle` | optional, `IsEnum(QuotationPricingStyle)` |
| | `content` | optional, `IsObject`, `IsTemplateContent()` (custom validator calling `parseTemplateContent`, 5.3; errors carry the path, for example `content.sections[3].blocks[2].items[0]`) |
| | `images` | optional `TemplateImagesDto`: `cover`, `watermark`, `clientLogos`, `footerStrip`, `qrCode`, each optional, `IsUUID('4')` or null (null clears) |
| `PreviewQuotationTemplateDto` | `templateId` | optional, `IsUUID('4')`; the template being edited, used only in the log line |
| | `numberPrefix`, `primaryColor`, `accentColor`, `pricingStyle`, `content`, `images` | the update rules, all required except `numberPrefix` |
| `ListBrandImagesDto` | `kind` | optional, `IsIn(['COVER', 'WATERMARK', 'CLIENT_LOGOS', 'FOOTER_STRIP', 'QR_CODE'])` |
| | `page`, `limit` | `limit` max 100, default 50; newest first |
| `UploadBrandImageQueryDto` | `kind` | required, same `IsIn` |
| Upload body | `file` | No class DTO (multipart): `FileInterceptor('file', BRAND_IMAGE_UPLOAD_OPTIONS)` with `fileSize: BRAND_IMAGE_MAX_BYTES_ANY + 1` (5 MB + 1), `files: 1`, `fields: 0`, `parts: 2`, wrapped in a too-large interceptor like `LogoTooLargeInterceptor`. Every check is in the service (5.7) |
| `CreateQuotationDto` | `templateId` | optional, `Transform(lowerCaseId)`, `IsUUID('4')`; absent: the default template |
| `ApplyQuotationTemplateDto` | `templateId` | required, `IsUUID('4')` |
| `UpdateQuotationDto` (added) | `serviceTitle` | optional, `Transform(collapseToNull)`, `MaxLength(200)`; null clears |
| | `contractPeriod` | optional, `Transform(collapseToNull)`, `MaxLength(200)`; null clears |
| | `intro`, `scope`, `terms` | optional, `IsArray`, `ArrayMaxSize(60)`, `IsTemplateBlocks()` (the block rules of 5.3). `terms` replaces plan 19's string field (breaking for the client, which changes with it) |
| `QuotationSettingsDto` | `terms` | removed (`forbidNonWhitelisted` refuses it) |
| | `numberPattern` | `Transform(trim, upper)`, `Length(3, 40)`, `IsNumberPattern()` (5.9) |
| | `sequenceDigits` | `IsInt`, `Min(1)`, `Max(6)` |
| | `resetEvery` | `IsIn(['YEAR', 'MONTH', 'NEVER'])` |
| | `nextSequence` | optional, `IsInt`, `Min(1)`, `Max(999999)`; sets the next counter value for the current period (5.9) |
| `CompanySettingsDto` | `additionalPhones` | optional, `IsArray`, `ArrayMaxSize(2)`, each E.164 through the phone normaliser; default `[]` |

Field checks in the service (400 with the field unless noted):

- `images.<slot>` not an image of this company, or of another kind: "Choose a cover photo from the library" (and the slot's name).
- `templateId` (create, apply) missing, another company's or archived: "Choose an active template".
- `intro`, `scope` or `terms` sent for a quotation whose snapshot has no such section switched on: "This quotation's template has no Terms section" (Introduction, Scope).
- `nextSequence` lower than the current next value of the period: "Numbers up to 203 are already used. Choose 204 or more".
- The pattern together with `resetEvery` breaks a rule of 5.9: the 5.9 message on `numberPattern`.

### 4.3 Types (mirrored in `client/src/types/index.ts`)

```ts
type BrandImageKind = "LOGO" | "COVER" | "WATERMARK" | "CLIENT_LOGOS" | "FOOTER_STRIP" | "QR_CODE";
type TemplateImageSlot = "cover" | "watermark" | "clientLogos" | "footerStrip" | "qrCode";

/** Text with **bold**, ==highlight== and {placeholder} marks; never HTML. */
type MarkedText = string;

type TemplateBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: MarkedText }
  | { type: "paragraph"; text: MarkedText }
  | { type: "bullets"; items: MarkedText[] }
  | { type: "numbered"; items: MarkedText[]; start: number }
  | { type: "labelled"; items: { label: string; text: MarkedText }[] }
  | { type: "table"; columns: string[]; rows: MarkedText[][]; numbered: boolean }
  | { type: "pageBreak" };

type SectionKind =
  | "COVER" | "INTRO" | "ABOUT" | "CLIENTS" | "SCOPE" | "PRICING"
  | "PACKAGES" | "TERMS" | "RESPONSIBILITIES" | "SIGNATURE" | "CUSTOM";

type TemplateSection = {
  id: string;                 // v4 uuid, stable inside the template (keys, overrides)
  kind: SectionKind;
  enabled: boolean;
  title: string | null;       // null: the kind's default title ("About us", "Costing and Structure", ...); "": no heading; COVER has none
  newPage: boolean;
  blocks: TemplateBlock[];
  packageIds: string[];       // PACKAGES only, else []
};

type TemplateContent = {
  schema: 1;
  cover: { submittedToLabel: string; serviceLabel: string };      // "Submitted to", "Service :-"
  defaults: { serviceTitle: string | null; contractPeriod: string | null };
  sections: TemplateSection[];
};

type BrandImageRef = {
  id: string; kind: BrandImageKind; name: string;
  contentType: "image/png" | "image/jpeg"; byteSize: number; width: number; height: number; createdAt: string;
};
type BrandImageItem = BrandImageRef & {
  usage: { templates: number; quotations: number };
  canDelete: boolean;         // usage is zero
};

type QuotationTemplateListItem = {
  id: string; name: string; description: string | null;
  isDefault: boolean; archived: boolean;
  primaryColor: string; accentColor: string;
  enabledSections: number;
  usage: { quotations: number };
  updatedAt: string;
};
type QuotationTemplateDetail = QuotationTemplateListItem & {
  numberPrefix: string | null;
  pricingStyle: "SIMPLE" | "DETAILED";
  content: TemplateContent;
  images: Record<TemplateImageSlot, BrandImageRef | null>;
  createdAt: string;
  actions: { archive: boolean; unarchive: boolean; makeDefault: boolean };
};
type QuotationTemplateOption = { id: string; name: string; description: string | null; isDefault: boolean };

/** Stored on Quotation.content (server only in full; the client gets QuotationDocument). */
type QuotationContent = {
  schema: 1;
  template: {
    id: string | null; name: string; numberPrefix: string | null;
    primaryColor: string; accentColor: string; pricingStyle: "SIMPLE" | "DETAILED";
    cover: TemplateContent["cover"];
  };
  fields: { serviceTitle: string | null; contractPeriod: string | null };
  // PACKAGES sections carry `packages`: name, tagline, lines, price for the quotation's interval and currency (or null)
  sections: (TemplateSection & { packages?: PackageSnapshot[] })[];
  // Written in send step A, read only for non-draft rendering (5.5).
  frozen: null | {
    seller: CompanyProfile & { additionalPhones: string[] };
    client: { name: string; city: string | null; country: string | null };
    issuedOn: string;         // YYYY-MM-DD, company calendar
  };
};

// QuotationDetail (plan 19) gains:
type QuotationDocument = {
  template: { id: string | null; name: string; archived: boolean };  // name "Classic" for converted drafts
  serviceTitle: string | null;
  contractPeriod: string | null;
  editable: { intro: boolean; scope: boolean; terms: boolean };       // the section exists and is switched on
  intro: TemplateBlock[] | null;
  scope: TemplateBlock[] | null;
  terms: TemplateBlock[] | null;
  sections: { kind: SectionKind; title: string; enabled: boolean }[];
};
// QuotationDetail.document: QuotationDocument | null   (null only for versions sent before 19a)
// QuotationDetail.terms: string | null stays, and is set only on those older versions.
// QuotationDetail.actions gains changeTemplate: boolean (same rule as edit).

// QuotationSettings (plan 19) loses `terms` and gains:
//   numberPattern: string; sequenceDigits: number; resetEvery: "YEAR" | "MONTH" | "NEVER";
//   nextSequence: number;        // the value the next quotation gets in the current period
//   nextNumber: string;          // preview with the settings prefix
// CompanySettings gains additionalPhones: string[].
```

### 4.4 Errors

| Case | Answer |
| --- | --- |
| No permission | 403, the standard message |
| Template missing or another company's | 404 "Template not found" |
| Image missing, another company's, or a `LOGO` on `/brand-images` | 404 "Image not found" |
| Template name taken (also P2002 on `(companyId, normalizedName)`) | 409 "A template with this name already exists" |
| Archive the default | 409 "Make another template the default first" |
| Make default or edit an archived template | 409 "Unarchive the template first" |
| More than `QUOTATION_TEMPLATES_MAX` (50) active templates | 409 "You can have up to 50 active templates. Archive one first" |
| Delete an image in use (also P2003) | 409 "This image is used by 2 templates and 5 quotations" |
| Image over its kind's limit (5.7) | 413 "The cover photo must be 5 MB or smaller" (per kind) |
| Image not PNG or JPEG by bytes, or extension mismatch | 400 on `file`, "Use a PNG or JPEG image" |
| Image too wide or tall, unreadable header, or Chromium cannot decode it | 400 on `file`, "This image can't be used. Save it as a standard PNG or JPEG, at most 5000 pixels wide" (per kind) |
| No file or an empty one | 400 on `file`, "Choose an image" |
| Image storage write failed | 500 "The image could not be saved. Try again" |
| Change template, or document fields, on a non-draft | 409 "Sent quotations can't be changed. Revise it instead" (plan 19) |
| Renderer busy (queue full or waited `PDF_QUEUE_WAIT_MS`) | 503 "PDFs are busy right now. Try again in a minute" |
| Renderer failed or timed out (send, mark sent, download, preview) | 503 "The PDF could not be made right now. Nothing was changed. Try again in a minute" |
| Rendered PDF over `QUOTATION_PDF_MAX_BYTES` (15 MB) on send | 422 "The PDF is larger than 15 MB. Use smaller images in the template" |
| Number already used after `QUOTATION_NUMBER_ATTEMPTS` (5) tries | 409 "The next quotation number is already used. Change the numbering in Settings > Quotations" |
| Second deadlock | 409 "This is being changed right now. Try again" |

All plan 19 errors keep their status and words.

## 5. Service rules

### 5.1 Pieces and where they live

| Piece | Module | Job |
| --- | --- | --- |
| `content.ts` (types, `parseTemplateContent`, `parseBlocks`) | `document-html/` | Pure. The single source of the content schema (5.3); used by templates, quotations and the seed |
| `escape.ts`, `marks.ts` | `document-html/` | `escapeHtml`; `renderMarks(text, placeholders)` (5.3) |
| `blocks.ts`, `sections.ts` | `document-html/` | Block and section HTML |
| `frame.ts`, `styles.ts`, `fonts.ts` | `document-html/` | Page frame, cover, running header and footer, watermark, page numbers, CSS from the brand colours, Noto Sans `@font-face` (5.4) |
| `assets.ts` | `document-html/` | Asset tokens and `inlineAssets(html, resolve)`; `fillSlots(html, slots)` (5.13) |
| `render-document.ts` | `document-html/` | `renderDocumentHtml(view: DocumentView): string`, the one entry; `DocumentView` extends plan 19's `SalesDocument` (`pdf.types.ts` moves its types here) with theme, images, fields, sections, client city and country, watermark text (`DRAFT`, `PREVIEW` or none) |
| `sample-view.ts` | `document-html/` | The sample client and lines for template previews |
| `format.ts` | `document-html/` | `pdf/pdf-format.ts` moved here unchanged |
| `ChromiumPool` | `pdf/` | One shared browser, concurrency limit, queue, timeouts, crash recovery (5.6) |
| `PdfService` | `pdf/` | `renderSalesDocument(view, assets): Promise<{ pdf: Buffer; html: string }>` (HTML with tokens, and the PDF of the inlined HTML); `checkImage(bytes, contentType): Promise<boolean>`. No database, storage or setting. The pdfkit code and `checkLogo` are removed (5.10) |
| `BrandingService`, `BrandImagesController` | `branding/` (new) | Upload, checks, list with usage, stream, delete; `assetsFor(companyId, ids)` returns data URIs (cached by id, 5.7); `createWithin` and `deleteIfUnusedWithin` for the logo. Registers its `StoredContentRegistry` check. Imports `StorageModule`, `PdfModule`, `AuditModule` |
| `QuotationTemplatesService`, controller, DTOs, `standard-templates.ts`, `quotation-snapshot.ts` | `quotation-templates/` (new) | Templates (5.2), preview, options, `snapshotFor(tx, user, templateId | null, quotationFacts)` used by quotations, `ensureDefault(tx, companyId)`. Imports `BrandingModule`, `PdfModule`, `SettingsModule`, `CatalogModule`, `AuditModule` |
| `QuotationsService` changes | `quotations/` | Create with template, apply template, document fields, send snapshot and stored HTML, numbering (5.5, 5.9). Imports `QuotationTemplatesModule`, `BrandingModule` in addition |
| `SettingsService` changes | `settings/` | Logo through `BrandingService` (5.8); `QUOTATIONS` numbering fields; `additionalPhones`; `currentLogoImageId(companyId, tx?)`. Imports `BrandingModule` (no longer `PdfModule`) |
| `CatalogService.packageSnapshots(tx, companyId, packageIds, interval, currency)` | `catalog/` | Name, tagline, included lines and the price for the interval and currency (or null) of active packages, in the given order; archived ones are left out |

Module imports: `settings → branding`, `quotation-templates → branding, settings, catalog, pdf`, `quotations → quotation-templates, branding`. No cycle; `branding` and `pdf` import neither settings nor quotations. Quotations read `Account` (city, country) only through the deal relation select, as plan 19 does for the account name.

### 5.2 Templates

- **Company configuration, not owned records.** Every read and write filters `companyId = user.companyId`; there is no owner, so `ownerScope()` does not apply. `configure` is checked by the guard; the scope on the permission row does not narrow company settings (as `/settings/quotations` in plan 19).
- **Options** (`/quotation-templates/options`) are readable with `QUOTATIONS.create`, so Managers and Sales can pick a template without seeing the settings page. They return names and descriptions only.
- **Create** copies the standard content of "Accounting, VAT and Corporate Tax" (section ids regenerated), the standard colours, no images, not default.
- **Duplicate** copies everything of the source (content with new section ids, colours, prefix, pricing style, image ids), not default, active. An archived source may be duplicated.
- **Edit** (`PATCH`): `If-Match`; refused on archived templates; the merged result is parsed again (5.3); image ids are locked `FOR SHARE` and checked for company and kind. Editing never changes any quotation (quotations hold their own copy).
- **Make default**: one transaction, template rows of the company locked `FOR UPDATE` in id order; unset the old default, then set the new one (the partial unique index allows only that order). Archived: 409.
- **Archive / unarchive**: the default cannot be archived. Archived templates are hidden from options; quotations made from them are unaffected. Templates are never deleted (quotations keep `templateId`, FK Restrict).
- **At least one default** always exists once templates exist: the default cannot be archived, and the default flag only moves. `ensureDefault(tx, companyId)` (under `lockCompany`) inserts the two standard templates when the company has none; quotation create calls it, so creating a quotation never fails for want of a template even before the seed runs. `POST /quotation-templates` also calls it first, so on a company with no templates the first create adds the standard pair before the new one (6.3).
- **Preview** builds a `DocumentView` from the posted (unsaved) values and `sample-view.ts`: client "Sample Trading LLC", Dubai, United Arab Emirates, attention "Sample Contact"; two lines ("Accounting & Bookkeeping" 1 x 2,000.00 and "VAT return filing" 1 x 500.00, VAT added) in the company's default currency at the current VAT rate, monthly; number = the next number from the numbering settings with the posted prefix; the real company profile and logo; the posted images; packages from `packageSnapshots` with current prices; watermark "PREVIEW". Rendered outside any transaction. Nothing is stored or audited; the log carries the actor id and template id.
- **Limits**: `QUOTATION_TEMPLATES_MAX = 50` active templates.

### 5.3 Rich text: block JSON with two inline marks (no new dependency)

**Format.** Editable text is structured block JSON (4.3), not HTML and not Markdown. Inside a text field only three marks exist: `**bold**`, `==highlight==` (printed bold in the template's primary colour, used for the "About us" vertical labels) and `{placeholder}`. Line breaks inside a paragraph are kept. Nothing else has meaning, so nothing needs sanitising: every character is escaped on output.

**Placeholders**: `{client}`, `{attention}`, `{service}` (service title), `{contractPeriod}`, `{number}`, `{date}`, `{validUntil}`, `{company}` (the firm's legal name). Unknown `{…}` is printed as typed. Values are escaped like any other text and are never parsed for marks.

**Server parsing** (`parseTemplateContent`, `parseBlocks`, pure, unit-tested; used by the DTO validators and again in the service on the merged result):

- Text: string; CRLF becomes LF; tabs become spaces; other control characters (C0 except LF, C1, U+2028/2029) are removed; NFC normalisation. A heading has no line breaks.
- Blocks per text section at most 60 (PRICING, PACKAGES, CLIENTS and SIGNATURE at most 10, printed before their fixed part).
- `heading`: level 1 to 3, 1 to 200 characters. `paragraph`: 1 to 5000. `bullets` / `numbered`: 1 to 50 items of 1 to 1000; `start` 1 to 999. `labelled`: 1 to 30 items, label 1 to 80, text 0 to 1000. `table`: 1 to 6 columns of 0 to 100, 1 to 60 rows, every row exactly as long as the columns, cells 0 to 500. `pageBreak`: no fields. Unknown block types or extra keys are refused.
- Sections: 1 to 20; `id` a v4 uuid, unique; `title` null (the default title), `""` (no heading) or 1 to 120 characters; at most one of each kind except `CUSTOM` (at most 8); `COVER`, when present, is first; exactly one `PRICING` and it is enabled; `packageIds` only on `PACKAGES`, at most 4, unique uuids (checked against the catalog only when snapshotting; unknown or archived ones are left out then).
- `cover` labels 1 to 40 characters; `defaults` up to 200.
- The whole content at most `QUOTATION_TEMPLATE_CONTENT_MAX_BYTES = 90_000` bytes as JSON, which keeps every request under the default 100 kB JSON body limit (no change to the body parser).
- Errors are field errors with the path and a plain message ("Use 1000 characters or fewer").

**Rendering** (`marks.ts`): escape the whole text first (`& < > " '`), then replace `**…**` and `==…==` pairs (non-greedy, not across line breaks, unmatched markers printed as typed), then placeholders, then LF to `<br>`. Because the markers are ASCII and survive escaping, no user character can ever produce a tag or attribute.

**Client editing**: a block editor composed from installed shadcn primitives (6.5), with **B** and **Highlight** buttons that wrap the selected text in the markers, and an insert-placeholder menu. The client mirrors the limits for quick messages; the server decides. The read-only view parses marks into React elements; `dangerouslySetInnerHTML` is never used.

### 5.4 The HTML document

One HTML document per version, used for the PDF now and, in 19b, the web page. Built only by `renderDocumentHtml`; every interpolation goes through `escapeHtml` or a typed helper. The renderer never emits `<script>`, event attributes, `<a>`, `<iframe>`, `<form>` or remote URLs.

- **Head**: `<meta charset="utf-8">`; `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">` (the 19b page tightens it further if it likes); one `<style>` from `styles.ts`.
- **Colours**: the template's primary and accent, re-checked against `^#[0-9A-F]{6}$` at render (defence in depth) and written only as CSS custom properties (`--brand-primary`, `--brand-accent`). Text on a coloured band is white or `#1A1A1A`, whichever has the higher WCAG contrast with the colour (`readableOn(hex)`), so a light brand colour never gives unreadable text. These colours exist only inside the document, never in the app UI.
- **Fonts**: Noto Sans Regular and Bold as `@font-face` with data URIs, read once from `server/assets/fonts` at startup (`fonts.ts`); the stored HTML references them by token (5.13). `OFL.txt` is added beside them (5.12).
- **Images**: every image is `<img src="asset:brand-image/<id>">` in the stored HTML and a data URI after `inlineAssets` (5.7). A slot without an image prints nothing; the layout does not break.
- **Page size**: `@page { size: A4; }`, printed with `preferCSSPageSize: true` and `printBackground: true`.
- **Cover page** (section `COVER`, when switched on): full A4 page, no running header or footer. The cover photo fills the upper part, clipped by the green and blue **swoosh**, an inline SVG drawn by our own code in the two brand colours (not user SVG); logo top left and QR top right; then "Submitted to" (label from the template), the client's company name, "city, country" (country name through `Intl.DisplayNames`, no dependency), "Date: 14/12/2026" (day/month/year, company calendar, as on the Word files), "Reference: VAT/2026/12/203" (and "Version 2" from version 2 on), and "Service :- {serviceTitle}". `break-after: page`.
- **Running header and footer on every following page**: logo top left, QR top right; footer with the seller's phone plus `additionalPhones`, email, website and address lines; the footer brand strip along the bottom edge; the brand watermark centred at low opacity; page numbers "Page 3 of 8".
  - Mechanism (to verify in the spike, 5.12): header, footer, strip and watermark are `position: fixed` elements, which Chromium repeats on every printed page; the flowing content sits in a one-cell table whose `<thead>` and `<tfoot>` are empty spacers of the header and footer height, which Chromium repeats on every page so content never runs under them; the cover is a full-page block with a white background stacked above the fixed elements. Page numbers use `@page` margin boxes (`@bottom-right { content: "Page " counter(page) " of " counter(pages) }`, supported by Chromium since version 131) with `@page :first` hiding them on the cover.
  - Fallback if margin boxes fail in the installed Chromium: page numbers through puppeteer's `displayHeaderFooter` with a footer template holding only the number (accepting a number on the cover), recorded in `library-docs.md`. `displayHeaderFooter` is not used for the rich header and footer, because it cannot be skipped on the cover and does not load the page's fonts.
- **Page breaks**: sections with `newPage` start on a new page; `pageBreak` blocks force one; headings `break-after: avoid`; table rows, the totals block, the signature block and labelled items `break-inside: avoid`; table `<thead>` repeats on each page.
- **Sections**:
  - `INTRO`, `ABOUT`, `SCOPE`, `TERMS`, `RESPONSIBILITIES`, `CUSTOM`: title (h2 in the primary colour) and blocks. `labelled` items print the label as a highlight bar (text in `readableOn(primary)` on the primary colour, with a thin accent edge, as on the Word files), then the text. `table` prints a header row in the primary colour, optional "#" column, zebra rows.
  - `CLIENTS`: title ("Our Existing Clients"), its blocks, then the client-logos image in a bordered box.
  - `PRICING` ("Costing and Structure"): its blocks, then the lines table in the template's style. `SIMPLE`: #, Service (name, description, package contents as a short included list), Qty, Amount (the line's net); then Gross total (subtotal), Discount (only when every line has the same VAT option, as plan 19), VAT n%, **Total amount**, and the billing period ("per month"). `DETAILED`: the plan 19 columns. All figures come from the stored server totals; the renderer does no arithmetic. Then the `pay-now` slot (empty, 5.13).
  - `PACKAGES` ("Packages and Plans"): its blocks, then up to 4 package columns (name, tagline, price per period or "Price on request", included and not included services with check and dash marks) from the snapshot.
  - `SIGNATURE` ("Acceptance"): its blocks, then blank lines for name, designation, signature, date and company stamp, for a client who signs on paper; inside it the empty `signature` slot (5.13).
- **Watermark text**: "DRAFT" on drafts and "PREVIEW" on previews, large and diagonal, on every page including the cover.
- **Screen styles** (`@media screen`): the document shows as a centred column of 210 mm with the header once at the top and the footer once at the bottom, no fixed elements and no watermark image; 19b refines its own page. Puppeteer prints with `emulateMediaType('print')`.

### 5.5 Quotations: snapshot, overrides and the freeze

**What is copied, and when** (all inside the transactions plan 19 already has; the lock order of plan 19 5.5 gains the template row `FOR SHARE` after the deal and quotation rows, then brand images `FOR SHARE`):

| Moment | Writes (row still `DRAFT`) |
| --- | --- |
| Create (`POST /deals/:dealId/quotations`) | `templateId`; `content` = template meta (name, prefix, colours, pricing style, cover labels) + `fields` from the template defaults + a deep copy of the sections + `packages` from `packageSnapshots` for the quotation's interval and currency + `frozen: null`; one `QuotationImage` per set template image slot. The number uses the template's prefix (5.9). `terms` column null |
| Draft save (`PATCH`) | `fields.serviceTitle`, `fields.contractPeriod`, and the blocks of the first enabled `INTRO`, `SCOPE` or `TERMS` section when sent; `packages` refreshed (currency or interval may have changed); `frozen` reset to null |
| Change template (`PUT /quotations/:id/template`) | `templateId`, template meta, sections, packages and images replaced from the new template; `fields` keep the quotation's values where they are not null, else the new template's defaults; lines, currency, dates and attention untouched. The dialog warns that introduction, scope and terms are replaced |
| Revise | `content` (with `frozen: null`), `templateId` and every `QuotationImage` except `LOGO` copied from the version revised |
| Send / Mark as sent, step A | `frozen` = seller (company profile with extra phones), client (account name, city, country), `issuedOn` (company today); the `LOGO` `QuotationImage` set to the current company logo (or removed when there is none); packages refreshed |
| Send / Mark as sent, step 2 (no transaction) | Render from the row: PDF and HTML; `FileCleanupService.expect` both keys; save both |
| Step B | `SENT` with `pdfStorageKey` and `htmlStorageKey`, `settleWithin` both keys; the plan 19 rest unchanged |
| Step B' (failure) | Lease cleared as in plan 19; `frozen` reset to null and the `LOGO` image row removed; both reserved keys claimed and removed |

**How it fits the plan 19 freeze.** Every snapshot write happens while the row is `DRAFT`. The step B update that moves `DRAFT` to `SENT` is the last time `content`, `templateId`, `pdfStorageKey`, `htmlStorageKey` and the `QuotationImage` rows can change: the extended `Quotation_frozen` and the new `QuotationImage_frozen` triggers refuse any later change, and the `BrandImage` rows a sent version uses cannot be deleted (FK Restrict). Resend attaches the stored PDF and renders nothing, as in plan 19.

**Why a sent version looks the same for ever.** Its PDF is stored (plan 19). Its HTML is stored too, with asset tokens that name immutable `BrandImage` rows and the bundled fonts, so 19b can serve exactly what was sent even after the template, the renderer CSS, the company profile or the logo changes. Its text, colours, package prices, seller and client details are in `content`, not read live.

**Rendering a draft** (download, and the send render) uses `frozen` only during the send; a draft download always uses live seller, client and logo, so a draft shows today's details.

**Overrides allowed per quotation**: service title, contract period, introduction, scope and terms (the developer's list). Other sections, their order and on/off state, images and colours come from the template copy and change only through Change template.

**Older quotations.** Drafts were converted by migration 2 (template "Classic", no cover, the old terms as a paragraph). Versions sent before 19a keep `content = null` and their stored pdfkit PDF; they get no stored HTML (19b decides what it shows for them).

**Actions.** `actions.changeTemplate` follows `edit`. Creating needs only `QUOTATIONS.create` and the deal rules of plan 19; the chosen template is company data, not scoped. A template's package prices reach the quotation even when the creator has no `CATALOG.view`: the Admin who configured the template chose to show them (the plan 18 rule about picking catalog lines is unchanged).

### 5.6 Chromium runtime (`ChromiumPool`)

- **One browser per server process**, launched lazily on the first render (single-flight launch promise), and once 20 s after start outside tests to surface a missing browser early in the log (`[pdf:browser] ready` or `[pdf:browser] launch failed reason=<code>`). Not launched in unit tests (`isTestRun()`); specs mock the pool.
- **Launch options**: `headless: true`; args `--disable-gpu`, `--no-first-run`, `--no-default-browser-check`, `--disable-extensions`, `--disable-background-networking`, `--disable-sync`, `--mute-audio`, `--font-render-hinting=none`, `--disable-dev-shm-usage` (Docker), `--proxy-server=http://127.0.0.1:9` and `--host-resolver-rules=MAP * ~NOTFOUND` (no network even if a request slipped past interception); `--no-sandbox --disable-setuid-sandbox` only when `PDF_CHROMIUM_NO_SANDBOX=true`. `executablePath` from `PUPPETEER_EXECUTABLE_PATH` when set. Launch timeout `PDF_BROWSER_LAUNCH_TIMEOUT_MS = 30_000`.
- **Per render**: a fresh browser context (`browser.createBrowserContext()`), one page; `setJavaScriptEnabled(false)`; `setRequestInterception(true)` aborting every request that is not a `data:` URL (logged as a count); `emulateMediaType('print')`; `setContent(html, { waitUntil: 'load', timeout })`; `page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, timeout })`; the context is closed in `finally`. The inlined HTML is at most `PDF_HTML_MAX_BYTES = 25 MB` (else a render error).
- **Concurrency**: a semaphore of `PDF_MAX_CONCURRENT_RENDERS = 2`; a queue of at most `PDF_QUEUE_MAX = 20` waiting renders, each waiting at most `PDF_QUEUE_WAIT_MS = 20_000`; beyond that a `PdfBusyError` (503). Image checks (5.7) go through the same semaphore.
- **Timeout**: `PDF_RENDER_TIMEOUT_MS = 30_000` for the whole render. On timeout the context is closed; if closing does not finish within 5 s, the browser process is killed and dropped.
- **Crash recovery**: on the browser's `disconnected` event the pool drops it; the next render launches a new one. A render that fails because the target or browser closed is retried once on a fresh browser. Any other failure is a `PdfRenderError` (503), never retried silently.
- **Recycling**: the browser is closed after `PDF_BROWSER_RECYCLE_AFTER = 200` renders or `PDF_BROWSER_IDLE_CLOSE_MS = 600_000` idle, when no render is running, to bound memory.
- **Shutdown**: `onModuleDestroy` stops new renders, waits up to 5 s for running ones and closes the browser (`enableShutdownHooks()` is already called).
- **Outside transactions**: every render (send, mark sent, draft download, preview, image check) runs with no transaction open, as plan 19 5.5 requires; a slow render never holds a lock.
- **Logs**: ids, durations, sizes and reason codes only; never HTML, text, names or keys.
- Puppeteer is loaded on first use through Node's `require`, as pdfkit was, so Jest specs that import dependent classes do not load it.

### 5.7 Brand images

| Kind | Max bytes | Max side (px) | Used by |
| --- | --- | --- | --- |
| `COVER` | 5 MB | 6000 | template cover |
| `CLIENT_LOGOS` | 3 MB | 5000 | Our existing clients |
| `FOOTER_STRIP` | 2 MB | 6000 | bottom edge of every page |
| `WATERMARK` | 1 MB | 3000 | centre of every page, low opacity |
| `QR_CODE` | 512 kB | 2000 | top right |
| `LOGO` | 1 MB | 4000 | top left (plan 19 limits, unchanged) |

- **Checks, in order, before anything is stored** (the plan 19 logo order): size (interceptor limit and per-kind check, 413); real bytes through `detectFileType` (extension `png`, `jpg` or `jpeg` and matching magic bytes; anything else "Use a PNG or JPEG image"); dimensions through `common/image-size.ts`; `PdfService.checkImage` loads the image as a data URI in a blank page (no network, our own fixed markup) and requires a non-zero natural width, replacing pdfkit's `checkLogo`. If the renderer is busy or down the upload gets 503 and nothing is stored.
- **Upload flow**: the plan 19 logo flow through `storage/settle-upload.ts`: key `branding/{companyId}/images/{uuid}.{png|jpg}`; `expect`; `save` with no transaction open; one transaction inserts the row (sha256 of the bytes, sanitised file name as `name`), `settleWithin`, audit `brandimage.uploaded`; any failure claims and removes the content.
- **Delete**: one transaction: lock the row `FOR UPDATE`; count template slots, `QuotationImage` rows and the current `COMPANY_BRANDING` logo; any use gives 409 with the counts; else delete the row, `dueNowWithin(key)`, audit `brandimage.deleted`. A P2003 from the Restrict FKs is the backstop (409).
- **Rendering data**: `assetsFor(companyId, ids)` opens each key through `StorageProvider`, reads at most the kind's limit and returns a data URI. Results are cached in memory by image id (rows are immutable), up to `BRAND_IMAGE_CACHE_BYTES = 64 MB`, least recently used first out. A missing row, missing content or read error leaves that image out and logs `[branding:assets] image skipped id=<id> reason=<code>`; **a missing image never fails a render, send or download** (the plan 19 logo rule, now for every image).
- **Clean-up safety**: branding registers `isUsed(key)` = a `BrandImage` row with that key exists. The settings logo check of plan 19 is removed (the logo is a `BrandImage` now).
- **Permission**: `QUOTATIONS.configure` for template images (recommended over `SETTINGS.configure`, so the Admin who maintains templates can manage their photos; Admin has no `SETTINGS.configure`). The logo keeps `SETTINGS.configure` on its own routes and never appears in `/brand-images`.
- **Large images**: no resizing (no image library is approved). The hint tells staff to use JPEG for photos; the 15 MB PDF limit on send (4.4) protects email.

### 5.8 Company logo (change to plan 19 5.12)

Same routes, permission, limits, messages and response shape. Inside:

- Upload: the checks of 5.7 for kind `LOGO`; `BrandingService.createWithin` stores a new `LOGO` row; `COMPANY_BRANDING` becomes `{ logo: { imageId } }`; the previous logo row is deleted with `dueNowWithin` when no `QuotationImage` uses it, and kept otherwise (a sent quotation still shows it). Audit `setting.updated` with `logo` before and after (`{ contentType, byteSize, width, height } | null`, plus `imageId`).
- Remove: `logo: null`; the old row handled the same way.
- `GET /settings/company/logo` streams the current `LOGO` image.
- `SettingsService.logoBytes` is replaced by `currentLogoImageId`; the renderer gets the logo through `assetsFor` like any other image.

### 5.9 Number format

- `numberPattern` tokens: `{PREFIX}` (the template's `numberPrefix`, else the `QUOTATIONS` prefix), `{YYYY}`, `{YY}`, `{MM}`, `{SEQ}` (padded to `sequenceDigits`). Literal characters allowed: `A-Z`, `0-9`, `/`, `-`, `.`.
- Rules (`IsNumberPattern` and the service): exactly one `{SEQ}`; at most one of each other token; the pattern starts with a token or a letter or digit; `resetEvery = YEAR` needs `{YYYY}` or `{YY}`; `MONTH` needs a year token and `{MM}`; `NEVER` has no requirement. A formatted number must match the `Quotation_number` CHECK (at most 40 characters); the settings preview shows the next number and any error.
- **Counter period**: `YEAR` "2026", `MONTH` "2026-12", `NEVER` "" (company time), through the existing `allocateNumberValue(tx, companyId, period)`. One counter per company and period, shared by every prefix (developer decision 1, 2026-12-19): the firm's two files confirm it, `VAT/2026/10/186` and `VAT/2026/12/203` come from one yearly counter. No schema change to `NumberSequence`.
- **Next number**: `nextSequence` on save upserts the counter of the current period to that value inside the settings transaction (`lockCompany`), refused when lower than the current next value. This is how the firm continues after `VAT/2026/12/203`.
- **Collisions**: a formatted number already used in the company (another pattern, a lowered setting) is skipped and the next value taken, up to `QUOTATION_NUMBER_ATTEMPTS = 5`, then 409. Numbers are never derived from row counts.
- **Default**: `{PREFIX}-{YYYY}-{SEQ}`, 4 digits, yearly: exactly the plan 19 numbers, so tests and new companies are unaffected. Existing numbers never change; revisions keep their number.
- **The firm's setting** (developer decision 1), entered once in Settings > Quotations (manual test step 7): prefix `VAT`, format `{PREFIX}/{YYYY}/{MM}/{SEQ}`, minimum digits 1, restart every year, next number 204. The first quotation then gets `VAT/2026/12/204`; in January 2027 the counter restarts at 1 (`VAT/2027/01/1`).
- File names replace `/` with `-` (`fileSafeNumber`), for downloads and email attachments.

### 5.10 The pdfkit renderer: removed

Recommendation, picked here: remove it rather than keep it as a fallback.

- A fallback would send a quotation that looks different from the template, and in 19b different from the online page, which is exactly what D1 wants to avoid.
- Chromium failures are operational (missing Linux libraries, memory, a crash). They show at startup in the log, the pool recovers from crashes, and a failed render changes nothing (the send is already three steps), so the user sees "Try again in a minute" instead of a wrongly styled document.
- Proforma (20) gets one renderer to reuse, not two.

`backend-api` removes `pdf.service.ts`'s pdfkit code, `checkLogo` and their specs, then `npm uninstall pdfkit @types/pdfkit` once the new specs pass. The `--experimental-vm-modules` flag in `npm test` stays until someone checks it is no longer needed. The orchestrator removes `pdfkit` from the approved list in `code-standards.md`.

### 5.11 Invariants that apply (architecture.md)

- "Totals on quotations, proformas, cycles and payments are computed server-side with `Decimal`; the client never submits totals." The renderer prints stored totals and does no arithmetic; templates carry no money; package prices come from the catalog on the server.
- "Money uses `Decimal`, never floats."
- "Only one quotation version per deal can be `ACCEPTED`; sent/accepted versions are immutable (revise = new version)." Extended triggers on `content`, `templateId`, `htmlStorageKey` and `QuotationImage` (5.5).
- "Every service method that touches owned records takes the current user and applies company + permission scope …" Quotation routes keep plan 19's `QUOTATIONS` scope on the deal owner; templates and images are company configuration filtered by `companyId`.
- "Document numbering uses a `NumberSequence` per type (quotation, proforma) with company-configurable prefix; never derived from row counts." (5.9)
- "Document types are data + renderer. Quotation and proforma share a line-item shape and PDF renderer." `DocumentView` and `PdfService` stay shared.
- "Settings via `Setting` JSON keys for company-level options …" Numbering stays in `QUOTATIONS`; templates and images are tables because quotations must reference them with foreign keys.
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request." Chromium is treated as an external call (5.6).
- "Attachments stream only after permission + scope checks on the parent record. Stored content is only written or removed with a `FileCleanup` row to settle it." Applied to brand images, the stored HTML and the logo.
- "Records are archived (`archivedAt`) rather than hard-deleted unless the entity explicitly allows deletion …" Templates are archived; brand images may be deleted only while unused.
- "Modules communicate through domain events or provider interfaces; no module imports another module's repository or reaches into its tables." Quotations read templates through `QuotationTemplatesService`, images through `BrandingService`, packages through `CatalogService`; storage checks through `StoredContentRegistry`.
- "Controllers contain no Prisma calls and no business logic." / "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." / "Every RTK Query mutation defines correct `invalidatesTags`." / "No hardcoded hex values or raw Tailwind colors." (Brand colours live only inside the server HTML.)
- "UI uses only installed shadcn components; `components/ui/*` files are never edited unless the developer explicitly asks."

**Events.** None emitted or consumed.

### 5.12 Puppeteer installation and deployment notes

- **Install**: `cd server && npm i puppeteer` (approved). Its install step downloads Chrome for Testing: about 150 to 170 MB compressed and 350 to 450 MB on disk, into `~/.cache/puppeteer` (Windows `%USERPROFILE%\.cache\puppeteer`). Set `PUPPETEER_CACHE_DIR` to a folder inside the app image so the browser ships with it. `backend-api` reads the installed version's docs first and records verified API notes in `library-docs.md` (launch options, `createBrowserContext`, request interception, `page.pdf` options).
- **Spike first**: before the full renderer, `backend-api` renders a 3-page test document with the installed Chromium and confirms: fixed header and footer repeat on pages 2 and 3 and not on the cover; thead and tfoot spacers stop text running under them; `counter(page)` and `counter(pages)` in `@page` margin boxes; Noto Sans used for "–", "’", "€"; a blocked request never leaves the machine. The results go into `library-docs.md`; if margin boxes fail, the 5.4 fallback is used.
- **Linux (Debian or Ubuntu base image, recommended)**: install `ca-certificates fonts-liberation libasound2 libatk-bridge2.0-0 libatk1.0-0 libcairo2 libcups2 libdbus-1-3 libdrm2 libexpat1 libfontconfig1 libgbm1 libglib2.0-0 libgtk-3-0 libnspr4 libnss3 libpango-1.0-0 libpangocairo-1.0-0 libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxcursor1 libxdamage1 libxext6 libxfixes3 libxi6 libxkbcommon0 libxrandr2 libxrender1 libxss1 libxtst6`. Alpine is not recommended: Chrome for Testing needs glibc; Alpine would need its own `chromium` package with `PUPPETEER_EXECUTABLE_PATH` and a version that may not match puppeteer.
- **Sandbox in Docker**: run the app as a non-root user. Chromium's sandbox needs user namespaces, which Docker's default seccomp profile blocks on many hosts. Preferred: keep the sandbox and give the container a seccomp profile that allows it. Accepted fallback: `PDF_CHROMIUM_NO_SANDBOX=true`, acceptable because the browser only renders HTML we built with every value escaped, JavaScript off and all network blocked. Never run as root with `--no-sandbox`. Add `--shm-size=512m` or rely on `--disable-dev-shm-usage`.
- **Memory**: plan about 150 to 250 MB for the idle browser plus 50 to 150 MB per concurrent render with large images, on top of Node. With 2 concurrent renders, give the server container at least 1 GB, 1.5 GB to be comfortable. Recycling and idle close (5.6) keep it from growing.
- **Fonts**: `server/assets/fonts` (with the new `OFL.txt`) must be copied into the image; the renderer reads them relative to the compiled code as plan 19 does.
- **Windows development**: works after `npm i`; no extra packages.
- **New environment variables** (code-standards table): `PUPPETEER_CACHE_DIR` (install and runtime, optional), `PUPPETEER_EXECUTABLE_PATH` (optional), `PDF_CHROMIUM_NO_SANDBOX` (optional, default false).
- **Go-live list** (added to `progress-tracker.md` Open decisions): Chromium present in the image; sandbox decision made; 1 GB or more memory; the spike results recorded.

### 5.13 Extension points for 19b (left empty in 19a)

- **One HTML for both outputs**: the stored HTML (`htmlStorageKey`) is the version's document. 19b serves it after replacing asset tokens with its own image URLs or data URIs (`inlineAssets(html, resolve)`), never re-rendering a sent version.
- **Asset tokens**: `asset:brand-image/<uuid>` and `asset:font/noto-sans-regular|noto-sans-bold`, emitted only by the renderer, resolved by `inlineAssets`.
- **Slots**: the document contains exactly one `<div data-slot="signature"></div>` (inside the Acceptance section, after the blank signature lines) and one `<div data-slot="pay-now"></div>` (after the pricing totals), both empty. `fillSlots(html, { signature?: SafeHtml; payNow?: SafeHtml })` replaces those exact strings. `SafeHtml` is a branded type produced only by the renderer's `html` tagged template, which escapes every interpolation. Escaped user text can never contain these strings, because `<` is always escaped. A quotation whose template has the Acceptance section switched off still gets the signature slot, at the end of the document.
- **Screen styles** exist (5.4) so the stored HTML is readable in a browser.
- 19b adds its own routes, tokens, audit trail, signed-copy upload, payment link and any per-quotation QR.

### 5.14 Audit

`AuditEntity` gains `QUOTATION_TEMPLATE` and `BRAND_IMAGE`. Actions match `^[a-z]+\.[a-z_]+$` and are added to `AUDIT_FIELD_ALLOW_LIST`:

| Action | Payload |
| --- | --- |
| `quotationtemplate.created` | `after`: name, description, numberPrefix, primaryColor, accentColor, pricingStyle, sections (`{ kind, enabled, title }[]`), images (slot ids), duplicatedFromId |
| `quotationtemplate.updated` | the changed ones of those fields; for section text, `changedSections: SectionKind[]` instead of the text |
| `quotationtemplate.archived`, `quotationtemplate.unarchived` | none |
| `quotationtemplate.made_default` | `before`: previous default id |
| `brandimage.uploaded`, `brandimage.deleted` | kind, contentType, byteSize, width, height (never the key or the file name) |
| `quotation.created` (existing) | gains templateId |
| `quotation.updated` (existing) | gains templateId (change template), serviceTitle, contractPeriod, and `changedSections` (`INTRO`, `SCOPE`, `TERMS`) |
| `setting.updated` (existing) | gains numberPattern, sequenceDigits, resetEvery, nextSequence, additionalPhones, and the logo's imageId |

Logs carry ids, counts, sizes, durations and reason codes only.

### 5.15 Constants (`common/constants.ts`)

`QUOTATION_TEMPLATES_MAX = 50`, `QUOTATION_TEMPLATE_CONTENT_MAX_BYTES = 90_000`, `QUOTATION_CONTENT_MAX_BYTES = 120_000`, `TEMPLATE_SECTIONS_MAX = 20`, `TEMPLATE_CUSTOM_SECTIONS_MAX = 8`, `TEMPLATE_BLOCKS_MAX = 60`, `TEMPLATE_FIXED_SECTION_BLOCKS_MAX = 10`, `TEMPLATE_PACKAGES_MAX = 4`, the block limits of 5.3, `BRAND_IMAGE_LIMITS` (5.7), `BRAND_IMAGE_MAX_BYTES_ANY = 5 MB`, `BRAND_IMAGE_CACHE_BYTES = 64 MB`, `QUOTATION_NUMBER_ATTEMPTS = 5`, `QUOTATION_PDF_MAX_BYTES = 15 MB`, `PDF_MAX_CONCURRENT_RENDERS = 2`, `PDF_QUEUE_MAX = 20`, `PDF_QUEUE_WAIT_MS = 20_000`, `PDF_RENDER_TIMEOUT_MS = 30_000`, `PDF_BROWSER_LAUNCH_TIMEOUT_MS = 30_000`, `PDF_BROWSER_RECYCLE_AFTER = 200`, `PDF_BROWSER_IDLE_CLOSE_MS = 600_000`, `PDF_BROWSER_WARMUP_MS = 20_000`, `PDF_HTML_MAX_BYTES = 25 MB`. `PDF_LOGO_BOX` is removed with pdfkit. The client mirrors the text and image limits in `lib/constants.ts`.

## 6. Frontend contract

Paths are `client/src/...`. Installed primitives cover everything (`input`, `textarea`, `select`, `switch`, `collapsible`, `dialog`, `alert-dialog`, `dropdown-menu`, `table`, `badge`, `button`, `card`, `tabs`, `progress`, `skeleton`, `alert`, `tooltip`, `separator`, `input-group`, `field`, `sonner`); **nothing new to install**. No `dark:` classes, no raw colours, no inline styles, `components/ui` untouched. Brand colours are picked with the native colour input (`Input type="color"`, which draws its own swatch) beside a hex `Input`; the app never paints a brand colour itself.

### 6.1 RTK Query

`store/api/quotationTemplatesApi.ts` (mirrors `quotation-templates/`); `TAG_TYPES` gains `QuotationTemplate` and `BrandImage`.

| Endpoint | Tags |
| --- | --- |
| `listQuotationTemplates(params)` | provides `QuotationTemplate` `LIST` and each id |
| `quotationTemplateOptions()` | provides `{ QuotationTemplate, id: "OPTIONS" }` |
| `getQuotationTemplate(id)` | provides the id |
| `createQuotationTemplate`, `duplicateQuotationTemplate` | invalidates `LIST`, `OPTIONS` |
| `updateQuotationTemplate({ id, version, body })` | the id, `LIST`, `OPTIONS`, `BrandImage` `LIST` (usage counts) |
| `archiveQuotationTemplate`, `unarchiveQuotationTemplate`, `makeDefaultQuotationTemplate` | the id, `LIST`, `OPTIONS` |
| `previewQuotationTemplate(body)` | mutation with the `fileResponseHandler` pattern returning an object URL; no tags; the component revokes the URL |

`store/api/brandImagesApi.ts` (mirrors `branding/`):

| Endpoint | Tags |
| --- | --- |
| `listBrandImages({ kind, page })` | provides `BrandImage` `LIST` and each id |
| `brandImageContent(id)` | blob query returning an object URL; provides `{ BrandImage, id }`; `keepUnusedDataFor: 300` (images never change) |
| `uploadBrandImage({ kind, file })` | `uploadAwareFetch` with progress (the `attachmentsApi.uploadFile` pattern); invalidates `BrandImage` `LIST` |
| `deleteBrandImage(id)` | the id, `LIST` |

`quotationsApi.ts` changes: `createQuotation({ dealId, templateId? })`; new `applyQuotationTemplate({ id, dealId, version, templateId })` invalidating the id, `LIST`, `DEAL-<dealId>`, `BrandImage` `LIST`; `updateQuotation` body types gain the document fields. `settingsApi.ts`: quotation settings types (numbering in, terms out), company `additionalPhones`.

### 6.2 Navigation and pages

- `SETTINGS_ITEMS` gains **Quotation templates** (`/settings/quotation-templates`, `QUOTATIONS configure`) after Quotations. `PAGE_META` "Quotation templates" and "Edit template".
- `app/(protected)/settings/quotation-templates/page.tsx`: `PermissionGate module="QUOTATIONS" action="configure"` with `AccessDenied`, then `QuotationTemplatesManagement`.
- `app/(protected)/settings/quotation-templates/[id]/page.tsx`: same gate, then `QuotationTemplateEditor`.
- Roles matrix text for `QUOTATIONS` Configure: "numbering, validity, default texts, quotation templates and their images".

### 6.3 Settings > Quotation templates (`components/settings/quotation-templates/`)

`QuotationTemplatesManagement` in one `ContentSurface`: toolbar with search, the view switch **Templates: Active / Archived**, and the solid **New template** (opens `NewTemplateDialog`: name, description). `QuotationTemplateTable` (dense rows `h-10`): Name (link to the editor) with a "Default" `Badge`, description muted, sections on, used on N quotations, updated; row menu: Edit, Duplicate (`DuplicateTemplateDialog`, name prefilled "Copy of …"), Make default, Archive (`ArchiveTemplateDialog`: "Archive this template? It can't be chosen for new quotations. Quotations already made keep their content.") or Unarchive. Menu items follow `actions`. States: skeleton rows (`aria-label="Loading templates"`); empty "No templates yet" with **New template** (the server adds the two standard templates first, 5.2); empty archived "No archived templates"; error with Retry.

### 6.4 Template editor

`QuotationTemplateEditor`: `BackButton` "Quotation templates"; a header `ContentSurface` with the name as `h2`, Default / Archived badges and actions **Preview PDF** (outline), and a menu with Duplicate, Make default, Archive. Below, one `ContentSurface` with `SettingRow` groups (react-hook-form + zod, `useFieldArray` for sections and blocks; `If-Match` from `updatedAt`; sends only changed fields, `content` whole when any section changed):

1. **Details**: Name, Description, Number prefix (hint "Replaces {PREFIX} in the quotation number, for example VAT").
2. **Brand**: `ColorField` for Primary and Accent (native colour input plus hex input, error "Enter a colour like #1E9E4F"); **Pricing table** `ChoiceButtons` Simple / Detailed.
3. **Images**: five `BrandImageField`s (Cover photo, Watermark, Client logos, Footer brand strip, QR code), each a fixed preview box (`rounded-md border bg-muted/40`, `object-contain`, alt text naming the slot) or "No image" muted, the kind's limit as a hint ("JPEG recommended for photos, up to 5 MB"), and buttons **Upload** (hidden file input, `Progress` while uploading, sets the slot), **Choose from library** (`BrandImageLibraryDialog`) and **Remove** (clears the slot only; the image stays in the library). The logo is not here: a muted line "The logo comes from Settings > Company" (a link only with `SETTINGS configure`).
4. **Cover labels**: "Submitted to" label, "Service" label, default service title, default contract period.
5. **Sections**: `TemplateSectionList`, sortable with dnd-kit (`KeyboardSensor`, plus Move up / Move down in each row's menu). Each `TemplateSectionRow`: drag handle (`aria-label="Reorder <title>"`), the kind label, title `Input` (placeholder the default title), **On** `Switch`, **New page** `Switch`, and a `Collapsible` holding `RichBlocksEditor` for text sections, `PackageSectionFields` (up to 4 packages from `catalogOptions`, shown only inside `PermissionGate module="CATALOG" action="view"`; otherwise the chosen names are listed read-only) for Packages. Pricing cannot be switched off (switch disabled with tooltip "Every quotation shows its prices"); Cover stays first. **Add section** adds a Custom text section (up to 8); custom sections can be removed with confirmation.
6. Sticky footer: **Discard changes** (outline, when dirty) and solid **Save**. `useUnsavedChangesGuard` with `UnsavedChangesDialog`. 412 shows "This template was just changed" with **Reload**. Field errors map to their path (`role="alert"`).

`TemplatePreviewDialog` (`Dialog` with `ScrollDialogContent`, wide): calls `previewQuotationTemplate` with the current form values (saved or not), shows a loading state "Making the preview…", then an `iframe` of the object URL (`title="Template preview"`) and **Download** and **Open in new tab** buttons (phones get the buttons only, since mobile browsers rarely show PDFs inline). 503 shows "The preview could not be made right now. Try again in a minute" with Retry.

`BrandImageLibraryDialog` (`Dialog`): a grid (`grid gap-3 sm:grid-cols-3`) of thumbnails of that kind from `brandImageContent`, each with name, size and dimensions muted, **Use this image**, and **Delete** (only when `canDelete`, `AlertDialog` "Delete this image? This can't be undone."; otherwise a muted "Used by 2 templates and 5 quotations"); **Upload new** at the top; empty "No images yet"; pagination when more than 50.

### 6.5 Shared block editor and viewer (`components/documents/`)

- `RichBlocksEditor` (props: value, onChange, limits, error map): a list of blocks, each in a bordered row (`rounded-md border p-3`, not a card) with the block type label, Move up / Move down / Remove in a menu, and the inputs:
  - Heading: level `Select` (Heading 1 to 3) and an `Input`.
  - Paragraph: `Textarea` (4 rows, grows).
  - Bulleted list and Numbered list: one `Textarea`, one item per line (hint "One item per line"); numbered also has a Start `Input`.
  - Labelled list: rows of Label `Input` and Text `Textarea`, add and remove rows.
  - Table: column header `Input`s and a grid of cell `Input`s (horizontal scroll on phones), add or remove row and column, **Numbered rows** `Switch`.
  - Page break: a muted "Page break" line.
  - **Add block** `DropdownMenu` with the seven types.
  - `InlineMarksToolbar` above each text input: **B** and **Highlight** buttons (icon buttons with `aria-label`) wrapping the selection, and an **Insert** menu of placeholders. A character counter appears near the limit.
- `RichBlocksView`: read-only React rendering of blocks (marks become `strong` and a `mark`-like `span` using `font-semibold text-primary`; placeholders shown as typed in a muted pill). Used in `QuotationReadOnly`.
- `lib/document-blocks.ts`: block types, empty blocks, the mark tokenizer for the viewer, client limit checks (mirrors 5.3).

### 6.6 Quotations (changes in `components/quotations/`)

- `DealQuotationsTab` **Create quotation**: loads `quotationTemplateOptions`; with one active template it creates directly; with more it opens `CreateQuotationDialog` (`Dialog`: template `Select` with the default preselected and each description muted under it; **Create**). Options failing to load: create with the default (no `templateId`).
- `QuotationEditor` gains a **Document** group above Terms (which it replaces): the template name with "(archived)" when archived, and **Change template** (`ChangeTemplateDialog`: template `Select`, warning "The introduction, scope and terms of this draft will be replaced by the new template's. Lines and prices stay.", **Change template**); Service title `Input`; Contract period `Input` (placeholder "12 months from 1 January 2027"); then `RichBlocksEditor`s for Introduction, Scope and Terms, each shown only when `document.editable` says so, each in a `Collapsible` that starts closed except Terms. The old Terms `Textarea` is removed. Saves send only the changed document fields.
- `QuotationReadOnly`: shows the template name, service title, contract period and the three texts through `RichBlocksView`; versions sent before 19a show their plain `terms` as today.
- Download PDF, Send and Mark as sent are unchanged in the UI; a 503 from the renderer shows its message in the dialog or as a toast, and nothing changes.
- `lib/quotations.ts` `versionLabel` is unchanged (numbers may now contain `/`).

### 6.7 Settings pages (changes)

- **Settings > Quotations** (`QuotationSettingsForm`): **Number format** `Input` (hint lists `{PREFIX}`, `{YYYY}`, `{YY}`, `{MM}`, `{SEQ}`), **Minimum digits** `Input`, **Restart numbering** `ChoiceButtons` Every year / Every month / Never, **Next number** `Input` (prefilled with the current next value; hint "Can only go up"), and the live muted preview "Next number: VAT/2026/12/204" from the server after save (the client shows a local formatted preview while typing, labelled "Preview"). Default terms field removed; a muted note "Terms now live in each quotation template" with a link to Settings > Quotation templates.
- **Settings > Company** (`CompanySettingsForm`): **Other phone numbers**, up to two `PhoneInput`s with Add / Remove, hint "Printed in the quotation footer". `CompanyLogoField` unchanged.

### 6.8 States and access summary

- Every list, dialog and page: loading `Skeleton`, empty, error with Retry, could-not-be-refreshed alert where it applies.
- `PermissionGate`: Settings > Quotation templates nav item and pages (`QUOTATIONS configure`); package picking in a template (`CATALOG view`); the logo link (`SETTINGS configure`). Buttons follow server `actions`.
- No client arithmetic on money; previews and PDFs come from the server.

### 6.9 Types

`client/src/types/index.ts` mirrors 4.3 (`QuotationContent` stays server-only).

## 7. Tests

Lean testing (developer decision): pure unit specs, one real Chromium run, the orchestrator's rolled-back DB run, then the developer's manual test. `build-plan.md` has no entry (and no test) for 19a yet, so the manual test below is this plan's own.

**Unit specs**

- `document-html/content.spec.ts`: valid standard templates parse; every block rule refused at its limit plus one; unknown block type and extra keys refused; control characters removed and CRLF normalised; COVER not first, two PRICING, PRICING off, nine CUSTOM, duplicate section ids, packageIds on a non-PACKAGES section, content over 90 000 bytes: all refused with their paths.
- `document-html/marks.spec.ts`: `<script>`, `"><img onerror=…>`, `&amp;` and quotes are escaped; `**a**` and `==b==` become bold and highlight; unmatched markers stay literal; markers across a line break stay literal; placeholder values containing `**` or `<` are escaped and not marked; unknown placeholder kept.
- `document-html/render-document.spec.ts`: no `<script`, ` on…=`, `<a `, `http:` or `https:` in the output for a document whose every text field holds hostile strings; the CSP meta is present; colours re-checked (an invalid one throws); disabled sections absent; cover absent when off; exactly one `data-slot="signature"` and one `data-slot="pay-now"`, empty; the signature slot present when the Acceptance section is off; asset tokens only for set images; DRAFT and PREVIEW watermarks; `SIMPLE` and `DETAILED` tables print stored figures unchanged; the discount row rule; `readableOn` picks white on `#1F7A4D` and dark on `#F5E66B`.
- `document-html/assets.spec.ts`: `inlineAssets` replaces tokens and leaves a missing image out; `fillSlots` fills only the exact empty slots and refuses non-`SafeHtml`.
- `pdf/chromium-pool.spec.ts` (mocked puppeteer): concurrency 2; queue limit and wait timeout give `PdfBusyError`; render timeout closes the context and kills a hung browser; a `disconnected` browser is relaunched; a target-closed failure is retried once; recycle after 200; shutdown waits and closes; non-`data:` requests aborted.
- `pdf/pdf.service.spec.ts` (rewritten, mocked pool): returns HTML with tokens and the PDF of the inlined HTML; `checkImage` true and false.
- `branding/branding.service.spec.ts`: per-kind limits; PNG with JPEG bytes, WebP or SVG renamed `.png`, a PDF renamed `.jpg` refused; decode failure refused; storage failure claims content; delete refused with counts while used, allowed when unused (`dueNowWithin`); `assetsFor` caches by id and skips missing content without throwing; the registry check.
- `quotation-templates/quotation-templates.service.spec.ts`: create from standard content; duplicate (new section ids, not default); edit on archived refused; image of another kind or company refused; make default unsets the old one first; archive default refused; 51st active refused; `ensureDefault` idempotent; preview builds sample data and stores nothing.
- `quotation-templates/quotation-snapshot.spec.ts`: create snapshot copies sections, defaults, images and packages; change template keeps set fields and replaces sections and images; revise copies all but `LOGO` and resets `frozen`.
- `quotations/quotations.service.spec.ts` (extended): create with default and chosen template; archived template refused; document fields saved only for present sections; send step A writes `frozen` and the logo row; B stores both keys; B' clears `frozen`, removes the logo row, claims both keys; render busy gives 503 and nothing changes; PDF over 15 MB gives 422; file name with `/`.
- `quotations/quotation-number.spec.ts` (extended): pattern formatting `VAT/2026/12/0203` and `VAT/2026/12/203` (digits 1); periods for YEAR, MONTH and NEVER in company time on 31 December 23:30 Dubai; pattern rules refused (no `{SEQ}`, two `{SEQ}`, MONTH without `{MM}`, YEAR without a year, illegal character, over 40); collision skip and 409 after 5.
- `settings/quotation-settings.spec.ts` (extended): the old shape parses with defaults; `nextSequence` lower than current refused. `settings/company-profile.spec.ts`: `additionalPhones`. `settings/branding.spec.ts` and `settings-logo.spec.ts`: the new `{ logo: { imageId } }` shape; replace keeps an old logo used by a sent quotation and deletes an unused one.
- `quotation-templates/standard-templates.spec.ts`: both standard templates parse with `parseTemplateContent`, stay within every limit, have Cover first and Pricing on, and contain neither "Belhaus" nor "KLEOM".
- `audit.spec.ts`: the new actions and allow lists.

**Real Chromium (one opt-in spec, `pdf/chromium.int-spec.ts`, run with a new script `npm run test:pdf`, not part of `npm test`)**: the spike checks of 5.12 as assertions: the output starts with `%PDF-`, the page count is as expected, and an uncompressed test render shows the footer marker text on pages 2 and 3 only (read from the PDF's text objects, no new package); a 60-row scope table breaks pages; a request to `https://example.com` inside the HTML is aborted and counted; a 5 MB JPEG cover renders within the timeout.

**Rolled back on the dev DB (orchestrator)**: both migrations (the logo moved to a `BrandImage`, drafts converted, `Quotation_content_draft` holds); every new CHECK, the partial unique index and the triggers (change `content`, `templateId`, `htmlStorageKey` or a `QuotationImage` of a sent row: refused); seed twice (two templates, no duplicates); create with a template, edit the document fields, change template, send with a fake mailer (PDF and HTML stored and readable, `frozen` written), mark as sent, revise; template edit afterwards leaves the sent row's `content` byte-identical; delete an image used by a sent quotation (409); logo replace keeps the old row used by the sent quotation; numbering `{PREFIX}/{YYYY}/{MM}/{SEQ}` with next number 204 gives `VAT/2026/12/204` then `205`; two concurrent creates get different numbers; another tenant's template and image ids give 404; row counts unchanged afterwards.

**Guard and scope (deferred to the combined test pass, listed as the contract)**: every template and brand-image route: Super Admin and Admin allowed; Manager, Sales and Service staff 403; `/quotation-templates/options`: Super Admin, Admin, Manager and Sales allowed, Service staff 403; a custom role with `QUOTATIONS` create but not configure sees options and creates, cannot open templates; the logo routes stay `SETTINGS configure` only (Admin 403); `PUT /quotations/:id/template` follows plan 19's edit scope (Sales only on own deals' quotations, 404 otherwise).

**Manual (developer)**

0. As Super Admin, Settings > Company: enter the footer details of section 3 (legal name, phone +971 4 770 0786, other phone +971 58 106 4261, email, website, three address lines).
1. Settings > Quotation templates shows "Accounting, VAT and Corporate Tax" (Default) and "AML Compliance". As Sales the Settings item is absent and the URL shows Access denied.
2. Open the default template. Upload a JPEG cover photo, a PNG watermark, a client-logos image, a footer brand strip and a QR code. Try a 6 MB cover ("The cover photo must be 5 MB or smaller"), a WebP and a text file renamed `.png` ("Use a PNG or JPEG image").
3. Change the colours (try `#12345` and see the error), switch Packages and plans on and choose two packages, move Client responsibilities above Terms, set About us to start on a new page, add a Custom section with a table.
4. In About us, highlight "Vista Accounting and Taxation" with Highlight; in Scope add a heading, a numbered list and a bulleted list. Type `<b>hi</b>` in a paragraph.
4a. Compare the seeded text with the two Word files: About us (nine highlighted verticals), Scope 1.1 to 3 (accounting) and the eight AML services, Client Responsibilities with the audit-report part, the terms with `{contractPeriod}`, and the AML "Packages for the Plans" table. No client name appears anywhere.
5. **Preview PDF**: the cover has the photo with the green and blue swoosh, logo top left, QR top right, "Submitted to Sample Trading LLC, Dubai, United Arab Emirates", the date, the reference and "Service :- …". Pages 2 onward have logo and QR at the top, the faint watermark, the footer with "+971 4 770 0786", "+971 58 106 4261", "tax@TheVistaCorp.com", "www.TheVistaCorp.com" and the Exchange Tower address, the brand strip at the bottom and "Page n of m"; the cover has none of these. `<b>hi</b>` prints as typed. The pricing table shows Gross total, VAT 5% and Total amount. Save.
6. Duplicate the template as "Bookkeeping only", switch off Scope, make it the default, then try to archive it ("Make another template the default first"). Make the first one default again and archive "Bookkeeping only".
7. Settings > Quotations: set the prefix to `VAT`, the format to `{PREFIX}/{YYYY}/{MM}/{SEQ}`, minimum digits 1, restart every year, next number 204. The preview shows `VAT/2026/12/204`; try next number 10 (refused).
8. As Sales, on a deal, **Create quotation**: the dialog lists the two active templates with the default preselected; the new draft's number is `VAT/2026/12/204`.
9. In the editor change the service title and contract period, add a bullet to the scope and change the terms. Save, reload: kept. Download PDF: DRAFT mark, your texts, the template's other sections.
10. **Change template** to AML Compliance: the warning appears; afterwards scope and terms are AML's, the service title you typed is kept, lines unchanged. Change back.
11. Send it (or Mark as sent with SMTP unset). Then, as Admin, edit the template's About us text, replace the cover photo, change the company address and replace the logo. Download the sent quotation's PDF: identical to what was sent. Try to delete the old cover image in the library: refused, "used by … quotations".
12. Revise: v2 has v1's texts and the template images v1 had (not the new cover), and the current logo when sent.
13. Stop Chromium from working (dev only: set `PUPPETEER_EXECUTABLE_PATH` to a wrong path and restart): Download PDF on a draft and Send both show "The PDF could not be made right now…" and the quotation stays Draft. Restore it.
14. Settings > Company: add a second phone number; a new draft's footer shows both.
15. On a phone (390 px): the templates list, the section list with Move up and Move down, the block editor, the preview dialog's Download button, the create dialog and the quotation editor's document fields.

## 8. Work split

The working tree has uncommitted changes to both `package-lock.json` files and `context/code-standards.md` (the puppeteer approval) and an untracked `server/.env.example`; the orchestrator settles those before `backend-api` installs puppeteer.

1. `db-schema`: enums, the three models, `Quotation` columns, back-relations, migration 1 (checks, partial unique index, trigger changes) and migration 2 (logo move, draft conversion, `Quotation_content_draft`), applied with `migrate deploy`; client generated; `migrate diff` clean apart from known raw objects; the rolled-back trigger checks of section 3.
2. Then in parallel, against sections 3 to 6:
   - `backend-api`, in this order: install puppeteer and read its docs; the spike (5.12) with notes for `library-docs.md`; constants; `document-html/` (content parser, escape, marks, blocks, sections, frame, styles, fonts, assets, slots, sample view, format move) with specs; `ChromiumPool` and the new `PdfService` with specs; `branding/` and the logo change in settings (5.8) with specs; `quotation-templates/` (service, controller, DTOs, `standard-templates.ts`, `quotation-snapshot.ts`, preview, `ensureDefault`) with specs; `CatalogService.packageSnapshots`; quotations changes (create, apply template, document fields, send snapshot, stored HTML, file names) and numbering (5.9) with settings changes; audit types and allow lists; remove the pdfkit code and uninstall `pdfkit` and `@types/pdfkit`; `OFL.txt` in `server/assets/fonts`; `npm run test:pdf`.
   - `frontend-ui`: types and constants; `TAG_TYPES`; `quotationTemplatesApi.ts`, `brandImagesApi.ts`, `quotationsApi.ts` and `settingsApi.ts` changes; `components/documents/` (`RichBlocksEditor`, `InlineMarksToolbar`, `RichBlocksView`, `lib/document-blocks.ts`); the templates list, dialogs and editor (`ColorField`, `BrandImageField`, `BrandImageLibraryDialog`, `TemplateSectionList`, `TemplateSectionRow`, `PackageSectionFields`, `TemplatePreviewDialog`); `CreateQuotationDialog`, `ChangeTemplateDialog`, the editor's Document group and the read-only view; Settings > Quotations numbering fields; Settings > Company extra phones; navigation, `PAGE_META`, roles matrix text.
3. `db-schema` second pass (after `standard-templates.ts` and `quotation-snapshot.ts` exist): `seed/quotation-templates.ts` in `runSeed`, and `seed-dev-quotations.ts` updated; run the seed twice on the dev DB.
4. `test-writer`: not run (lean testing); the guard and scope list in 7 goes to the combined test pass.
5. Typecheck, lint, build and unit tests on both sides; `npm run test:pdf`; the orchestrator's rolled-back DB run; the developer's manual test; one `invariant-reviewer` pass (focus: escaping and the absence of scripts, links and remote URLs in the HTML; network blocking and JavaScript off in Chromium; renders outside transactions; the freeze of `content`, `templateId`, `htmlStorageKey` and `QuotationImage`; FileCleanup for images, PDFs and HTML; image byte checks; template routes all on `QUOTATIONS configure`, options on `create`; no client totals; no PII or text in logs).
6. `docs-keeper`: `build-plan.md` (add 19a and a placeholder 19b under Phase 7), `progress-tracker.md`, `ui-registry.md` (`QuotationTemplatesManagement`, `QuotationTemplateTable`, `QuotationTemplateEditor`, `ColorField`, `BrandImageField`, `BrandImageLibraryDialog`, `TemplateSectionList`, `TemplateSectionRow`, `PackageSectionFields`, `TemplatePreviewDialog`, `RichBlocksEditor`, `InlineMarksToolbar`, `RichBlocksView`, `CreateQuotationDialog`, `ChangeTemplateDialog`, and the updated `QuotationEditor`, `QuotationReadOnly`, `QuotationSettingsForm`, `CompanySettingsForm`). The orchestrator updates `architecture.md`, `db-schema.md`, `code-standards.md` (pdfkit out, env vars, tag types, module list), `project-overview.md` and `library-docs.md` (a puppeteer section, pdfkit removed) for the conflicts below.

**What later features build on**

| Feature | Uses |
| --- | --- |
| 19b Online quotation | The stored HTML, `inlineAssets`, `fillSlots` with the `signature` and `pay-now` slots, the screen styles, `SafeHtml` |
| 20 Proforma | `renderDocumentHtml` and `PdfService` with its own label and the "PROFORMA - NOT A TAX INVOICE" mark; brand images, colours and probably a template; the number pattern idea for its own sequence |

## 9. Open questions

None open. Both questions of the first version were answered by the developer on 2026-12-19; the answers are the first two items under "Picked here", marked as developer decisions, and the plan above follows them.

### Picked here

**Developer decisions (2026-12-19)**

1. **Numbering: one shared counter for all prefixes, restarting every year.** The prefix comes from the template (`VAT` on both standard templates, as on both Word files) and the next number continues from 204 (`VAT/2026/12/204`). No schema change to the counter. Planned in 3, 5.9 and 7 (manual step 7).
2. **Seed content from the firm's real Word quotations, not stand-ins.** Two templates: "Accounting, VAT and Corporate Tax" (default, prefix `VAT`) and "AML Compliance". The exact block JSON is in section 3 (About us with highlighted verticals, the accounting scope 1.1 to 3, the AML services 1 to 8, client responsibilities and the audit-report note, the contract period and payment terms, the AML plan pricing note), with typos fixed and client-specific values replaced by placeholders. Brand colours `#1E9E4F` (green) and `#0B3D5C` (navy), taken from the PDFs. No images are seeded. The footer contact details go into Settings > Company (`legalName`, `phone`, `additionalPhones`, `email`, `website`, `addressLines`; section 3), not into the seed.

**Picked by the plan, not blocking (tell us if you want otherwise)**


- **pdfkit is removed**, not kept as a fallback (5.10). A failed render shows "Try again in a minute" and changes nothing.
- **Rich text is block JSON with `**bold**`, `==highlight==` and `{placeholders}`**, escaped on output (5.3). No editor or sanitiser package is needed, so nothing new goes on the approved list.
- **Images are a company library** (`BrandImage`) that each template picks from, one per slot, so the AML and Accounting templates can have different covers and share the rest. Images are immutable and can be deleted only when unused. The company logo moves into the library behind its existing routes.
- **Template images need `QUOTATIONS.configure`** (Admin can manage them); the logo keeps `SETTINGS.configure` (Super Admin by default).
- **Each version stores its HTML as well as its PDF**, so 19b can show exactly what was sent even after the template or the renderer changes.
- **Seller details, client details and the logo are frozen at send**; drafts always show the current ones.
- **Per quotation**, only the service title, contract period, introduction, scope and terms can change; everything else comes from the template, and **Change template** re-applies a template to a draft.
- **Packages and plans** is a section that shows up to 4 catalog packages chosen in the template, with prices for the quotation's billing period copied in. It is off by default.
- **Pricing table** has two styles: Simple (the Word layout: service, quantity, amount, gross total, VAT, total) and Detailed (the plan 19 columns).
- **The Acceptance section** prints blank lines for a paper signature in 19a; 19b fills the online signature slot.
- Sections can print without a heading (`title: ""`), so About us and the cover look like the Word files.
- The seeded About us is the accounting version (with Vista Properties) in both templates; Introduction, Packages and plans and Acceptance are off in both, as the Word files have none.
- The AML template's number prefix is `VAT`, as on the firm's AML file.
- **The code default number format stays** `QT-2026-0001`; the firm's `VAT/{YYYY}/{MM}/{SEQ}` is entered in Settings, so other companies and tests are unaffected.
- **Template preview is a real PDF** with sample data, made on demand with the Preview PDF button, not a live HTML preview.
- **No WebP or SVG images, no image resizing, no Arabic**, as in plan 19.
- Drafts made before 19a become "Classic" drafts (no cover, their terms kept) and can switch to a template; quotations sent before 19a keep their old PDF.

### Conflicts in the docs

| Docs say | This plan |
| --- | --- |
| `build-plan.md` has no 19a or 19b; 19 is the last Phase 7 quotation item | 19a is this plan; `docs-keeper` adds 19a and a 19b placeholder |
| architecture stack and data flow: PDF generation with pdfkit; library-docs pdfkit section; code-standards approved list keeps `pdfkit` | HTML rendered with Chromium through puppeteer (D1); pdfkit removed (5.10) |
| project-overview Out of scope: "E-signature on quotations" | Brought in by the developer for 19b (D2); 19a only leaves the slot |
| project-overview pages: `/settings/templates` for quotation, proforma and email templates | `/settings/quotation-templates` for quotation templates only |
| plan 19 Out: "Colours and other branding on the PDF", "Settings > Templates as a template editor" | Both built here (developer request, 2026-12-19) |
| plan 19 5.12 and db-schema: `COMPANY_BRANDING` holds the logo's storage key; the old logo content is removed on replace; checked with pdfkit `checkLogo` | `COMPANY_BRANDING.logo.imageId` pointing at a `BrandImage`; an old logo used by a sent quotation is kept; checked by Chromium (5.8) |
| db-schema `Quotation.terms` (text) | Templated quotations keep their terms as blocks in `content`; `terms` stays only on versions sent before 19a |
| db-schema `NumberSequence` "(companyId, type) unique, prefix, padding"; settings key `DOCUMENT_NUMBERING` | Period may be a year, a month or empty; pattern, digits and restart live in the `QUOTATIONS` setting; prefix may come from the template |
| architecture extensibility rule 7: settings as `Setting` JSON keys, "no new tables for simple config" | Templates and images are tables, because quotations reference them with foreign keys |
| architecture file storage table: no brand images or stored HTML | `branding/{companyId}/images/{uuid}.{ext}` and `documents/{companyId}/quotation/{id}/{uuid}.html`, both private, streamed only after checks |
| code-standards module list and architecture repo tree lack `pdf/`, `branding/`, `quotation-templates/`, `document-html/` | Added (per `CLAUDE.md`, the architecture tree should be completed) |
| code-standards tag types list lacks `QuotationTemplate`, `BrandImage` (and `CatalogOptions`, `Setting` already used) | Added to `TAG_TYPES` |
| code-standards environment table | Gains `PUPPETEER_CACHE_DIR`, `PUPPETEER_EXECUTABLE_PATH`, `PDF_CHROMIUM_NO_SANDBOX` |
| ui-rules and ui-tokens: no hex values, no inline styles | Brand colours exist only inside the server-made document; the app uses the native colour input and never paints them |
| progress-tracker Open decisions: "add `NotoSans-Regular.ttf`, `NotoSans-Bold.ttf` and `OFL.txt`" | The two fonts are now in `server/assets/fonts`; `OFL.txt` is still missing and is added in 19a |
| progress-tracker (feature 19 entry) says plan 19's decisions "are recorded in the `CLAUDE.md` Known conflicts table" | The table still has only the four 2026-12-14 rows; neither the plan 19 nor the plan 18 rows were added. The orchestrator should add them with the rows below |
| architecture: external calls are "storage, queue, email" | Chromium is treated as an external call with try/catch, timeouts and recovery (5.6) |

Proposed rows for the `CLAUDE.md` "Known conflicts" table (this agent does not edit `CLAUDE.md`):

| Docs say | Use |
| --- | --- |
| Quotation and proforma PDFs are drawn with pdfkit | Plan 19a (developer decision, 2026-12-19): HTML templates printed by headless Chromium through puppeteer; pdfkit removed |
| E-signature on quotations is out of scope | Developer decision, 2026-12-19: in scope for feature 19b |
| `/settings/templates` holds quotation templates | Plan 19a: `/settings/quotation-templates` |
| `COMPANY_BRANDING` holds the logo file | Plan 19a: it points at a `BrandImage`; images and templates are tables |
