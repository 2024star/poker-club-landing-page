# APC Player Registry

Public PWA: https://albpoker.club/regjister/ (GitHub Pages, this repository).
Supabase project: APC Player Registry / reiylwsodqzjvyfosows / organization APC / Frankfurt.

## Build and checks

```
npm ci --prefix portal-src
npm run --prefix portal-src build
node portal-tests/security.mjs
node test-calendar.cjs
node test-promo-unit.cjs
```

Commit both portal-src and generated regjister files. Keep existing landing page, calendar and promotions intact. The public config contains only the publishable key; never add service-role keys, passwords, real player details or documents to this repository.

## Live backend

Apply ordered migrations under supabase/migrations with the connected Supabase migration tool. Never edit migrations already applied to production. Deploy supabase/functions/apc-documents/index.ts as apc-documents with JWT verification enabled; its handler also validates the bearer token through Auth. All privileged credentials are provided by Supabase only inside the function runtime.

All app tables have RLS and deny direct browser access. Authenticated invoker RPC facades derive the actor from auth.uid(); private functions perform authorization. Browser requests cannot set staff roles, mark identity verified, or set their own GL link. Administrators must be provisioned through a trusted management session using the UUID of the owner's actual registered account. No first-user auto-admin is implemented.

Identity files live in the private apc-identities bucket (5 MB; JPEG/PNG/PDF); only the authenticated server function reads or writes them. Own documents and authorized administrator reviews are supported. The browser does not receive object keys or a public document URL. Service workers cache only public installation assets. Old document versions remain private until the operator defines and implements retention; account deletion currently creates a staff request, not automatic erasure. Decide retention and provide the club's full privacy notice before general member rollout.

## Current phase

Email/password sign-up and sign-in; profile/contact registration; private document upload/download. Email confirmation is disabled at the owner's request. Phone is a contact field, never an authentication factor, and remains unverified. Automatic email confirmation in Auth is a technical account flag and must not be treated as proof of email ownership. New passwords in the app must be 6–12 characters at the owner’s request. Supabase Auth enforces the minimum of 6; the maximum of 12 is an application rule, not a Supabase-wide server limit. Existing longer passwords still work for sign-in. Sign-in uses the registered email; role authorization comes only from apc_staff. Password recovery email is disabled in the UI until SMTP is configured. No staff account has been auto-assigned. Provision floor roles only after the owner identifies the staff member’s registered email/account.

Hall-Wi-Fi queue joining/reconfirmation, phone/email verification, OCR, push notifications and GL synchronization are not active. Queue requests fail closed. Scorecard contains no fabricated production balances; demo data is separate and never persisted.

Auth Site URL: https://albpoker.club/regjister/
Allowed redirects: https://albpoker.club/regjister/**
CORS document origins: https://albpoker.club and https://www.albpoker.club.

To enable verified email/recovery later: configure SMTP, enable Confirm email and email recovery config, and test delivery before enabling the feature. Auth checks should continue to distinguish email/phone ownership from staff document verification.

## Floorman

The floor role sees registered players' full name, alias, phone, linked GL ID, imported point balance and its timestamp, including players who do not opt into the public scorecard. Missing balances are null, not zero. Floor snapshots omit date of birth and document metadata; identity files remain owner/admin only. Floor cannot verify identity, link GL IDs, import balances, or grant staff roles. Floor may manage operational tables as described below.

Floor/admin may append a verified registered player to a table queue after attesting that the player is physically in the hall. An active entry at any table prevents a second entry. Server timestamps determine queue position; no caller-supplied ordering or actor is accepted. After calling the player, staff can attest presence again before confirming seating, so the manual staff workflow works while player Wi-Fi validation is pending. Audit events record the staff actor and affected queue entry. This does not enable self-service Wi-Fi queue joining.

## Direct seating and table lifecycle

Floor/admin can seat the first waiting player, or an actively called player, with a physical-presence confirmation. The table and queue entry are locked in one transaction. The operation checks FIFO, verified profile, occupied seats and still-live reservations, then moves the existing entry to seated, records seated_at/seated_by and an audit event. This removes the player from the wait list while retaining the active table session. Double seating is rejected.

