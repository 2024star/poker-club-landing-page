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

Email/password sign-up and sign-in; profile/contact registration; private document upload/download. Email confirmation is disabled at the owner's request. Phone is a contact field, never an authentication factor, and remains unverified. Automatic email confirmation in Auth is a technical account flag and must not be treated as proof of email ownership. New passwords in the app must be 6–12 characters at the owner’s request. Supabase Auth enforces the minimum of 6; the maximum of 12 is an application rule, not a Supabase-wide server limit. Existing longer passwords still work for sign-in. The floorman username is a login alias for the internal Auth identity floorman@albpoker.club; role authorization comes only from apc_staff, never from the username. Password recovery email is disabled in the UI until SMTP is configured. No staff account has been auto-assigned. Provision floor roles only after the owner identifies the staff member’s registered email/account.

Hall-Wi-Fi queue joining/reconfirmation, phone/email verification, OCR, push notifications and GL synchronization are not active. Queue requests fail closed. Scorecard contains no fabricated production balances; demo data is separate and never persisted.

Auth Site URL: https://albpoker.club/regjister/
Allowed redirects: https://albpoker.club/regjister/**
CORS document origins: https://albpoker.club and https://www.albpoker.club.

To enable verified email/recovery later: configure SMTP, enable Confirm email and email recovery config, and test delivery before enabling the feature. Auth checks should continue to distinguish email/phone ownership from staff document verification.

## Floorman

The floor role sees registered players' full name, alias, phone, linked GL ID, imported point balance and its timestamp, including players who do not opt into the public scorecard. Missing balances are null, not zero. Floor snapshots omit date of birth and document metadata; identity files remain owner/admin only. Floor cannot verify identity, link GL IDs, create tables, import balances, or grant staff roles.

Floor/admin may append a verified registered player to a table queue after attesting that the player is physically in the hall. An active entry at any table prevents a second entry. Server timestamps determine queue position; no caller-supplied ordering or actor is accepted. After calling the player, staff can attest presence again before confirming seating, so the manual staff workflow works while player Wi-Fi validation is pending. Audit events record the staff actor and affected queue entry. This does not enable self-service Wi-Fi queue joining.
