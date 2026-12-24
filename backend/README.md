# Backend maintenance

## Restore Ritman University's Main Campus name

The institution directory is stored in MongoDB; there are no institution seed
or bootstrap files in this backend. The old Ritman rename utility changed the
existing `Green Campus` name. The replacement utility targets only the existing
Ritman institution and campus IDs, and refuses to proceed if the directory has
duplicate or conflicting campus names.

Run a read-only dry run first:

```sh
npm run db:restore-ritman-main-campus
```

The dry run reports the institution ID, campus ID, and the proposed change from
`Green Campus` to `Main Campus`; it does not write data. Only after reviewing
that report, the target database, and a current backup, apply the in-place name
change with:

```sh
npm run db:restore-ritman-main-campus -- --apply
```

The update preserves both IDs and all verification relationships. It does not
create or delete campuses, reset data, or reseed the directory.

## Study Centre

The authenticated Study Centre API is mounted at `/api/study`. Study resources
accept searchable PDFs and UTF-8 plain-text files up to 15 MB, store the
original file in authenticated Cloudinary storage, and scope browsing to the
user's institution and campus. File access is authorized by the API and uses
short-lived signed download URLs. PDF text is extracted with `pdf-parse` for
document-based AI assistance.

Configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and
`CLOUDINARY_API_SECRET` for persistent resource storage. Real AI responses use
the Gemini `gemini-3.5-flash-lite` model and require `GEMINI_API_KEY`; requests are
streamed to the client and limited to eight per user per minute. The assistant
returns an explicit configuration error if the key is missing rather than
substituting a generated or canned response.

Existing study files uploaded with public Cloudinary delivery must be migrated
before deploying the authenticated-download change. Run the migration first
without `--apply` to count candidates, then back up the database and run
`npm run db:migrate-study-assets-private -- --apply` against the intended
database. It converts each asset's delivery type, invalidates the old URL, and
updates its stored Cloudinary ID and URL. CDN invalidation can take several
minutes to propagate.

## Terms acceptance

The current Terms version is defined in `src/config/terms.js`. Bump it whenever
the published Terms change; authenticated API and Socket.IO access then require
users to accept that version. Acceptance is stored on the user record with its
version and timestamp; previous version acceptances remain in the history. The
supplied Terms still contain marked date, website, and contact placeholders;
replace them before public launch.

Declining the Terms revokes the existing session and attempts to send a login
link through the existing Resend email service. Set `RESEND_API_KEY`,
`RESEND_FROM`, and the HTTPS `FRONTEND_URL` in the backend environment. The link
only opens the login page; acceptance remains an explicit action after login.
Email failures do not prevent logout or the acceptance gate.

## Security remediation

Set `CORS_ORIGIN` to the exact comma-separated production frontend origins and
`FRONTEND_URL` to the frontend origin used for email links. The production apex
domain redirects to `https://www.campus-connect.com.ng`, so configure Render
with `CORS_ORIGIN=https://campus-connect.com.ng,https://www.campus-connect.com.ng`
and use the canonical `www` URL for `FRONTEND_URL` if that redirect remains.
Both values are allowed for production API and Socket.IO requests; other browser
origins are rejected. Keep the existing JWT, database, Cloudinary, and payment
credentials in the deployment environment; do not add them to source control.

Display names are limited to ordinary letters, numbers, and common name
punctuation. Usernames are normalized to lowercase and must be unique ASCII
handles. Review existing records without changing them using:

```sh
npm run db:review-usernames
```

Resolve any reported invalid names or normalized username duplicates with
account-holder approval before deploying stricter validation.

Direct- and group-message image assets now use authenticated Cloudinary
delivery. Before deployment, run the migration in dry-run mode, back up
MongoDB, and then apply it to the intended production database:

```sh
npm run db:migrate-message-images-private
npm run db:migrate-message-images-private -- --apply
```

The migration reports messages without Cloudinary asset IDs for manual review.
Do not deploy the new private-image behavior until assets have been migrated;
public Cloudinary URLs for legacy assets remain accessible until Cloudinary
converts them and its CDN invalidation has propagated.

## Direct-message encryption status

Direct-message encryption is experimental and is not a Signal Protocol
implementation. The browser uses TweetNaCl `secretbox` for message content and
wraps a fresh message key for each active device using `nacl.box` with a static
recipient device key. This design does **not** provide forward secrecy,
post-compromise security, ratcheting, or robust replay/substitution protection.
Do not describe it as production-grade end-to-end encryption.

The browser stores its device secret key as bytes in IndexedDB. Losing browser
storage loses access to messages encrypted for that device; the server cannot
recover the key or historical messages. The device screen supports revocation
and displays SHA-256 fingerprints. Users must compare contact fingerprints
through a separate trusted channel. A changed or new contact key blocks sending
until the fingerprint is reviewed, but local pins are not a signed identity
system or key-transparency service. There is no secure device-to-device
enrollment or recovery flow.

New message text is encrypted before sending, and the backend rejects new
plaintext message writes. The current attachment picker supports images only.
Image bytes and their filename/type/size metadata are encrypted in the browser
before upload; Cloudinary receives an authenticated raw ciphertext asset and
authorized message-history responses contain short-lived download URLs.
Cloudinary still observes upload timing and ciphertext size. Video, audio, and
document attachment UI is not implemented.

Historical plaintext messages and their existing attachment records are
preserved, not retroactively encrypted. The UI labels legacy plaintext messages;
the legacy-labeling script is not a cryptographic migration and has not been
run against production data. Existing legacy attachment metadata and public
asset URLs may remain visible until separately reviewed and migrated.
Notifications omit message text, but server-visible metadata includes account
and conversation IDs, sender/recipient relationships, timestamps, read state,
active public device keys, and ciphertext sizes.

The official `@signalapp/libsignal-client` package currently publishes Node
native bindings, not a browser client suitable for this Vite application. Do
not replace the current implementation with an unreviewed ratchet or an
outdated protocol wrapper. Production deployment requires a maintained,
reviewed browser-compatible protocol integration, independent security review,
secure multi-device enrollment/recovery design, and an approved plan for legacy
data. Serve the application only over HTTPS and maintain strong XSS defenses;
same-origin script compromise can access browser-held keys.

## Admin broadcast notifications

Administrators can send audience-targeted in-app notifications from **Admin
Dashboard > Broadcast notifications**. The API is mounted at
`/api/admin/broadcasts`; sending requires an `Idempotency-Key` header. The
audience and administrative refund checks are scoped to the current
administrator's campus. The
backend writes one existing `Notification` record per intended user and emits
the current `notification:new` Socket.IO event for online recipients. Offline
users receive the saved record through the normal notifications endpoint.
Broadcast audit history and per-recipient email delivery state are persisted in
MongoDB; the email worker retries failed messages up to three times using a
stable Resend idempotency key.

Optional announcement email delivery also requires `RESEND_API_KEY`,
`RESEND_FROM`, and `FRONTEND_URL`. Email recipient addresses are not returned
by broadcast endpoints. In-app delivery is retained if email delivery fails.
