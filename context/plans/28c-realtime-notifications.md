# Feature 28c: Real-time notifications

Approved by the developer on 2026-12-25 to go in as 28c, ahead of 28 Part B. Feature 28 stays `[~]` (Part A not browser-tested, Part B not started). Not yet listed in `build-plan.md`; `docs-keeper` adds it under Phase 10 between 28 and 29 when the plan is answered.

Developer decisions this plan is built on (2026-12-25):

- No Redis. Socket.IO runs inside the one server process. The Redis adapter and Redis-backed throttling stay with feature 30 (Hardening).
- Live: the bell and unread count (all in-app notices, including reminders, Meta `NEW_LEAD` and `INTEGRATION_ATTENTION`); "you were given a lead" notices; browser push (Web Push, VAPID) with the tab closed.
- A live event or push is only ever sent for a committed `Notification` row. A socket receives only its own user's notices, inside its own company. No permission or scope rule changes.
- The client fetches the VAPID public key from the API (no `NEXT_PUBLIC_*`, no image rebuild).

## 1. Goal

When done, a signed-in person sees a new bell notice within about 2 seconds of it being saved, with no reload: the number on the bell changes, a pop-up (sonner toast) with **Open** appears (it can be turned off on that device), and the list in the popover shows it. Reading a notice in one tab or device updates the number everywhere else. When someone gives a person a lead (reassign, hand-over, or a new lead created for them), that person gets a "You were given a lead" notice, unless they gave it to themselves or turned these notices off. Under **Profile → Notifications**, a person can turn on push for this browser. After that, notices arrive as system notifications even when every tab is closed. Clicking one opens the right page. The same screen lists the person's devices (remove any of them), sends a test push, and chooses which kinds of notice go to push. When the live connection is down, the bell still refreshes every minute, as it does today.

## 2. Scope

### In

- Socket.IO gateway (namespace `/notifications`) in the existing server process, authenticated by the access cookie on the handshake (the handshake `auth.token` as a second choice, as HTTP takes the Bearer header). The session is checked again on a timer and before every emit, and the socket is closed at access-token expiry.
- A live feed that reads committed `Notification` rows from the database (a polling timer, like the reminder dispatcher; section 5.3) and sends them to the owner's sockets and push devices. No change in any module that writes notices: the reminder dispatcher (`InAppChannel`), Meta intake and alerts, proformas, quotations and online payments all work unchanged.
- `notification:read` live event after mark read and mark all read.
- New `NotificationKind` `LEAD_ASSIGNED`. Written by `LeadsService` inside the same transaction as the ownership change: reassign (direct), hand-over, and the create form when the owner is someone else.
- Per-person notice settings (`NotificationPreference`): turn off "You were given a lead" in the bell; push on or off for each kind.
- Web Push: `PushSubscription` model, opt-in per browser, VAPID env vars, the `web-push` package, service worker `client/public/sw.js`, device list and remove, test push, removal of expired subscriptions (404/410) and failing ones, a short fixed title and a link as the only content.
- Bell: poll every 5 minutes while the socket is connected and every minute while it is not, plus a refetch on reconnect and on focus (as today).
- Env validation, `docker-compose.yml`, `deploy/env.production.example`, `context/deploy.md` (websockets on the API host, VAPID keys), `code-standards.md` env table and approved list.

### Out

- Redis adapter, Redis throttling, more than one server process (feature 30). Section 5.3 works with several servers, but that is not tested here.
- "You were given a company / contact / deal / follow-up" notices (Q3). Leads from an import (Q2). A deal owner chosen at conversion (Q2).
- Any other live update (lists, boards, the dashboard refreshing by themselves) beyond invalidating the Leads list and Dashboard tags when a lead notice arrives (6.4).
- Email for lead assignment. WhatsApp or SMS channels.
- Client → server socket messages. The client only listens; mark read stays on HTTP.
- A Content-Security-Policy on staff pages (feature 30; see 5.12 for what it must allow).
- Editing reminder rules from the notification settings (rules stay in `/settings/reminders`).
- 28 Part B (fetch missed leads, health check).

## 3. Prisma changes

Two hand-written migrations, applied with `prisma migrate deploy` (code-standards). Never `migrate reset` or `db push`.

### 3.1 Migration 1: `20261231090000_add_lead_assigned_notification_kind`

`ALTER TYPE "NotificationKind" ADD VALUE 'LEAD_ASSIGNED';` alone (a new enum value cannot be used in the same transaction).

```prisma
enum NotificationKind {
  // ... existing values unchanged ...
  NEW_LEAD
  INTEGRATION_ATTENTION
  LEAD_ASSIGNED // feature 28c: someone gave you one or more leads
}
```

### 3.2 Migration 2: `20261231090100_add_push_and_notification_preferences`

**`Notification` (changed)**

```prisma
model Notification {
  // ... existing fields unchanged ...
  // Set once when the live feed claims this row for push (at most once, plan 28c 5.5).
  pushStartedAt DateTime? @db.Timestamptz(3)

  @@index([createdAt, id]) // the live feed reads by creation time (5.3)
}
```

**`NotificationPreference` (new)**: one row per person and kind that differs from the defaults (bell on, push on). No row = defaults.

```prisma
model NotificationPreference {
  id        String           @id @default(uuid()) @db.Uuid
  companyId String           @db.Uuid
  userId    String           @db.Uuid
  kind      NotificationKind
  inApp     Boolean          @default(true)
  push      Boolean          @default(true)
  updatedAt DateTime         @updatedAt @db.Timestamptz(3)

  company Company @relation(fields: [companyId], references: [id], onDelete: Restrict)
  user    User    @relation("NotificationPreferenceUser", fields: [userId], references: [id], onDelete: Restrict)

  @@unique([userId, kind])
  @@index([companyId])
}
```

Raw SQL CHECKs:

- `NotificationPreference_in_app_lockable`: `"inApp" OR "kind" = 'LEAD_ASSIGNED'` (only lead notices can leave the bell; reminders are governed by reminder rules, Meta and payment notices are work the person must see).
- `NotificationPreference_kind_staff`: `"kind" <> 'DOCUMENT_REQUEST'` (client-only subject, never in the app).
- `NotificationPreference_not_default`: `NOT ("inApp" AND "push")` (keeps the table sparse; the service deletes a row that returns to defaults).

**`PushSubscription` (new)**: one browser's push registration.

```prisma
model PushSubscription {
  id            String    @id @default(uuid()) @db.Uuid
  companyId     String    @db.Uuid
  userId        String    @db.Uuid
  // The push service URL. A capability URL: never returned by the API, never logged.
  endpoint      String
  // sha256 hex of endpoint: the unique key, and how the browser recognises "this device".
  endpointHash  String    @unique
  p256dh        String
  auth          String
  // First 16 hex characters of sha256(VAPID public key) at subscribe time (5.6).
  vapidKeyId    String
  // "Chrome on Windows"; built by the client, max 100.
  label         String?
  failureCount  Int       @default(0)
  lastSuccessAt DateTime? @db.Timestamptz(3)
  lastFailureAt DateTime? @db.Timestamptz(3)
  createdAt     DateTime  @default(now()) @db.Timestamptz(3)
  updatedAt     DateTime  @updatedAt @db.Timestamptz(3)

  company Company @relation(fields: [companyId], references: [id], onDelete: Restrict)
  user    User    @relation("PushSubscriptionUser", fields: [userId], references: [id], onDelete: Restrict)

  @@index([companyId, userId])
}
```

Raw SQL CHECKs:

- `PushSubscription_endpoint_https`: `"endpoint" LIKE 'https://%' AND char_length("endpoint") <= 1000`
- `PushSubscription_hash_format`: `"endpointHash" ~ '^[0-9a-f]{64}$'` and `"vapidKeyId" ~ '^[0-9a-f]{16}$'`
- `PushSubscription_keys_format`: `"p256dh" ~ '^[A-Za-z0-9_-]{86,88}={0,2}$'`, `"auth" ~ '^[A-Za-z0-9_-]{22,24}={0,2}$'`
- `PushSubscription_label_length`: `"label" IS NULL OR char_length("label") BETWEEN 1 AND 100`
- `PushSubscription_failures`: `"failureCount" >= 0`

