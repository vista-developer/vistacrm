# 07a Multi-select list filters

Status: final. Developer request, 2026-12-15: filters on Contacts, Companies and every later list accept several values per field. No Prisma changes. Users and Teams keep their current filters.

## Behaviour

- Several values in one field mean **any of them** (OR). Different fields combine with AND, as today.
- Tags: a record with any chosen tag matches. Roles: Primary + Billing means either role.
- Company "No company" can be combined with real companies: no company OR one of those.
- "Records" (Active / Archived) stays single choice: it switches the view, it is not a set of values.
- At most 50 values per field.

## API

Comma-separated query values. The old singular params are removed (the client is the only caller).

| Endpoint | Params |
| --- | --- |
| `GET /contacts` | `ownerIds`, `tagIds`, `accountIds` (UUID v4 lists), `noAccount` (boolean), `roles` (`PRIMARY`, `BILLING`) |
| `GET /accounts` | `ownerIds`, `tagIds` (UUID v4 lists), `statuses` (`AccountStatus`), `industries` (`ACCOUNT_INDUSTRIES`) |

- One shared transform in `common/transforms.ts` turns `a,b` (or a repeated param) into a trimmed, de-duplicated array with empty items dropped; no items left means the filter is absent. Non-string input is left for validation to reject.
- Validate each item (`each: true`) and `ArrayMaxSize(50)`. A bad item is a 400, as before.
- `accountIds` is no longer overridden by `noAccount`; both together are an OR.
- **Scope is unchanged.** `companyId` and `ownerScope` stay outside and ANDed with every filter. The `accountIds` branch keeps `account: { is: visibleAccountWhere(user) }`; without `ACCOUNTS.view` that branch matches nothing (and `noAccount` still works). Every OR sits inside its own `AND` element, so it can never widen scope.

## Client

- URL keys stay the same and stay singular (`owner`, `tag`, `company`, `role`, `status`, `industry`), now comma-separated, so old links with one value keep working. Invalid items are dropped, duplicates removed, capped at 50. `none` in `company` still means no company.
- New shared `MultiFilterSelect` in `components/common/`, next to `FilterSelect` (which stays for Records and `CountrySelect`):
  - Same trigger, popup, search and size as `FilterSelect`. Base UI Combobox `multiple`, with the checkmark the installed `ComboboxItem` already shows.
  - The popup **stays open** while ticking; each tick applies at once. Search text stays too.
  - First item is "All owners" / "All companies" etc.: it clears the field and is ticked when nothing is chosen. It is hidden while searching.
  - Values chosen when the popup opened are listed first (after "All"); the order does not jump while ticking. Choices made earlier must survive a search that does not list them.
  - Trigger text: nothing chosen = "All ..."; one = its name; several = first name + " +N". The accessible name includes the field and the count.
  - At the limit of 50, further options are disabled with a short note.
- **Quick ticks must not be lost.** `useUrlQuery.setParams` merges per key, so two ticks in one field before the navigation commits would drop the first. Let `setParams` also accept a function of the latest pending `URLSearchParams`, and send add/remove changes rather than a whole array computed from stale props. Ticks show immediately.
- `OwnerFilterSelect`, `TagFilterSelect`, company, role, status and industry all use it. The owner "Me" option stays.
- Names: one shared way to name chosen owners, tags and companies for both lists: picked in this session, then loaded options, then rows on screen, then a generic label. Companies gets this too. Keep picked names for every chosen value.
- Chips: one removable chip per value up to 3 values in a field; more than 3 in a field gives one chip "Owner: 5 selected" that clears that field. Clear all is unchanged.
- The filter count on the button counts fields in use, not values.
- API params are sent as comma-joined strings. Owner filter still hidden for Own scope, company filter still hidden without `ACCOUNTS.view`.
- `AccountContactsTab` sends `accountIds` with its one company.

## Checks

Typecheck, lint, build, and a pure unit spec for the list transform. Developer tests by hand.
