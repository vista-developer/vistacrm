# 11 Lead Conversion

Convert an active qualified lead into a company and a contact. Offer visible matches first. Let staff select existing records or create new ones, with separate first and last name fields. Deal creation belongs to feature 13.

## Assignment and access

- New companies and contacts take the lead's assignee. Existing records keep their assignments. The assignee must be active, in scope for each new record, and able to view and edit it. If eligibility changed, ask staff to reassign the lead before converting.
- Conversion requires Lead Edit. Each destination requires View and a scoped record. Creating a destination also requires Create. When the lead is assigned to someone else, creating a destination also requires Assign on that module, because the new record belongs to that person. Linking an independent existing contact to the selected company requires Contact Edit. A contact already linked to a different company cannot be moved during conversion.
- Scope each record, including the lead, to its tenant and the user's module permissions. The converted lead and each target may have different visibility. Omit target links the reader cannot open. A destination shows inherited notes and files only when the reader can also open their source lead. Notes still require Activities View.

## Transaction and API

- `POST /leads/:id/convert` accepts exactly one of `accountId` or `newAccount` and one of `contactId` or `newContact`. New companies accept a name and website. New contacts accept first name, last name, email, phone and job title.
- Lock the eligible assignee before the lead when creating records. Lock and recheck the lead's status and assignee, then resolve the company and contact in that order. Use the existing normalizers, uniqueness rules and writers. Save both target IDs and the conversion time on the lead, add destination links to its notes and files, and append an audit entry in the same transaction.
- An already converted lead returns its current scoped result without another write. A concurrent retry cannot create extra records or another conversion audit entry. An archived or unqualified lead returns a conflict. Hidden and missing selections use the same error. Existing private files keep their storage keys.
- The lead detail response carries the conversion time and any visible target references. `GET /lead-conversions` lists scoped converted lead references for a visible company or contact. The destination uses the existing authenticated notes and file views for each visible source lead.

## Build and verify

- [x] Add the conversion and inherited record links to Prisma and an additive migration.
- [x] Build the transactional conversion service, API, scoped reads and audit action.
- [x] Add the match picker, conversion result and inherited lead records views using shadcn.
- [x] Verify a qualified conversion, existing matches, assignment retention, missing and out of scope selections, and a second submission. Verify that both destination views enforce source permissions.