Also add the back-relations on `Company` and `User`. `db-schema.md` gets the two models, the column and the kind (docs-keeper).

No trigger, no `NOTIFY` (Q1). Both tables are company-scoped and only `NotificationsModule` reads or writes them.

### 3.3 Seed

None. No defaults to seed (no row = defaults); no permission rows (all routes are the caller's own, like `/notifications` today).

## 4. API contract

All routes are `@AuthenticatedOnly()`: there is no permission module. Every route reads or writes only the caller's own rows (`userId` and `companyId` from the signed-in person), as the existing `NotificationsController` does. Envelope `{ success, data }` as usual. Fixed paths are declared before `:id`.

### 4.1 Shared wire types (`server/src/notifications/notifications.types.ts`, mirrored in `client/src/types/index.ts`)

```ts
// NotificationKind gains 'LEAD_ASSIGNED'.

export type PushConfig = {
  /** False when the VAPID variables are not set: push is off on this server. */
  enabled: boolean;
  /** Base64url VAPID public key (applicationServerKey); null when off. */
  publicKey: string | null;
};

export type PushDevice = {
  id: string;
  label: string | null;
  /** sha256 hex of the endpoint; the client hashes its own endpoint to find "this device". */
  endpointHash: string;
  createdAt: string;
  lastSuccessAt: string | null;
  /** failureCount > 0. */
  failing: boolean;
};

export type PushTestResult = { sent: number; removed: number; failed: number };

export type NotificationPreferenceItem = {
  kind: NotificationKind; // every kind except DOCUMENT_REQUEST, in a fixed order
  inApp: boolean;
  push: boolean;
  /** True for every kind except LEAD_ASSIGNED: the bell cannot be turned off. */
  inAppLocked: boolean;
};

export type NotificationPreferences = { items: NotificationPreferenceItem[] };

// Socket events (server → client only), namespace /notifications
export type LiveNotificationNew = { item: NotificationItem; unreadCount: number };
export type LiveNotificationRead = { ids: string[] | null /* null: all */; unreadCount: number };
export type LiveSessionEnded = { reason: 'RENEW' | 'ENDED' };

// Push message (server → service worker), JSON, encrypted by web-push
export type PushMessage = {
  v: 1;
  id: string;               // notification id, also the notification tag
  kind: NotificationKind;
  title: string;            // fixed wording per kind (5.7), never record names or amounts
  body: string;             // fixed: "Open Vista to see it."
  link: string | null;      // the notification's app path (ids only)
};
```

### 4.2 Routes (`server/src/notifications/push.controller.ts` and `notification-preferences.controller.ts`, base `/notifications`)

| Method | Path | Guard | Body / query | Response `data` | Errors |
| --- | --- | --- | --- | --- | --- |
| GET | `/notifications/push/config` | `@AuthenticatedOnly()` | none | `PushConfig` | 401 |
| GET | `/notifications/push/devices` | `@AuthenticatedOnly()` | none | `{ items: PushDevice[]; total: number; page: 1; limit: 10 }` (newest first, caller's only) | 401 |
| POST | `/notifications/push/devices` | `@AuthenticatedOnly()` | `SavePushDeviceDto` | `PushDevice` (201 on insert, 200 when the endpoint already existed) | 400 validation or endpoint host not allowed ("This browser's push service is not supported"); 409 "Push notifications are not set up on this server"; 409 "Push is on for 10 devices. Remove one first."; 401 |
| DELETE | `/notifications/push/devices/:id` | `@AuthenticatedOnly()` | `ParseUUIDPipe` + `EmptyBodyDto` | `{ id: string }` | 404 "Device not found" (not the caller's, other company, or gone); 401 |
| POST | `/notifications/push/test` | `@AuthenticatedOnly()`, throttled 3 per minute per user (existing `@nestjs/throttler`, in memory) | `EmptyBodyDto` | `PushTestResult` | 409 push off; 409 "Turn on push on this device first" (no devices); 429; 401 |
| GET | `/notifications/preferences` | `@AuthenticatedOnly()` | none | `NotificationPreferences` | 401 |
| PUT | `/notifications/preferences` | `@AuthenticatedOnly()` | `UpdateNotificationPreferencesDto` | `NotificationPreferences` | 400 validation; 400 field error `items.N.inApp` "This notice always shows in the bell"; 401 |

The existing four routes (`GET /notifications`, `GET /notifications/unread-count`, `POST /notifications/read-all`, `POST /notifications/:id/read`) keep their contract. After a successful mark, the service also emits `notification:read` (5.4).

The device list is a fixed single page (cap 10) but still returns `{ items, total, page, limit }`.

### 4.3 DTOs (`server/src/notifications/dto/`)

```ts
// save-push-device.dto.ts
export class PushKeysDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{86,88}={0,2}$/) p256dh!: string; // service: decodes to 65 bytes, first byte 0x04
  @IsString() @Matches(/^[A-Za-z0-9_-]{22,24}={0,2}$/) auth!: string;   // service: decodes to 16 bytes
}
export class SavePushDeviceDto {
  @IsString() @MaxLength(1000)
  @IsUrl({ protocols: ['https'], require_protocol: true, require_tld: true, allow_underscores: false })
  @IsPushEndpoint()            // common/validators: host on PUSH_ENDPOINT_HOSTS, port 443 or none, no userinfo
  endpoint!: string;
  @ValidateNested() @Type(() => PushKeysDto) keys!: PushKeysDto;
  @IsOptional() @Transform(trim) @IsString() @Length(1, 100) @Matches(/^[^\p{Cc}]*$/u)
  label?: string;
}
```

Not accepted: `expirationTime` (the client builds the body from `subscription.toJSON()` and sends only `endpoint`, `keys`, `label`; `forbidNonWhitelisted` rejects anything else).

`PUSH_ENDPOINT_HOSTS` (constant, suffix match on the hostname): `fcm.googleapis.com`, `.push.services.mozilla.com`, `.notify.windows.com`, `.push.apple.com`, `web.push.apple.com`. This blocks a signed-in user from making the server POST to any other URL (SSRF). A browser whose push service is not on the list gets the 400 above. The list is changed only in code, with a test.

```ts
// update-notification-preferences.dto.ts
export class NotificationPreferenceItemDto {
  @IsIn(PREFERENCE_KINDS) kind!: NotificationKind; // all kinds except DOCUMENT_REQUEST
  @IsBoolean() inApp!: boolean;
  @IsBoolean() push!: boolean;
}
export class UpdateNotificationPreferencesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ArrayUnique((i: NotificationPreferenceItemDto) => i.kind)
  @ValidateNested({ each: true }) @Type(() => NotificationPreferenceItemDto)
  items!: NotificationPreferenceItemDto[];
}
```

Kinds left out of `items` are unchanged.

### 4.4 Socket.IO contract

- URL: the API origin (`NEXT_PUBLIC_API_BASE_URL`), default path `/socket.io/`, namespace `/notifications`. Transports `websocket` first, `polling` as fallback.
- Handshake: the browser sends the `vista_at` cookie (`withCredentials: true`; app and API are same-site, the cookie is `SameSite=Lax`, host-only on the API host, path `/`). Second choice: `auth: { token }` with the in-memory access token (the same order as HTTP's `extractAccessToken`: cookie, then Bearer).
- Origin: `allowRequest` accepts only `Origin` exactly equal to `CLIENT_URL` (Socket.IO's `cors` option does not stop WebSocket upgrades, so this closes cross-site WebSocket hijacking). No Origin = refused.
- Connection errors (namespace middleware, `connect_error` on the client, `err.message`): `UNAUTHORIZED` (no token, bad or expired token, session revoked or expired, user inactive or wrong company), `TOO_MANY_CONNECTIONS` (more than `LIVE_MAX_SOCKETS_PER_USER`). An Origin refusal is an HTTP 403 at the engine level.
- Server → client events: `notification:new` (`LiveNotificationNew`), `notification:read` (`LiveNotificationRead`), `session:ended` (`LiveSessionEnded`, then the server disconnects the socket).
- Client → server events: none. No `@SubscribeMessage` handlers exist; `maxHttpBufferSize` is 10 kB.
- Rooms: each socket joins `user:{userId}` only. `socket.data = { userId, companyId, sessionId, expiresAt }` is set by the server from the verified token; nothing comes from the client.

## 5. Service rules

### 5.1 Module layout and boundaries

All new server code sits in `server/src/notifications/` (architecture: "the signed-in person's in-app notifications"). `NotificationsService` stays the only reader and writer of `Notification`; the new tables are only read and written by `NotificationsModule` services.

| File | Job |
| --- | --- |
| `live/live-io.adapter.ts` | `IoAdapter` subclass: CORS `{ origin: CLIENT_URL, credentials: true }`, `allowRequest` Origin check, `serveClient: false`, `maxHttpBufferSize`, ping interval and timeout, `cookieParser()` on `io.engine.use`. Wired in `configureApp` (`app.setup.ts`) with `app.useWebSocketAdapter`, so e2e tests get it too |
| `live/notifications.gateway.ts` | `@WebSocketGateway({ namespace: '/notifications' })`. Auth middleware in `afterInit`, rooms, per-user socket cap, expiry timer, `emitToUser` |
| `live/live-sessions.service.ts` | Session sweep timer (5.2) |
| `live/socket-token.ts` | Pure: picks the token from cookies, then `handshake.auth.token` |
| `live/notification-feed.service.ts` | The feed timer (5.3): reads new rows through `NotificationsService`, emits, hands rows to push |
| `push/push.service.ts` | The only file that imports `web-push`. Sends, handles answers (5.6) |
| `push/push-devices.service.ts` | Device routes, cleanup |
| `push/push-endpoint.ts` | Pure: endpoint allowlist, key decoding, `endpointHash`, `vapidKeyId` |
| `push/push-message.ts` | Pure: `PushMessage` from a notification (5.7) |
| `notification-preferences.service.ts` | Preference routes; `mutedInApp(tx, userId, kind)`; `pushAllowed(userIds, kind)` |

`NotificationsModule` imports `AuthModule` (for `AuthService`) and `UsersModule` (for `recipientFor`). Neither imports `NotificationsModule`, so there is no cycle. `LeadsModule` imports `NotificationsModule`.

New `AuthService` methods (auth owns `RefreshSession` and token checks):

- `authenticateAccessToken(token: string): Promise<{ user: AuthUser; sessionId: string; expiresAt: Date }>`: verifies HS256 and `exp` with the existing `JwtService`, then runs `loadAuthUser` (session not revoked and not expired, `sub` matches, user active, company and role company match). Throws `UnauthorizedException`.
- `liveSessions(sessionIds: string[]): Promise<Map<string, { userId: string; companyId: string; rotated: boolean }>>`: one query. A session is live when `revokedAt` is null, `expiresAt` is in the future, the user is active and the role is in the user's company. `rotated` is true for a session that was revoked with `replacedById` set (a token refresh), so the client is told `RENEW` rather than `ENDED`. Those sessions are not live.

### 5.2 Socket authentication and session lifetime

1. **Handshake.** Pick the token (cookie, then `auth.token`), then `authenticateAccessToken`. On success, join `user:{id}` and set `socket.data`. When the user already has `LIVE_MAX_SOCKETS_PER_USER` sockets, refuse with `TOO_MANY_CONNECTIONS`. Logs carry the user id and the reason code only, never the token or cookie.
2. **Token expiry.** A per-socket timer at the JWT `exp` (at most `ACCESS_TOKEN_TTL_SECONDS`, 15 min) emits `session:ended { reason: 'RENEW' }` and disconnects. The client renews over HTTP and reconnects (6.3).
3. **Session sweep.** Every `LIVE_SESSION_SWEEP_MS` (15 s), one batched `liveSessions` call for every connected `sessionId`. A socket whose session is no longer live gets `session:ended` (`RENEW` if rotated, else `ENDED`) and is disconnected. This covers logout (the refresh session is revoked), password change, password reset, a deactivated user (`revokeUserCredentials` with `sessions: true`) and refresh-token reuse detection, within 15 seconds. No change to `UsersService` or `AuthService.logout` is needed.
4. **Before every emit.** The feed and the read events check the target sockets' sessions with `liveSessions` (one query per user batch) and skip sockets that are no longer live. So no notice reaches a revoked or deactivated session, even inside the 15-second sweep window.
5. **Logout from this tab.** The client closes its socket before calling `/auth/logout` (6.3), so the normal path does not depend on the sweep.
6. **Role change.** Sockets stay open. A socket only ever carries notices addressed to its own user. Each notice was checked against the recipient's permissions when it was written (by its resolver or writer), as the bell list is today. `liveSessions` re-reads the user on every sweep, so a later deactivation still applies.
7. **Company.** `socket.data.companyId` comes from the verified session. The feed emits a row only to sockets where `socket.data.userId === row.userId && socket.data.companyId === row.companyId`.

### 5.3 The live feed (`NotificationFeedService`)

A database-polled timer like `ReminderDispatcherService` and `FileCleanupService`. It is an `unref`'d timer with one run at a time, stopped on shutdown and never started in tests. First run 5 s after start, then every `NOTIFICATION_FEED_POLL_MS` (2 s). It runs only while at least one socket is connected or push is configured.

1. At start, the cursor is the database clock (`SELECT now()` through `PrismaService`), so nothing older is sent.
2. Each run calls `NotificationsService.feedSince(cursor - NOTIFICATION_FEED_OVERLAP_MS, NOTIFICATION_FEED_BATCH)`. It selects `id, companyId, userId, kind, createdAt` where `createdAt > since`, ordered by `createdAt, id`. The overlap (150 s) is longer than any transaction may run (`IMPORT_TX_OPTIONS.timeout` 120 s + 30 s). Postgres sets `createdAt` (`now()`) at transaction start, so a row from a long transaction becomes visible after the cursor has moved past its `createdAt`; the overlap still catches it. Ids already handled are kept in an in-memory set, pruned when older than the overlap. **Only committed rows are visible to this query, so a rolled-back notice is never emitted or pushed.**
3. For each new row: if its user has connected sockets, load the full `NotificationItem` and the user's unread count (both through `NotificationsService`, filtered by `companyId` and `userId`). Check the sessions (5.2.4), then emit `notification:new`.
4. Rows are then handed to push (5.6). Push and emit failures are caught and logged per row (`[notifications:feed]`, ids and counts only); one failure never stops the run.
5. Gaps: notices written while the server was stopped are not emitted (the bell's refetch on reconnect shows them) and are not pushed (`PUSH_MAX_AGE_MS`).

Why polling rather than Postgres `LISTEN/NOTIFY`: see Q1.

### 5.4 Read events

After `markRead` (only when it changed a row) and `markAllRead` (when `count > 0`), `NotificationsService` calls `gateway.emitRead(user, ids | null)`. The payload carries the new unread count, and it goes to every socket of that user (other tabs and devices). These run on autocommit writes, so the emit happens after the update is saved. Errors are caught and logged; the HTTP answer is unchanged.

### 5.5 Push claim (at most once)

For each new feed row:

1. Skip when push is off, when `kind = DOCUMENT_REQUEST`, or when the row is older than `PUSH_MAX_AGE_MS` (10 min, by the database clock).
2. Load the user's devices with the current `vapidKeyId` (one query for the batch's user ids). Skip when there are none.
3. Skip when `NotificationPreference.push = false` for `(userId, kind)`.
4. Check the recipient with `UsersService.recipientFor(companyId, userId)`: active and in the company, otherwise skip.
5. Claim with `NotificationsService.claimPush(id)`: `updateMany where { id, pushStartedAt: null } data { pushStartedAt: now }`, which must update exactly one row. A run that loses the claim (another server later, or a repeat after the overlap) sends nothing. Push is at most once per notice per device. A failed send is not retried; the bell still holds the notice.

### 5.6 Sending (`PushService`)

- `web-push.sendNotification(subscription, JSON.stringify(message), { vapidDetails, TTL: PUSH_TTL_SECONDS (86,400), urgency: 'normal', timeout: PUSH_TIMEOUT_MS (10 s) })`. A notice's devices are sent to in parallel (at most 10). Every call is wrapped in try/catch.
- Answers: 2xx sets `lastSuccessAt` and `failureCount = 0`. 404 or 410 (expired or unsubscribed) deletes the device. 401 or 403 (VAPID key mismatch) deletes the device. 400 or 413 are logged with the status only. 429, 5xx and network errors set `failureCount + 1` and `lastFailureAt`, and the device is deleted at `PUSH_MAX_CONSECUTIVE_FAILURES` (10).
- Logs carry the device id, the notification id and the HTTP status only. Never the endpoint (a capability URL), the keys, the title or the link.
- **Cleanup** (`PushDevicesService`, the same kind of timer: 60 s after start, then every 6 hours) deletes devices whose user is inactive, whose `vapidKeyId` differs from the current key, or whose `failureCount >= PUSH_MAX_CONSECUTIVE_FAILURES`.
- **Save device** (`POST /notifications/push/devices`):
  1. 409 when push is off.
  2. Decode and check the keys (400 field error `keys.p256dh` / `keys.auth`).
  3. Compute `endpointHash` and `vapidKeyId`.
  4. In one transaction, find the device by `endpointHash`. When it exists, it moves to the caller (`userId` and `companyId`), with keys, label and `vapidKeyId` refreshed and failures reset. That browser is now signed in as this person: a shared browser must not keep receiving the previous person's notices. Otherwise, when the caller already has 10 devices (counted under `pg_advisory_xact_lock` on `push-devices:{userId}`), answer 409. Otherwise insert.
- **Remove**: delete where `{ id, userId, companyId }`; 404 when nothing was deleted.
- **Test**: one `PushMessage` with `id` = a fresh uuid, `kind` `FOLLOW_UP_DUE` and title "Test notification", sent to the caller's current-key devices. No `Notification` row is written.
- **Changing the VAPID keys** turns push off on every device. The next app load re-subscribes silently wherever the permission is still granted (6.6).

### 5.7 Push content

Only a fixed title per kind, a fixed body and the notice's link (an app path with ids, already made safe by `safeLink`). Never the stored title or body: those can name clients, leads or amounts, and system notifications show on lock screens. `push-message.ts` maps every kind with an exhaustive `switch` (`never` check):

| Kind | Title |
| --- | --- |
| `FOLLOW_UP_DUE` | A follow-up is due |
| `QUOTATION_EXPIRY` | A quotation is about to expire |
| `QUOTATION_NO_RESPONSE` | A quotation has had no reply |
| `QUOTATION_ACCEPTED` | A quotation was accepted |
| `PAYMENT_RECEIVED` | A payment came in |
| `PROFORMA_ATTENTION` | A proforma needs you |
| `PAYMENT_DUE` | A payment is due |
| `PAYMENT_OVERDUE` | A payment is late |
| `SERVICE_DUE` | Service work is due |
| `SERVICE_OVERDUE` | Service work is late |
| `DOCUMENT_REQUEST` | never sent (returns null) |
| `NEW_LEAD` | A new lead to assign |
| `INTEGRATION_ATTENTION` | An integration needs attention |
| `LEAD_ASSIGNED` | You were given a lead |

Body for all: "Open Vista to see it." (product name pending, project-overview open decision). The payload is encrypted end to end by Web Push (aes128gcm); the push service never sees it.

### 5.8 Lead assignment notices (`LEADS`)

Written by `LeadsService` with `NotificationsService.create(input, tx)` inside the transaction that changes the owner. A rolled-back move (409, deadlock retry, `noRecordsMoved`) leaves no notice. The feed only sees the row after commit.

| Path | Notifies? | Where |
| --- | --- | --- |
| Reassign, direct (`POST /records/reassign`, `LEADS`) | Yes, one notice per operation | `LeadsService.reassign` after `recordMoves`, for `moved` |
| Hand-over (`POST /records/hand-over`, `LEADS`) | Yes, one notice per call (each call moves up to 500) | the same method (`via = 'HANDOVER'`) |
| Create form with `ownerId` ≠ the creator (`LEADS.assign`) | Yes | `LeadsService.createWithin` |
| Import with "Assigned to" | No (Q2) | `importWithin` unchanged |
| Meta intake | Already `NEW_LEAD` to the holding person; no second notice | unchanged |
| Conversion | No: it never changes a lead's owner (Q2) | unchanged |
| Keep with (`keep-owner`), undo conversion | No: no owner change | unchanged |
| Self-assignment (new owner = the actor) | Never | check before writing |

Recipient check, inside the transaction:

1. `UsersService.recipientFor(companyId, newOwnerId, tx)` must return someone active.
2. That person must have `hasPermission(access, LEADS, 'view')` and `isInScope(access, LEADS, newOwnerId)`.
3. `NotificationPreferencesService.mutedInApp(tx, userId, 'LEAD_ASSIGNED')` must be false.

Otherwise no notice.

Message (rendered for the recipient, who owns the leads, so naming them is allowed):

- One lead: title `"{actor.name} gave you a lead"`, body `"{lead name}"` plus `" · {company name}"` when set, link `/leads/{id}`.
- Several: title `"{actor.name} gave you {n} leads"`, body the first `LEAD_ASSIGNED_NAMES_MAX` (5) names, one per line, plus `"and {n-5} more"`. The link is `/leads?owner={recipientId}`.
- `dedupeKey`: `lead-assigned:{operationId}`, where `operationId` is a uuid made inside the transaction callback (a deadlock retry makes a new one; the rolled-back attempt left nothing). For the create form: `lead-assigned:create:{leadId}`.

`NotificationsService.create` gains the generic mute check: when a `NotificationPreference` row has `inApp = false` for `(userId, kind)`, it writes nothing and returns false. The CHECK means only `LEAD_ASSIGNED` can be muted, so reminder, Meta and payment notices are unaffected.

### 5.9 Preferences

- `GET`: every kind except `DOCUMENT_REQUEST`, in a fixed order (follow-ups, leads, quotations, proformas, payments, service work, integrations), with stored values or the defaults, and `inAppLocked`.
- `PUT`: one transaction. For each item, `inApp = false` on a locked kind gives the 400 field error. Then upsert, or delete when both are true. Returns the full list.

### 5.10 Invariants from `architecture.md` that apply

- "Controllers contain no Prisma calls and no business logic." The gateway has no Prisma calls: it calls `AuthService` and `NotificationsService`.
- "Every service method that touches owned records takes the current user and applies company + permission scope — never return unscoped data and rely on the frontend to filter." Device and preference routes filter by the caller's `userId` and `companyId`. The feed has no current user: it filters by the row's `userId` and `companyId` and checks each session, as the dispatcher does with `recipientFor`.
- "`PrismaService` is the only way modules touch the database." The feed polls through Prisma; no raw `pg` connection (Q1).
- "Every `POST`/`PATCH`/`DELETE` has a `class-validator` DTO." Every new route has one (`EmptyBodyDto` where there is no body).
- "A record has exactly one owner; ownership changes go through the reassign flow and write `AuditLog`." Unchanged; the notice is written in the same transaction as the existing `lead.reassigned` rows.
- "Reminder and notification fan-out is idempotent through `(userId, dedupeKey)`." Lead notices use `ON CONFLICT DO NOTHING` through `NotificationsService.create`; push is claimed once with `pushStartedAt`.
- "External calls (storage, queue, email) are wrapped in try/catch; one failure never crashes a whole request." Every push send, emit and feed step is wrapped.
- "Reminder events are deduplicated by `dedupeKey` and re-validated at send time … each recipient is loaded and checked as that user (`UsersService.recipientFor`…)". The push path rechecks the recipient (5.5.4).
- "Frontend components never call `fetch`/`axios` directly; Redux slices never hold server data." All HTTP goes through RTK Query. The socket lives in a provider and writes into the RTK Query cache (`updateQueryData`), not into a slice. The service worker is not a component; it makes no API calls.
- "Every RTK Query mutation defines correct `invalidatesTags`." See 6.2.
- code-standards: "Job logs carry counts, ids and reasons only." This applies to the feed, push and cleanup logs.
- code-standards: "Every scheduled/BullMQ processor is idempotent and safe to run twice." The feed uses the seen-set and the push claim; cleanup deletes are idempotent.

### 5.11 Domain events and AuditLog

- No domain events emitted or consumed (`@nestjs/event-emitter` stays unused).
- No new `AuditLog` rows. Notices, push devices and notice settings are personal settings, not business records, like marking a notice read today. The existing `lead.reassigned` and `lead.created` rows are unchanged.

### 5.12 Environment and deploy

`common/config/env.ts` gains `readPushConfig(source, problems): PushConfig | null` and `Env.push`:

- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` are set all three or none. None = push off (`GET /notifications/push/config` returns `enabled: false`; the server logs `[notifications:push] off` once at start). They are optional in production too (Q11).
- Public key: base64url that decodes to 65 bytes starting `0x04`. Private key: base64url that decodes to 32 bytes. Subject: `mailto:` followed by an email, or an `https://` URL. Problems name the variable, never the value.
- The client reads the public key from `GET /notifications/push/config` at run time. **No `NEXT_PUBLIC_VAPID_*` variable, and no client rebuild** when the keys are set or changed.
- `docker-compose.yml` → `server.environment`: `VAPID_PUBLIC_KEY: ${VAPID_PUBLIC_KEY:-}`, `VAPID_PRIVATE_KEY: ${VAPID_PRIVATE_KEY:-}`, `VAPID_SUBJECT: ${VAPID_SUBJECT:-}`.
- `deploy/env.production.example`: a new "Browser push (all three or none; empty = push off)" section with blank values. It notes how to generate the keys (`docker compose run --rm --no-deps server npx web-push generate-vapid-keys`) and that changing them makes every device turn push on again (silently when the permission is still granted).
- `server/.env.example`: the same three lines, commented.
- `code-standards.md` env table: one row for the three variables.
- `context/deploy.md`:
  - Nginx Proxy Manager → API host → **Websockets Support on** (already listed; mark it required for live notices).
  - Socket.IO pings every 25 s, inside NPM's default 60 s read timeout, so no custom Nginx config is needed.
  - The app host needs no websockets.
  - VAPID generation and where to paste the keys; `docker compose up -d server` applies them (no client rebuild).
- CSP: the staff pages have no Content-Security-Policy today. `next.config.ts` sets one only on `/q` and `/p`, which never open a socket, so nothing changes now. Feature 30, when it adds a CSP to staff pages, must allow `connect-src https://{API_HOST} wss://{API_HOST}` and `worker-src 'self'`. A note goes into the feature 30 entry in `build-plan.md` (docs-keeper).
- `client/next.config.ts` `headers()` gains `/sw.js`: `Cache-Control: no-cache, no-store, must-revalidate`, `Content-Type: application/javascript; charset=utf-8`, `Content-Security-Policy: default-src 'self'; script-src 'self'` (from the Next.js PWA guide in `node_modules/next/dist/docs/app/guides/progressive-web-apps.md`).

### 5.13 Constants (`server/src/common/constants.ts`; client mirrors marked UI)

```ts
export const LIVE_NAMESPACE = '/notifications';                // UI
export const LIVE_MAX_SOCKETS_PER_USER = 20;
export const LIVE_SESSION_SWEEP_MS = 15_000;
export const LIVE_PING_INTERVAL_MS = 25_000;
export const LIVE_PING_TIMEOUT_MS = 20_000;
export const LIVE_MAX_HTTP_BUFFER_BYTES = 10_000;
export const NOTIFICATION_FEED_FIRST_RUN_MS = 5_000;
export const NOTIFICATION_FEED_POLL_MS = 2_000;
export const NOTIFICATION_FEED_OVERLAP_MS = 150_000;           // > IMPORT_TX_OPTIONS.timeout
export const NOTIFICATION_FEED_BATCH = 500;
export const PUSH_MAX_AGE_MS = 10 * 60_000;
export const PUSH_TTL_SECONDS = 86_400;
export const PUSH_TIMEOUT_MS = 10_000;
export const PUSH_MAX_DEVICES_PER_USER = 10;                    // UI
export const PUSH_MAX_CONSECUTIVE_FAILURES = 10;
export const PUSH_CLEANUP_FIRST_RUN_MS = 60_000;
export const PUSH_CLEANUP_INTERVAL_MS = 6 * 60 * 60_000;
export const PUSH_LABEL_MAX_LENGTH = 100;                       // UI
export const PUSH_ENDPOINT_MAX_LENGTH = 1000;
export const PUSH_ENDPOINT_HOSTS = ['fcm.googleapis.com', '.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com', 'web.push.apple.com'] as const;
export const PUSH_TEST_THROTTLE = { limit: 3, ttl: 60_000 } as const;
export const LEAD_ASSIGNED_NAMES_MAX = 5;
```

Client only (`client/src/lib/constants.ts`): `BELL_POLL_CONNECTED_MS = 300_000`, `BELL_POLL_OFFLINE_MS = 60_000`, `LIVE_REAUTH_MIN_GAP_MS = 60_000`, `LIVE_RECONNECT_DELAY_MS = 1_000`, `LIVE_RECONNECT_DELAY_MAX_MS = 30_000`.

### 5.14 Dependencies

Add to the `code-standards.md` approved list **before** installing (orchestrator):

- Server: `web-push` (Web Push protocol, VAPID signing and payload encryption; imported only by `notifications/push/push.service.ts`); dev: `@types/web-push`.
- Already approved and installed, now used: `@nestjs/websockets` (under "`@nestjs/*` core"), `@nestjs/platform-socket.io`, `socket.io` (server); `socket.io-client` (client). The code-standards note "(live notifications, later; the bell polls every minute today)" is updated.
- No new client package: the service worker is plain JavaScript in `public/`, and the push API is native.

## 6. Frontend contract

### 6.1 Types and helpers

- `client/src/types/index.ts`: `NotificationKind` gains `"LEAD_ASSIGNED"`; add every type in 4.1.
- `client/src/lib/notifications.ts`: `NOTIFICATION_KIND_LABELS` (exhaustive; used by the settings table), `PREFERENCE_GROUPS` (the fixed order of 5.9), and `kindApplies(me, kind)`. The last one is presentation only: it hides rows a person can never receive, for example `INTEGRATION_ATTENTION` without `INTEGRATIONS.configure` or `NEW_LEAD` / `LEAD_ASSIGNED` without `LEADS.view`.
- `client/src/lib/push.ts`: `isPushSupported()` (serviceWorker, PushManager and Notification present; on iPhone and iPad also standalone display mode), `urlBase64ToUint8Array`, `endpointHash(endpoint)` (SHA-256 hex with `crypto.subtle`), `deviceLabel()` ("Chrome on Windows"; max 100 characters), `samePublicKey(subscription, publicKey)`.
- `client/src/lib/live.ts`: `createLiveSocket(getToken)`. It returns the socket.io-client socket, loaded with a dynamic `import("socket.io-client")`, with `withCredentials: true`, `transports: ["websocket", "polling"]`, `auth: (cb) => cb({ token: getToken() ?? undefined })` (so every reconnect uses the latest token), and reconnection delays from the constants with `randomizationFactor: 0.5`.

### 6.2 `client/src/store/api/notificationsApi.ts` (extend; no new tag type)

| Endpoint | Kind | Request | Tags |
| --- | --- | --- | --- |
| `getUnreadNotifications` | query | unchanged | provides `Notification:COUNT` |
| `listNotifications` | query | unchanged | provides `Notification:LIST` |
| `markNotificationRead`, `markAllNotificationsRead` | mutation | unchanged | invalidates `COUNT`, `LIST` |
| `getPushConfig` | query | `GET /notifications/push/config` | provides `Notification:PUSH_CONFIG` |
| `listPushDevices` | query | `GET /notifications/push/devices` | provides `Notification:PUSH_DEVICES` |
| `savePushDevice` | mutation | `POST /notifications/push/devices` | invalidates `PUSH_DEVICES` |
| `removePushDevice` | mutation | `DELETE /notifications/push/devices/:id` | invalidates `PUSH_DEVICES` |
| `sendTestPush` | mutation | `POST /notifications/push/test` `{}` | invalidates `PUSH_DEVICES` (last success changes) |
| `getNotificationPreferences` | query | `GET /notifications/preferences` | provides `Notification:PREFERENCES` |
| `updateNotificationPreferences` | mutation | `PUT /notifications/preferences` | invalidates `PREFERENCES` |

Uses the existing `Notification` tag type with new ids (code-standards tag list unchanged).

### 6.3 Live connection: `client/src/components/notifications/LiveNotifications.tsx`

A provider mounted once inside the protected `AppShell`, around the header and content. It exposes `useLiveStatus(): "connecting" | "connected" | "offline"` through a React context (client UI state, not server data).

- Connects when `auth.accessToken` is set; disconnects on unmount and when signed out.
- `notification:new`:
  1. `notificationsApi.util.updateQueryData("getUnreadNotifications", undefined, d => { d.count = unreadCount; d.latest = { id, title, link, createdAt } })`. The bell's existing toast effect then shows the pop-up; no second toast path.
  2. `invalidateTags([{ type: "Notification", id: "LIST" }])`.
  3. For `NEW_LEAD` and `LEAD_ASSIGNED`, also invalidate `{ type: "Lead", id: "LIST" }` and `Dashboard`.
- `notification:read`: patch `count`. With `ids`, patch `readAt` in the cached list pages; with `null`, invalidate `LIST`.
- `connect` after the first: refetch the unread count (`forceRefetch`) and invalidate `LIST`, which covers anything missed while offline.
- `session:ended` or `connect_error` `UNAUTHORIZED`: at most once per `LIVE_REAUTH_MIN_GAP_MS`, run `getUnreadNotifications` with `forceRefetch`. It goes through `baseQueryWithReauth`, so a 401 refreshes the cookie, and a failed refresh signs the person out. If the person is still signed in afterwards, call `socket.connect()`. Without this, Socket.IO does not reconnect after a middleware refusal.
- `TOO_MANY_CONNECTIONS`: stay offline (polling) for that tab.
- When `auth.accessTokenExpiresAt` changes (a refresh), reconnect so the socket uses the new session.
- Sign out: `useSignOut` first removes this device's push (6.6, at most 3 s, best effort), then closes the socket, then calls `logout` (Q6).
- Service worker messages (`{ type: "open", link }`, from a notification click on an uncontrolled tab): `router.push(link)` after the same safe-path check as `safeLink` (starts with `/`, not `//`).

### 6.4 Bell changes (`NotificationBell`)

- `pollingInterval`: `useLiveStatus() === "connected" ? BELL_POLL_CONNECTED_MS : BELL_POLL_OFFLINE_MS`. `skipPollingIfUnfocused` and `refetchOnFocus` are kept.
- Toast only when the device choice "Pop-up messages" is on: `useStoredChoice("notifications.popups", ["on", "off"], "on")` (existing hook). The rest of the toast logic is unchanged (first answer is the baseline; none while the popover is open).
- Popover footer hint, only when push is supported, `PushConfig.enabled`, `Notification.permission === "default"`, and not dismissed on this device: "Get notices with the app closed" → `/profile#notifications`, with a dismiss button (`useStoredChoice`).

### 6.5 Profile → Notifications (`/profile`, anchor `#notifications`)

`/profile` (laid out by plan 28d as `ProfileView`) gains `NotificationSettings` as one more full-width `ContentSurface` at the bottom of `ProfileView`, with `id="notifications"` (updated 2026-12-25 after plan 28d was answered). New components in `client/src/components/notifications/`:

| Component | What |
| --- | --- |
| `NotificationSettings` | Section heading "Notifications" and the three blocks below. Loading: `Skeleton` rows. Error: inline `Alert` with Retry |
| `PushDeviceSwitch` | "Push on this device" `Switch` with status text. Possible states: **Not supported here**, on iPhone and iPad with "Add Vista to your Home Screen first" (Q8). **Not set up on this server** (`enabled: false`, switch disabled). **Blocked in the browser settings** (permission denied, switch disabled, how-to text). **On** / **Off**. Turning it on asks permission (user gesture), registers `/sw.js` (scope `/`), subscribes with `userVisibleOnly: true` and the fetched key, then `savePushDevice`. Turning it off unsubscribes, then `removePushDevice`. Errors become a toast using the API message. "Send a test" `Button` (secondary) when on |
| `PushDeviceList` | Compact `Table`: label ("This device" badge when `endpointHash` matches), added, last delivered, "Not delivering" badge when `failing`, Remove (`AlertDialog` confirm). Empty: "Push is not on for any device." |
| `NotificationKindTable` | Rows by `PREFERENCE_GROUPS`, filtered by `kindApplies`. Columns "Bell" and "Push", each a `Switch`. Bell is disabled with a tooltip "Always shown" when `inAppLocked`. Each change saves with `updateNotificationPreferences` (one item), shows a pending state on that switch and undoes on error. Also a device-local "Pop-up messages in the app" `Switch` above the table |

Hook `client/src/hooks/usePushDevice.ts`: support, permission, current subscription, the matching device, `turnOn`, `turnOff`, `sync`.

shadcn primitives: `switch`, `table`, `badge`, `button`, `alert`, `alert-dialog`, `skeleton` and `tooltip` are all installed. **Nothing to install.**

`PermissionGate`: none. Every signed-in person manages their own notices; `kindApplies` only hides rows (presentation, never a security check).

### 6.6 Service worker and sync (`client/public/sw.js`, plain JavaScript)

- `push`: parse JSON. Drop anything that is not `v === 1` with string `title`. Make `link` safe: it must start with `/` and not with `//`, otherwise use `/dashboard`. Unless a focused window client of this origin exists (Q7), `showNotification(title, { body, tag: id, data: { link } })`. On WebKit it always shows (Q7).
- `notificationclick`: close it. Focus an existing window client and `navigate(link)` when it is controlled, else `postMessage({ type: "open", link })`. With no window open, `clients.openWindow(link)`. The notice is not marked read (Q10).
- No `fetch` handler (no offline caching) and no API calls from the worker.
- `pushsubscriptionchange`: nothing. The app re-syncs on the next load.
- **Sync on app load** (inside `LiveNotifications`, once per load). When push is supported, the permission is granted and the server has push on:
  1. Get the current subscription.
  2. When it was made with a different public key, unsubscribe and subscribe again (no prompt: the permission is already granted).
  3. `savePushDevice` (an upsert: it also moves a shared browser to the person now signed in).
  4. When the server has push off, do nothing.

### 6.7 Registry and docs (docs-keeper)

- `ui-registry.md`: new entries `LiveNotifications`, `NotificationSettings`, `PushDeviceSwitch`, `PushDeviceList`, `NotificationKindTable`; `NotificationBell` notes updated (live first, polling fallback, device pop-up choice, footer hint).
- `ui-rules.md` bell line: "polled every minute" becomes "live, with a 5-minute poll while connected and a 1-minute poll while not".
- `architecture.md`: the feed and push flow; the reassignment-notifications sentence (line 172); the reminders paragraph's "(the header bell, polled every minute)".
- `library-docs.md`: Socket.IO (token order, Origin check, `io.engine.use(cookieParser())`, no reconnect after a middleware error) and a new `web-push` section (status codes 404/410, TTL, VAPID).

## 7. Tests

The developer's standing rule is one manual test plus one review pass per feature; DB and e2e suites go to the combined test pass. Unit specs below are written with the build because they are pure and cheap.

### 7.1 Unit specs (with the build)

- `env.spec.ts`: `readPushConfig`. None set gives null. One or two set is a problem naming the variables. Bad key lengths, a bad first byte or a bad subject are problems with no values in the message.
- `socket-token.spec.ts`: the cookie wins over `auth.token`. An empty cookie falls back. A non-string token gives null.
- `push-endpoint.spec.ts`: allowlisted hosts pass; `http:`, a port other than 443, userinfo, an IP literal, `localhost`, a lookalike host (`fcm.googleapis.com.evil.test`) and over 1000 characters fail. Key decoding (65 bytes with `0x04`; 16 bytes). Stable `endpointHash` and `vapidKeyId`.
- `push-message.spec.ts`: every kind maps (exhaustive). `DOCUMENT_REQUEST` gives null. The stored title and body never appear in the payload. An unsafe link becomes null.
- `lead-assigned-message.spec.ts`: one lead (with and without a company); several, with the 5-name cap and "and N more"; the actor name.
- `notification-feed.spec.ts` (fake `NotificationsService` and gateway): the overlap re-read never emits twice; a row first seen late (long transaction) is emitted once; a session that is not live is skipped; an error on one row does not stop the others.
- `push.service.spec.ts` (fake `web-push`): 201 resets failures; 404/410/401/403 delete; 429/5xx count; the tenth failure deletes; nothing logs the endpoint.
- `leads.service` spec additions: self-assignment writes no notice; a recipient without `LEADS.view` gets none; a muted recipient gets none; a reassign of 7 leads writes one notice; the create form with someone else as owner writes one.

### 7.2 Guard and scope tests (combined test pass)

For each built-in role (Super Admin, Admin, Manager, Sales, Service staff) and one custom role:

- Every new route without a token is 401. With a token, it returns only the caller's devices and preferences. Another user's device id gives 404 on DELETE; another company's device id gives 404.
- `PUT /notifications/preferences` with `inApp: false` on a locked kind is 400; `DOCUMENT_REQUEST` is 400.
- Socket: no cookie and no token gives `UNAUTHORIZED`; an expired token gives `UNAUTHORIZED`; a wrong `Origin` gives 403; a deactivated user gives `UNAUTHORIZED`; the 21st socket gives `TOO_MANY_CONNECTIONS`.
- User A's socket never receives user B's `notification:new` or `notification:read`, including when A and B are in the same team, A is B's manager, or A is a Super Admin.
- A socket in company X never receives company Y's rows (a second company inserted in a rolled-back DB test).
- Lead notices follow scope. A Manager reassigning within the team notifies the new owner. Sales without `LEADS.assign` gets 403 on reassign, so no notice. Hand-over to a person without `LEADS.view` moves the leads (existing rule) and writes no notice.

### 7.3 Invariant tests (combined test pass; DB)

- A reassign that rolls back (forced 409 after the notice insert) leaves no `Notification` row, and the feed emits nothing.
- A notice inserted in a transaction that stays open for 60 s is emitted once after commit (overlap).
- Two feed runs over the same row claim push once (`pushStartedAt`).
- The `NotificationPreference` CHECKs (locked kinds, `DOCUMENT_REQUEST`, not-default) and the `PushSubscription` CHECKs reject bad rows.
- Logout, password change and deactivation each end the live socket within `LIVE_SESSION_SWEEP_MS`. A notice written in that window is not emitted to the ended session.
- Changing `VAPID_*` stops sends to old-key devices; cleanup deletes them.

### 7.4 Manual test (developer, browser)

Local: `VAPID_*` set in `server/.env` (generate with `cd server && npx web-push generate-vapid-keys`). Two browsers (A: Admin, B: Sales), both signed in.

1. Open the network tab in A: a WebSocket to `localhost:4000/socket.io/?EIO=4&transport=websocket` stays open. The bell polls every 5 minutes, not every minute.
2. In A, reassign one of A's leads to B. Within about 2 seconds B's bell number goes up, a pop-up "Admin gave you a lead" with **Open** appears, and Open goes to the lead. A gets nothing.
3. In A, reassign 7 leads to B: one notice "gave you 7 leads", body with 5 names and "and 2 more", link to the Leads list filtered by B.
4. In A, reassign a lead to A (yourself): no notice.
5. In B, Profile → Notifications: turn off "Bell" for "You were given a lead". Repeat step 2: no notice. Turn it back on.
6. Reminder path: create a follow-up for B due now with a rule that fires. When the dispatcher sends it, B's bell updates without a reload.
7. Open B in two tabs. Mark the notice read in one; the other tab's number drops at once.
8. In B, Profile → Notifications → "Push on this device" → allow. The device appears as "This device". "Send a test" shows a system notification "Test notification".
9. Close every B tab. In A, reassign a lead to B. A system notification "You were given a lead" / "Open Vista to see it." appears, with no lead name. Clicking it opens `/leads/{id}`.
10. With B's tab focused, step 9 again: the pop-up shows in the app; on Chrome or Edge no system notification shows (Q7).
11. Stop the server: B's bell keeps working on the 1-minute poll after it starts again (no error toasts). Start the server: the socket reconnects and the count refreshes.
12. Leave B idle for 16 minutes: the socket reconnects by itself after the token renews, and a new notice still arrives live.
13. In A (Admin), deactivate B: B's socket closes within 15 seconds, and B is signed out on the next request. Reactivate B afterwards.
14. In B, sign out: the device disappears from B's device list (check by signing in again). No push arrives for B's leads while signed out on that browser.
15. Remove B's device from another browser via the device list: the next push goes nowhere and that browser shows push Off on next load.
16. Phone (390 px) and dark view: the Notifications section, the device table and the kind table are readable, with 44 px targets.
17. VPS (after deploy): repeat steps 1, 2 and 8 on `https://vgcgcrm.vistataxation.com`. The WebSocket goes to `wss://vgcgcrm-api.vistataxation.com/socket.io/` (NPM websockets on).

## 8. Work split

1. **Orchestrator, first.** Add `web-push` and `@types/web-push` to the code-standards approved list; add the CLAUDE.md Known-conflicts rows (section 9); get the developer's answers to section 9.
2. **`db-schema`**: migrations 3.1 and 3.2 (enum, column, index, two tables, CHECKs), Prisma schema and back-relations, applied with `migrate deploy` to the dev DB, client generated. No seed.
3. **`backend-api`** and **`frontend-ui`** can run **in parallel** once 2 is done. Sections 3 to 6 are complete, and the wire types in 4.1 and the socket contract in 4.4 are the shared contract.
   - `backend-api`: `server/src/notifications/**`; `AuthService` additions; `LeadsService` lead notices and `LeadsModule` import; `app.setup.ts` adapter wiring; `env.ts`; constants; installs `web-push`; `server/.env.example`. The root deploy files (`docker-compose.yml`, `deploy/env.production.example`) are outside `server/`: the orchestrator assigns them to `backend-api` explicitly, or edits them itself.
   - `frontend-ui`: types, `notificationsApi.ts`, `lib/live.ts`, `lib/push.ts`, `lib/notifications.ts`, `LiveNotifications`, bell changes, the profile section and components, `usePushDevice`, `useSignOut` change, `public/sw.js`, `next.config.ts` `/sw.js` headers.
4. **`test-writer`**: the 7.1 unit specs (after 3). 7.2 and 7.3 are listed for the combined test pass.
5. **`invariant-reviewer`**: one pass over the diff. In particular: no route or socket path that can reach another user's or company's rows; no emit before commit; no endpoint, token or notice text in logs; the SSRF allowlist.
6. **`docs-keeper`**: `build-plan.md` (new 28c entry; feature 30 CSP note), `progress-tracker.md`, `ui-registry.md`, and the doc lines in 6.7 (`context/deploy.md`, `architecture.md`, `db-schema.md`, `library-docs.md`, `ui-rules.md` and `code-standards.md` are edited by the orchestrator or by docs-keeper with explicit permission, since docs-keeper's normal files are only the three).

## 9. Open questions

Each has a recommended answer. The plan is written on the recommended answers; nothing is built until the developer answers.

**Q1. How the server learns that a notice was saved.**
(a) **Recommended:** a 2-second database poll on `Notification.createdAt` with a 150-second overlap and an in-memory seen-set. It goes through `PrismaService` (invariant kept), works with Neon's pooled URL on the other laptop, and works unchanged with several servers later. Up to about 2 s delay, and one small indexed query every 2 s while anyone is connected.
(b) Postgres `LISTEN/NOTIFY` from an `AFTER INSERT` trigger: instant and exact (delivered only on commit). But it needs a dedicated raw `pg` connection outside `PrismaService` (an invariant exception), an optional `DATABASE_LISTEN_URL` (Neon's pooler does not support `LISTEN`), and reconnect catch-up logic.

**Q2. Which lead assignment paths notify.**
**Recommended:** reassign, hand-over, and the create form with someone else as owner. **Not** imports: a 5,000-row file could name many owners, and the importer usually tells them; it could be added later as one notice per owner per import. **Not** conversion: it never changes the lead's owner; a deal owner chosen at conversion is a deal assignment (Q3).

**Q3. "You were given a company / contact / deal / follow-up."**
The feature 17 note in `progress-tracker.md` lists "lead, company or follow-up"; the developer's 28c brief lists leads only. **Recommended:** leads only in 28c. Deals, companies and follow-ups later, as the same `*_ASSIGNED` pattern with one kind each.

**Q4. Mute scope.**
**Recommended:** in the bell, only "You were given a lead" can be turned off (reminders are governed by reminder rules; Meta and payment notices are work). Push can be turned off per kind. A pop-up switch is kept per device. Alternative: a single push on/off with no per-kind choice.

**Q5. Push content.**
**Recommended:** a fixed title per kind (5.7), a fixed body, and the link only. No names, companies, amounts or quotation numbers, because system notifications show on lock screens and shared screens. Alternative: the stored notice title (more useful, but it can name clients and amounts).

**Q6. Signing out turns off push on that browser.**
**Recommended:** yes. Sign-out removes this device's subscription and unsubscribes, so a shared or handed-over browser never shows the previous person's notices. The person turns push on again after signing in (one click, no new browser prompt). Sessions ended elsewhere (deactivation, password change) do not remove devices, but no push goes to an inactive user, and cleanup removes their devices.

**Q7. A push while an app tab is focused.**
**Recommended:** the service worker shows no system notification when an app window is focused (the in-app pop-up already shows), except on Safari/WebKit, where every push must show a notification or the browser may cancel the subscription. Alternative: always show both.

**Q8. iPhone and iPad.**
Web Push on iOS and iPadOS works only after the site is added to the Home Screen, and that needs a web app manifest with icons. **Recommended:** add `client/src/app/manifest.ts` (name, `display: "standalone"`, `start_url: "/dashboard"`, theme colours from tokens) plus 192 px and 512 px PNG icons, which the developer supplies (brand mark). Without them, iPhone users get no push; everything else works.

**Q9. Device cap.**
**Recommended:** 10 devices per person; the 11th gets 409 "Push is on for 10 devices. Remove one first." Alternative: silently replace the least recently used device.

**Q10. Clicking a push notification.**
**Recommended:** it opens the link and does not mark the notice read; the bell still shows it until it is opened in the app. Marking read from the service worker would mean API calls from the worker with cookies, which this plan avoids.

**Q11. VAPID keys in production.**
**Recommended:** optional, like Stripe and Meta. Without them push is off and everything else, including live sockets, works. The deploy steps generate them on the VPS before the first browser test of 28c.

**Q12. Pop-up preference per device or per person.**
**Recommended:** per device (`useStoredChoice`, like the other device-local choices), because a person may want pop-ups on the desktop and not on a shared screen. Alternative: stored on the server in `NotificationPreference`.

**Answered (developer, 2026-12-25): "all recommended".** Q1 2 s database poll; Q2 reassign, hand-over, create-for-someone; Q3 leads only; Q4 only lead notices can leave the bell, push per kind, pop-ups per device; Q5 fixed push text per kind; Q6 sign-out removes this browser's push; Q7 no system notification while an app tab is focused, except Safari/WebKit; Q8 manifest plus 192/512 px icons, with a placeholder generated from the existing brand mark until the developer supplies final icons; Q9 cap of 10 devices, then 409; Q10 a click opens the link without marking it read; Q11 VAPID keys optional; Q12 pop-up choice per device. Order: 28c is built after 28d and 28e, before 28f and before the next deploy.

### Conflicts with the context docs (Known-conflicts rows to add to `CLAUDE.md`; added 2026-12-25)

| Docs say | Use |
| --- | --- |
| architecture / ui-rules: the bell is polled every minute | Plan 28c: Socket.IO live events (namespace `/notifications`) from a 2 s database feed; the bell polls every 5 min while connected, every minute while not (developer decision, 2026-12-25) |
| architecture: "you were given a lead" notifications come later with real-time notifications; feature 17 note "lead, company or follow-up" | Plan 28c: `LEAD_ASSIGNED` for reassign, hand-over and create-for-someone only; not self-assignment, imports or conversion; other records later (developer decision, 2026-12-25) |
| library-docs Socket.IO: authenticate with the access token, fall back to the access cookie | Plan 28c: the cookie first, then handshake `auth.token` (the same order as HTTP); Origin must equal `CLIENT_URL`; sessions re-checked every 15 s and before every emit, socket closed at token expiry (developer decision, 2026-12-25) |
| architecture: Socket.IO and more servers need Redis | Plan 28c: no Redis; one server process; the database feed and the `pushStartedAt` claim also work with several servers; the Redis adapter and Redis throttling stay with feature 30 (developer decision, 2026-12-25) |
| db-schema `Notification` fields; `NotificationKind` | Plan 28c: `Notification.pushStartedAt`, index `(createdAt, id)`; kind `LEAD_ASSIGNED`; new `NotificationPreference` and `PushSubscription` tables (developer decision, 2026-12-25) |
| code-standards approved list | Plan 28c: adds `web-push` and `@types/web-push` (server) (developer decision, 2026-12-25) |
| code-standards Environment Variables | Plan 28c: adds `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (all three or none; none = push off); the client fetches the public key from `GET /notifications/push/config`, no `NEXT_PUBLIC_*` (developer decision, 2026-12-25) |
| ui-rules: a new notice shows one sonner toast with Open | Plan 28c: the same toast, which can be turned off per device ("Pop-up messages") (developer decision, 2026-12-25) |
| project-overview `/profile` (password only) | Plan 28c: `/profile` gains Notifications (push on this device, devices, per-kind bell and push) (developer decision, 2026-12-25) |
| build-plan order: one feature at a time; 28 Part B next | 28c real-time notifications built before 28 Part B; 28 stays `[~]` (developer decision, 2026-12-25) |
