# Didit identity integration

The authenticated `/functions/v1/apc-identity` endpoint creates a session owned by the current Supabase user. The private reservation binds the session to the saved name and DOB. `vendor_data` is the stable authenticated user ID. The browser cannot supply an actor, session ID, workflow, decision, mode or verification flag.

Documents and selfie are captured by Didit's hosted flow, after explicit consent. APC stores only the decision, name/DOB/type/expiry and a keyed document fingerprint. It does not copy Didit biometric media or raw decision bodies. Existing staff document uploads remain private and manual floor verification remains available.

## Secrets (Supabase Edge Function secrets only)

- `DIDIT_API_KEY`: application-scoped Didit API credential (never in Git/browser code).
- `DIDIT_WORKFLOW_ID`: published workflow with ID verification, liveness and face match.
- `DIDIT_ENABLED=true`.
- `DIDIT_MODE=test` initially. Sandbox workflow: `31311478-cce9-413c-88a0-66d42acf1916`.
- `DIDIT_AUTO_VERIFY=false` initially.
- `APC_IDENTITY_HASH_SECRET`: random server-only key required before live automatic decisions.

Use a **Sandbox** API key with the Sandbox workflow. An approved Sandbox outcome is stored for testing and never changes `apc_members.verified`.

## Server decision retrieval

On return to the profile (or “Kontrollo rezultatin”), the Edge Function retrieves `/v3/session/{id}/decision/` from Didit using its API key. This initial version does not need a webhook signing secret. Redirect query parameters are never trusted. Session ID, workflow ID and stable vendor reference must all match. Existing Veriff webhook stays disabled.

Live automatic approval additionally requires all ID/liveness/face-match reports approved, no manual override, automatic decision trace, valid decision time, matching saved identity, adult age, valid passport/ID, keyed document fingerprint and no duplicate document. Anything uncertain goes to review; the player can ask the floorman to use the existing physical verification procedure. Phone verification flags are never changed by identity checks.

Before live activation: publish the live Didit workflow, configure its own API key/workflow, add the document hash secret and explicitly enable live auto verification only after a real test and a spending cap are agreed. No paid tests, top-ups or plan changes are part of this deployment.

## Checks

`node portal-tests/didit.mjs` tests session ownership, required checks, sandbox isolation, invalid/underage data, duplicated IDs, revocation and RPC access controls. `npm run build --prefix portal-src` builds the player/staff applications.

## Upfront verified registration (prepared December 8)

The new registration wizard collects the phone first (unverified until OTP is enabled), creates an anonymous authenticated session, and opens the live hosted Didit ID + liveness + face-match workflow. On return, the backend retrieves the decision; only a strict automatic approval supplies first name, surname and DOB to the last step. The user chooses a nickname. The completion RPC ignores browser identity/phone fields, rechecks provider state and creates the verified member atomically from the private canonical record. No member is created during capture or review. No additional APC copy of biometric media is made.

Migration `apc_verified_onboarding` includes a private pending-registration table and service-only adapter, 3 attempts/person/day and a hard initial limit of 30 live session reservations/calendar month. That session count is a launch limit, not a guaranteed dollar cap: provider retries can be billable. Keep automatic top-up off and use only the existing free balance until a budget is approved. Live workflow: `a8f42dff-9730-4558-959d-b1fe86af81ed`.

Deploy the new frontend, registration guard migration and backend together only once the live key, workflow ID and document fingerprint secret are configured. The live API key must be scoped to this workflow with Sessions write and Decisions read, without Media or admin access. Preserve existing players and staff access. The registration guard blocks the old authenticated profile-creation RPC; service completion and existing staff administration remain authorized.

`node portal-tests/onboarding.mjs` validates approval gating, canonical field binding, adult age, sandbox refusal, duplicate document protection, session ownership, limits and legacy bypass denial.

### Activated

Live registration deployed to albpoker.club on December 8. Frontend commit: f13b8330a6092c1c430e4f1b22ea6c4c4064dede. Edge Function apc-identity version 12. Private onboarding and registration-guard migrations applied. Live credential is scoped to the registration workflow with Sessions write and Decisions read, expires March 8, 2027. The document fingerprint secret is server-only. Auto top-up was confirmed off; $10 free credit remained. A live capture session was created without transmitting real ID/selfie, and forged completion was blocked. No real identity verification has yet been completed. Final production check denies the legacy self-registration path.

### WhatsApp registration — December 9

Paid credit confirmed ($50 plus $9.85 free); auto top-up remains off. Live hosted workflow now requires ID, liveness, face match, then Phone. Only WhatsApp channels are enabled (SMS/Telegram/Viber/Voice disabled). OTP 6 digits, 2 sends/session, 3 verification attempts/code. The server prefills contact_details.phone and accepts only an Approved WhatsApp report matching the reserved E.164 number with a valid verified_at timestamp. Member creation requires trusted phone proof and sets phone_verified atomically; existing members remain unchanged. Old sessions without proof cannot complete; a resubmission starts a fresh session. No claim of phone-based login/recovery: that remains a separate integration. Actual WhatsApp delivery still requires a real user to complete the hosted flow.