Floor/admin can create, close and reopen tables through apc_staff_table. Creation requires a name/game and 2–10 seats, and prevents duplicate active names. Closing requires explicit confirmation; it finishes seated sessions and cancels pending/called entries at one server timestamp, records the operator, and marks the table inactive. No history is deleted. Reopening reuses the table configuration and starts with no restored old queue/session. Closed tables are listed only to staff. The original low-level admin table-creation RPC remains restricted, while the staff lifecycle RPC is authorized for both operational roles.


## Separate staff portal

Players use /regjister/; floor/admin use /stafi/. The build script generates the separate staff HTML, manifest and offline assets while sharing versioned application assets. Staff sign-in has no public signup, player demo or player navigation. Player demo has no staff-role selector. Staff navigation contains only tables and administration; a player account is rejected by apc_staff_snapshot before staff data is returned. Browser sessions use separate storage keys for each portal. A staff account signing into the player portal is redirected to /stafi/ and signs in separately there. Server-side staff-role checks remain required on every privileged operation.

## Operations v2 (GL synchronization excluded)

- The staff tables screen includes live totals, waiting/called players, visible seated players and a transfer action. Transfers lock both tables in UUID order and then the entry, preserve the entry ID and original seated_at, and reject full/reserved destinations or jumping a destination queue.
- apc_session_segments records continuous table intervals. Entry triggers start, split and close segments for existing seating, transfer, finish and table-close flows. Prior seated entries are backfilled from their existing timestamps; no historical visits are invented. apc_table_windows records measured open intervals and capacity. Existing active tables get a baseline window beginning at migration time; utilization before that measurement is unknown.
- Operational audit events contain actor, entry/player/table IDs and action-time table names/alias. The staff History screen offers date/search filters and cursor pagination. It hides duplicate legacy queue events generated after the v2 marker while retaining the raw audit trail. Shared staff accounts identify the account, not individual people.
- apc_operations_report is admin-only. Dates are inclusive Europe/Tirane dates, up to 366 days. Visits count the first seating of an entry; transfers do not create new visits. New/returning refers to the first recorded app visit. Player minutes and per-day minutes are clipped to the selected period and server now. Average wait is first seating minus queue entry time. Occupancy divides player-minutes overlapping measured table windows by measured capacity-minutes. Unknown occupancy stays null. No rake, GL imports or point awards are added.
- Reports include daily, table and player views and separate CSV exports with formula-injection protection. No administrator is automatically provisioned; assign the owner's explicitly identified registered account through the trusted management session.
- Player home shows their position/table, current session, point-balance freshness and own app visit totals. Their session history includes table segments. A called-player banner is always visible while signed in; explicit user activation enables audio/vibration and device notifications where supported. Polling accelerates to 5 seconds for visible staff/active-queue screens. Closed-app/background Web Push is NOT configured or promised; no SMS/WhatsApp/email messages are sent. Device-notification permissions are requested only on the player's button click. Notification clicks open only the app's own scope. Sensitive data remains outside service-worker caches.

## Individual staff login and shifts
Staff sign in at `/stafi/` using a unique username/password through `apc-staff-login` (credential validation against Supabase Auth; service-only username lookup; no anonymous email disclosure). Existing floor account keeps its Auth ID/password and gets username `floorman`. No individual human identity is invented for historical shared-account actions. Login throttles: 8 attempts per username per 15 minutes, 120 global per minute. Server stores counters only, never passwords. Internal emails for newly created floor accounts are delivery-free Auth identifiers. Player login stays email/password.

An administrator can create floor accounts using `apc-staff-admin` and the staff contact screen. The endpoint verifies JWT, current Auth user and fresh DB admin role; it cannot grant admin. Initial passwords are entered privately (6–12 chars), never committed. Owner's administrator identity must be explicitly designated; no floor is automatically promoted.

