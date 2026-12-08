# Player registration — temporary SMS bypass

The three-page player flow collects the phone, selects a private document, and confirms name/date of birth/nickname. The Send code button only advances the page; it never sends an SMS or sets phone_verified.

New test registrations use Supabase anonymous sign-in (enabled in the APC project's Auth providers). The session remains on the device. Never look up or authenticate an existing account using the unverified phone. Keep email/password sign-in available for existing users. Before enabling SMS, link a verified phone to the existing device identity with an authenticated migration flow; never automatically merge accounts by unverified phone.

Document OCR uses pinned Tesseract.js code and English models loaded from jsDelivr; the document is processed in the browser and is not sent to jsDelivr. MRZ extraction supports TD1/TD2/TD3 with mrz parsing and field checks. Low-quality photos and PDFs require manual entry/review. OCR is not an authenticity or biometric identity check. Private documents are uploaded to the existing Supabase document endpoint only after profile creation. Manual floorman verification is still required before seating.

Temporary guest accounts have no phone-only recovery before OTP is enabled. Sign-out warns about this limitation. SMS is disabled; both phone_verified and verified remain false after registration.