### Embedded capture — December 9

Player registration now lazy-loads the official Didit Web SDK 0.7.0 and opens the server-created session in its responsive modal, without redirecting the APC page. Completion only triggers authoritative backend retrieval; SDK statuses are never accepted as proof. Failures offer an explicit browser fallback using the same session URL. Unmount destroys the SDK and removes its callback. Live workflow allows desktop capture and hides the optional continue-on-another-device link; ID, selfie and WhatsApp checks remain required. Physical device camera compatibility still needs user validation.

Embedded capture correction: APC's existing HTML CSP used frame-src 'none', which blocked the SDK iframe and produced Chrome's empty blocked-content panel. Changed the source template and compiled player/staff HTML to frame-src https://verify.didit.me only. No wildcard or other CSP relaxation.

### Didit-first registration — December 9

Registration no longer collects a phone number in APC. The hosted Didit workflow collects and verifies the WhatsApp number; the trusted adapter accepts that provider number only after the identity/session/workflow and proof checks pass. The final APC form asks for a nickname and an optional contact email. The server creates the member using only canonical first/last name, DOB and verified phone from Didit; browser-supplied identity/phone values are ignored. Blank contact email is stored as NULL; the player profile displays the contact email and DOB. This contact email does not enable authentication or prove email ownership.

Migration `apc_didit_collect_registration_phone` is applied. Edge Function `apc-identity` version 14 serves the phone-free start and optional-email completion. Local onboarding and Didit checks passed; live ID/selfie and WhatsApp delivery require actual user completion.

### Player login with WhatsApp — December 9

`apc-player-login` is a public, origin-restricted Edge Function. An OTP is sent only for exactly one existing verified player with a previously verified phone; staff, ambiguous numbers and unverified contacts cannot authenticate here. The server binds every challenge to its member, phone, provider session and verification ID. Codes expire after five minutes; there are three checks/challenge, a sixty-second resend cooldown, per-phone/IP limits and a hard limit of 100 login requests/day. The client never controls the member ID, canonical phone or provider decision. OTP codes, provider bodies and bearer tokens are not stored in SQL or logs. Successful proof is consumed atomically and a normal Supabase session is issued for the same Auth ID; profiles, balances and history are preserved. Contact email remains optional and is not used to identify the member.

For a device-only anonymous account without an Auth email, after successful WhatsApp proof only, the existing Auth ID receives a private delivery-free login identifier in `@player-login.albpoker.invalid`. It is not exposed as the player contact email and does not require a password or send an email. Existing email/password sign-in remains available; staff login is separate.

`DIDIT_PHONE_API_KEY` is a separate server secret with Sessions write only, approved by the owner on December 9. No Media, Bank data, admin, Applications or Decisions permissions. Ninety-day expiry selected (March 9, 2027 UTC). Phone product enabled in the existing Live application; no plan change or top-up. No real OTP was sent during development. Readiness is checked with an empty provider request that cannot contact a handset. The existing ID registration key and workflow remain unchanged.

Checks: `node portal-tests/phone-login.mjs`, `node portal-tests/onboarding.mjs`, `npm run build --prefix portal-src`. Actual handset delivery and a complete login still require a registered player to enter their own code. Provider routing may fall back from WhatsApp if unavailable; the APC server accepts only a final WhatsApp proof.

### Current flow: phone first, optional ID for scorecard — December 9

This section supersedes the earlier upfront-ID onboarding description. Registration first creates an anonymous authenticated device session and verifies the phone using the separate WhatsApp OTP endpoint. The actor-bound challenge can then create exactly one basic member with manually supplied first name, surname and nickname, plus optional contact email. DOB and document type remain NULL until actually verified. The member starts with phone_verified=true and verified=false; caller-provided phone/ID-proof fields are ignored. A number already linked to another profile cannot create a duplicate member. Existing email/password accounts and staff access are preserved.

Basic members can log in with phone OTP, see tables and join the queue subject to the existing hall Wi-Fi policy. Staff may call, seat and transfer them using the normal capacity/FIFO/presence/shift checks. ID verification gates points and scorecard, rather than queue entry. The snapshot server returns null balance/timestamp and empty history/leaderboard for members without verified identity, and the UI displays a clear VERIFIKOHU action in Profile and the locked Scorecard screen.

Profile verification uses the embedded Didit ID + liveness + face-match workflow, with Phone disabled because ownership was already verified at registration. Session/actor/workflow binding, strict automatic provider checks, adult age, document validity, name matching, duplicate-document protection, three daily attempts and thirty monthly profile ID sessions remain required. Missing DOB is populated from the approved provider result; phone ownership and number are not changed or requested again. Legacy upfront-ID registration API actions are closed with a refresh message.

Migration: apc_phone_first_registration. Checks: node portal-tests/phone-first.mjs; node portal-tests/phone-login.mjs; npm run build --prefix portal-src. Real handset delivery and a full ID capture have not been performed by the agent. Automatic live profile approvals require DIDIT_AUTO_VERIFY=true; its activation was separately put to the owner for confirmation after automatic approval review rejected changing it without a real end-to-end test.