One room shift can have many simultaneously active staff memberships. Start joins an already-open shift atomically; joining twice is idempotent. Personal leave closes only that person's attendance interval. Rejoining creates another interval. Administrator or currently joined opener may close the entire shift, which clocks out all staff and leaves player sessions/tables intact. Logging out or closing a browser does **not** end attendance. Attendance is declared shift participation, not verified physical presence or payroll.

Audit captures actor UUID, snapshotted username/name, room shift and individual attendance interval server-side. Room operations require an active membership after rollout activation (`apc_private.apc_staff_options.require_shift`). Enable only after frontend deployment; migration initially leaves it false for compatibility. All client direct table access remains denied. Shift history shows up to 200 overlapping shifts in a date range of at most 366 days, Tirana timezone; activity supports actor/shift search. Old audit remains unchanged.

Verification: `node portal-tests/shifts.mjs` covers two floor operators, same room shift, separate action attribution, repeated join, leaving/rejoining, close permissions, closing all participants, rejecting no-shift mutations atomically, player isolation and login throttling.

## Hall network access
`apc_hall_network_access` adds a private, RLS-protected single-address policy. Address configuration is performed through trusted operational SQL, not committed to this public repository. Rollout starts disabled; enable only after the frontend is published. Exact IPv4/IPv6 equality, no ranges or client IP parameters. The hosted Supabase Data API's Cloudflare `CF-Connecting-IP` is read server-side. Missing/malformed/list/subnet values fail closed; XFF and X-Real-IP are never fallback authorization sources. This relies on the managed `*.supabase.co` Cloudflare ingress, not an arbitrary custom/self-hosted origin. Revalidate ingress behavior if infrastructure changes.

Hosted validation: a normal authenticated request produced a gateway IP; forged CF-Connecting-IP was rejected HTTP 403, while forged XFF/X-Real-IP did not change the observed IP. No test browser/session IP was enrolled as a hall address. Room access proves use of the configured internet egress, not physical presence. Shared ISP egress/CGNAT, VPN exit through the hall and changing/different IPv6 egress require operational validation. Only the user's supplied exact hall IP is enrolled; no automatic learning.

Outside the hall, all roles receive empty tables/closed tables/live queue/player contacts/GL contacts/requests and no staff room summary. Own profile, personal points, past completed sessions and consented scorecard remain accessible. Active own session/table details are withheld. Room mutations, staff player verification/linking, player-level room actions, activity history and operations reports also check the network server-side, including direct RPC calls. Staff identity/shift attendance remain available. Self-enqueue/reconfirmation stays disabled as before; the floorman manages seating/queue. Leaving the Wi-Fi does not end a player session or remove an existing queue entry.

Frontend polls every 5 seconds while visible and masks room data on error/offline or after 10 seconds without a successful refresh, closes room detail dialogs and unmounts room activity/reports. It never caches API responses in the service worker. Previously viewed/copied data cannot be remotely recalled. Old open clients must refresh to receive the new UI; server restrictions apply independently.

Checks: `node portal-tests/network.mjs` exercises enabled policy for player/floor/admin, denied direct mutations/history/report, profile preservation, exact allow and malformed/missing/spoof-source fail closed. `node portal-tests/network-ui.mjs` covers masking with personal data retention. Live Wi-Fi versus cellular acceptance must be completed on a device in the actual hall.

## Current identity policy: manual verification by floor staff
This supersedes the archived Veriff preparation. Automated session creation and automated decision application are disabled in database code; the identity Edge endpoint reports manual mode, irrespective of credentials. The player UI contains no document/selfie provider flow. Historical migrations/adapter tests remain for audit, without enabling real biometric capture.

A registered profile is active before identity verification. It can read its own profile/points. Waiting queue membership requires a verified phone number plus the configured hall Wi-Fi; identity verification may still be pending. Joining is server-side, rejects staff accounts and duplicate active entries, uses current server time and the chosen active table, and never accepts a supplied actor or verified flag. Floor staff can enqueue a registered player whose identity is pending only after phone verification. Live queue rows expose the actual pending/verified flag. A pending player keeps an explicit waiting-for-verification badge. Seating/calling guards require identity verification, as explicitly confirmed by the user.

Floor and admin staff may manually verify/revoke identity after a per-profile confirmation of original document/person/name/DOB plus a reason. This requires the hall network, an active shift, an actual uploaded object and adult registered DOB when approving. The server records reviewer, method/time and audit actor/shift/membership/reason; players cannot verify themselves. The old generic verify endpoint is rejected so it cannot bypass the new confirmation/reason checks. No existing identity is silently marked verified. Profile activation and identity verification are separate concepts.

Floor contacts receive only document-present and verification-time metadata. DOB/document type are retrieved per player by a guarded verification-details RPC, with no storage path. Documents remain private. Staff download uses a single-use ticket issued by a real phone-to-Data-API request after hall/shift/role checks; it expires after 15 seconds, binds actor+member+hall IP and is redeemed service-only by the document Edge endpoint after validating the user's token. This avoids incorrectly using the Edge server's outbound IP as the phone's IP. Role, shift and network policy are rechecked at redemption. Self-download remains owner-only without a staff ticket. Already delivered content cannot be recalled.

Current tests: `node portal-tests/manual-verification.mjs`, `node portal-tests/security.mjs`, `node portal-tests/operations.mjs`, `node portal-tests/network.mjs`, `node portal-tests/shifts.mjs`. `portal-tests/identity.mjs` explicitly tests the historical provider adapter only up to its original migration; current manual-only policy is covered separately. GL remains deferred.

## Verified phone required for queue membership
`apc_queue_verified_phone` enforces phone ownership verification at the entry table boundary, so self-join, floor enqueue, calls, seating and direct RPC paths cannot use a browser-supplied verification flag. A verified ID alone does not permit waiting without verified phone ownership. A phone-verified but ID-pending profile may wait; ID verification remains required before calling/seating.

Changing the phone forcibly clears its verification flag. Losing phone verification cancels waiting/called entries atomically with audit, releases reservations, and preserves all history and any seated session. The initial migration cancels only ineligible waiting/called entries; the live preflight found zero such entries and zero seated entries. It does not mark any real phone verified.

The existing phone-code transport is still inactive: there is no new SMS/WhatsApp service, no sent OTP, and no staff checkbox that fabricates proof of phone ownership. Therefore unverified numbers are intentionally unable to queue until the genuine verification service is connected. Phone status is visible in player profile and staff contacts, and the floor picker only lists eligible verified phones.

Validation: `node portal-tests/phone-queue.mjs` covers ID-only rejection, player/staff spoof resistance, pending-ID queue with verified phone, phone reset/change cancellation and preservation of seated sessions. Other database fixtures explicitly set phone proof for synthetic eligible players; this never changes live profiles.

## Current policy: phone verification deferred
As requested, phone proof is temporarily not required for player self-join or floor enqueue. The entry phone guard trigger is disabled; the phone-change trigger still clears phone_verified but no longer cancels the queue. No real profile is marked phone-verified and previously cancelled entries are not restored. The frontend permits unverified phones and explains the deferred step. Identity verification remains required for calling/seating. Player hall-network checks, staff role/active shift, capacity and audit remain enforced. Staff remote access is allowed after the preceding migration; older hall-only staff notes are superseded. Test: node portal-tests/phone-queue.mjs. To restore phone proof, coordinate the database trigger/reset behavior and frontend eligibility after a genuine OTP service is active.

## Manual queue order
Staff with an active shift can move waiting players one position up/down. The dedicated queue_order identity preserves original join timestamps and wait reports. Snapshot, calling and seating use the same order. New entries append at the end. The RPC locks the table, checks the expected adjacent entry to reject stale clicks, and records actor, shift, original and new positions. Called/seated entries cannot be reordered. The frontend keeps the full-width name and adds a separate row of labeled move buttons. Tests: node portal-tests/queue-order.mjs.
