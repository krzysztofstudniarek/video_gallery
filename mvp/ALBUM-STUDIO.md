# Persistent album backend contract — #48 / #49

Contract version 1, 27 November 2026. [Backend issue #48](https://github.com/krzysztofstudniarek/video_gallery/issues/48)
implements [ADR 003](../docs/ADR-003-persistent-albums.md); [UI issue #49](https://github.com/krzysztofstudniarek/video_gallery/issues/49)
is the production studio integration. Baseline: reviewed master `997c207`. Implementation/tests do
not establish hosted deployment, provider approval, backup erasure or release sign-off.

## Authentication and errors

POST `/functions/v1/studio` with the Supabase access JWT in `Authorization: Bearer …`, the public
project API key in `apikey`, and JSON body. Auth verifies the JWT and a live Supabase session before
any privileged RPC. A supplied owner/URL/verified flag is never authority. Origin must match
`FRONTEND_ORIGIN` when present. Responses have `Cache-Control: no-store`. No secrets are returned.

Errors are `{ "error": "code" }`: 401 `sign_in_required`; 403 `account_deleting`, `origin_denied` or
`forbidden` for user maintenance; 400 `invalid_request`, `invalid_album`, `invalid_consent`,
`continuing_consent_required`, `album_required` or `invalid_action`; 409 `album_changed`,
`album_unavailable`, `entry_unavailable`, `disconnect_first`, `duplicate_assignment`,
`channel_selection_changed`, `channel_changed`, `reconnect_youtube`, `no_ready_entries`,
`consent_expired_or_used`, `consent_missing_permissions`, `video_capacity`, `album_capacity`,
`video_not_ready`, `verification_required`; 503 configuration errors; 502 `studio_unavailable` for
unexpected/provider failures. Database errors without an allowlisted public message become
`studio_unavailable` (409). Clients must not parse provider bodies or assume every 409 means retry.

Direct Data API constraints return PostgreSQL codes: `23514` invalid supported value/capacity,
`23505` duplicate, `42501` denied, `40001` stale album revision. Reload on `album_changed`/`40001` and
ask the owner to review the changed album before retrying a mutation/export.

## Authored albums and entries

Ordinary owner CRUD uses the existing RLS Data API. `albums`: writable `title` (1–200 trimmed
characters), `client_name` (optional, empty string default, max 200), `event_date` (nullable date),
`qr_preset_id` (1–4), `sort_order`, `qr_size_mm` (20,25,30,40,50; default 25), `orientation`
(`portrait` default or `landscape`), `print_captions` (default true). No numbering/cutting lines.
Existing title/caption/order/preset data is preserved by the additive migration.

`videos`: independently authored entry rows with writable `caption` (max 2,000), `sort_order` and
insert-only owner/album identity. Deleting the entry deletes its association and temporary jobs;
unassigning preserves the entry. Capacities remain 5 albums/account, 50 entries/album, 200/account,
including drafts and upload reservations, enforced under owner locks.

Read `albums` for list/details, ordered by `(sort_order,id)`. `updated_at`, `revision`,
`authored_revision`, `exported_revision`, `last_exported_at` are backend-managed. Display **Exported**
only when `exported_revision === revision`; otherwise **In preparation**. Every authored or provider
attachment/state change increments `revision`. Authored settings/content/assignment changes also
increment `authored_revision`. Successful timestamp-only refresh does not dirty an album. Old
output events/files remain historical outputs when the current album is edited.

POST studio `{action:"album", albumId}` returns album columns plus `status` (`exported` or
`in_preparation`) and ordered `entries`. An entry contains its columns, `association_state`, and
`association` (null when absent/expired). Association fields: `video_id`, `owner_id`, `album_id`,
`connection_id`, `provider_video_id`, `provider_title`, optional `thumbnail_url`/`duration_seconds`, `visibility`, `processing`, `verified_at`,
`refresh_after`, `expires_at`. No cipher/token fields. `saved_video_associations` is owner-read-only
through RLS; clients cannot insert/update/delete trusted fields. An absent association means the UI
must not reconstruct its old destination from another cache.

States are `ready`, `processing`, `private`, `unavailable`, `reconnect_required`, `reassign_required`.
Preview all authored entries even when unprintable. A processing/Private association remains only
while its authorized refresh deadline is valid; missing/foreign-channel responses erase it.
After erasure, reconnect and explicitly reassign; erased links are not recoverable from the app.

Use owner RPC `save_album_entries({p_album,p_revision,p_entries:[{id,caption},…]})` for complete
ordering/caption persistence. The array must contain every current entry exactly once. The array
order becomes zero-based `sort_order`; the transaction either saves all edits or none. Returns the
resulting revision. Direct single-row caption/order writes remain compatible, but the studio must
use this full-set operation for reorder. Entry reassignment preserves authored caption/order.

## Connection, upload and assignment actions

| Studio action/body | Successful response / semantics |
| --- | --- |
| `{action:"connection"}` | `{connected,connectionId,channel:{id,title}\|null,refreshDeadline,continuingConsent}`. Reading does not refresh clocks. |
| `{action:"connect",continuingConsent:true}` | `{authorization_url}`. UI must explain continuing maintenance consent before initiating. Creates a ten-minute one-use PKCE attempt, never an album/workflow. Disconnect existing temporary/continuing consent first. |
| `{action:"complete",state,code}` | `{connected:true,channel,continuingConsent:true}`. `s_…` callback states also route through existing `youtube` action `complete` at the root `?youtube_callback=1` callback. UI must preserve existing root callback handling. |
| `{action:"disconnect"}` | `{disconnected:true,providerRevocationPending}`. Immediately removes authorized links/credentials/jobs; independent content survives. Requests provider revocation and schedules retries. |
| `{action:"prepare_upload",albumId}` | `{workflowId}`. Verifies owner and ongoing consent, creates/reuses that album's temporary seven-day upload workflow. It cannot select the earliest album. |
| `{action:"list",pageToken?}` | `{connectionId,items:[{id,title,processed,visibility,processing,thumbnailUrl,durationSeconds}],nextPageToken}`. Discovery includes actual Public/Unlisted, never Private. It reads the connected channel's automatic uploads playlist without modifying playlists/media. |
| `{action:"assign",albumId,providerVideoId,revision}` | `{entryId}`. Verifies ID, channel, successful processing and actual Public/Unlisted visibility. Creates a blank independently authored caption; provider title stays separate. Same-video retry in the same album returns its existing entry. The same video is allowed in other same-owner albums. |
| `{action:"reassign",albumId,entryId,providerVideoId,revision}` | `{entryId}`. Replaces only the attachment, preserving caption/order. Duplicate attachment to another entry in the album is rejected. |
| `{action:"unassign",albumId,entryId,revision}` | `{unassigned:true}`. Erases attachment without deleting authored content or revoking another album's grant. |

`revision` for assign/reassign/unassign is the displayed album revision. Provider operations recheck
connection before each request and database mutations lock/recheck owner, album and live grant
after responses. A disconnect/deletion wins over late callback/result writes. No arbitrary URL
import, browser-supplied verification or visibility changes are supported.

After `prepare_upload`, use the existing `/functions/v1/uploads` contract: `create` with
`workflowId,key,title,description,caption,visibility:"unlisted",confirmPublic:false,size,sha256,madeForKids`,
then dispatch/resume/permit/reconcile/preprint/cancel. Public/Private requests are rejected at Edge,
`request_upload`, `create_upload_job` and provider metadata construction, even if confirmed. Existing
resumable transfers, leases, daily quota/admission, one-use dispatch and ambiguous recovery remain.
Only trusted successful channel/processing/Unlisted/file-size/duration verification creates a saved
attachment. Transfer session material is cleared promptly on terminal states. Seven-day cleanup or
legacy download completion removes only the temporary subtree; saved associations/grants survive.

## Export actions and acknowledgements

POST `{action:"prepare_export",albumId}`. The worker captures authored revision, revalidates provider
identity/channel and every retained attachment, then returns the current ordered ready subset:

```json
{
  "snapshotId": "uuid",
  "albumId": "uuid",
  "revision": 12,
  "title": "Client album",
  "expiresAt": "ISO timestamp",
  "settings": {"qrSizeMm":25,"orientation":"portrait","printCaptions":true,"preset":1},
  "entries": [{"id":"entry uuid","caption":"Authored caption","visibility":"public","destination":"https://www.youtube.com/watch?v=synthetic48"}],
  "excluded": [{"id":"entry uuid","reason":"private"}]
}
```

Only currently verified Public/Unlisted successful entries are included. Exclusion reasons are the
entry states above or `verification_required`. No ready entries produces `no_ready_entries`.
Provider status changes can produce a mixed export; concurrent authored changes produce
`album_changed`. A provider outage fails preparation, without returning stale destinations.
Fresh preparation is always required; previous export success is not readiness evidence.

Generate browser SVG/print sheets from this snapshot. There is no server PDF service or permanent
rendered archive. Canonical direct destinations are constructed solely from trusted provider IDs.
After output succeeds, owner RPC `acknowledge_album_export({p_album,p_snapshot})` returns boolean.
It records a provider-free `album_exports` event and marks exactly that revision exported only if
the five-minute snapshot remains live and unchanged. Retry is idempotent. False means stale/missing
snapshot: reload/reprepare. Completion preserves saved assignments and continuing consent. Outputs
already downloaded do not change when the album changes.

The database preparation RPC is service-only and requires a recent backend fetch boundary; the
browser cannot skip provider revalidation by invoking it. Prepared destination payloads are never
stored in receipts. Clear in-memory snapshots/drafts on expiry, sign-out, disconnect and deletion.

## Operations and restoration

Saved provider rows and channel authorization are refreshed after 20 days; they expire after 29 days
from the last successful fetch, giving one calendar-day margin before the 30-day limit. Association
expiry is also bounded by its grant's earlier deadline. Reads, retries, token rotation and opening an
album do not extend association deadlines. Only a successful trusted fetch does. Expired rows are
unusable before physical cleanup. SQL deletion actually removes their fields; masking is insufficient.

Installed `pg_cron` jobs:

- `studio-provider-expiry`, every minute: SQL `studio_expire`, provider erasure/OAuth/unacknowledged
  export cleanup. It sweeps two minutes ahead in batches of at most 5,000 associations and 100 grants (at most 20,000 dependent entries). Existing workflow/session and revocation expiry cron
  remains. This path works independently of Edge/provider availability.
- `studio-refresh-and-deletion`, every ten minutes: `pg_net` dispatches service-authenticated
  `{action:"maintenance"}` to both `studio` and `account`. Account work retries Auth deletion and
  encrypted provider revocation, including inactive/deleted owners. The browser cannot invoke it.
- Studio claims at most two owners/run (200 entries/owner), reserves 12 general query units per
  claim and caps reservations at 1,000/UTC date. Failures back off from 15 minutes to six hours;
  reads/retries never reset original deadlines. SQL expiry still wins if refresh cannot succeed.
- Account maintenance processes at most 10 identities and 5 revocations/batch, preserving original
  deadlines. Disconnect/external rejection removes live data immediately; revocation retries retain
  only encrypted material until the earlier grant expiry or seven-day cleanup deadline.

A migration installs the schedules; HTTP work needs the existing shared project's URL/service-role
credential. The manual backend deployment now requires the **existing** `SUPABASE_SERVICE_ROLE_KEY`
secret and calls `studio_configure_maintenance` after deploying functions, then verifies configured
status. Never generate a new key/project for this feature. Credentials/config stay backend-only.
An unconfigured schedule writes `maintenance_not_configured` to the private log; deployment fails
if configuration cannot be established. This change does not run a hosted deployment.

Operators call service-only `studio_operations_status()` for configuration, due/near-deadline and
expired counts, recent failures/last success/sweep, pending accounts and revocation deadlines.
Check `cron.job_run_details` and `net._http_response` for SQL/HTTP failures (pg_net response history
is temporary). Monitor these from the existing operational system: alert if no expiry sweep for
five minutes, a configured dispatch fails, retained expired count is nonzero, provider rows approach
two days to expiry, or account/revocation work approaches six days. Investigate quota/key/provider
failures before the safety margin is exhausted. A successful handler alone is not rollout evidence;
record installed/configured jobs, an inactive-owner refresh and failed-retry/expiry evidence in
#48/#49 and the #10 release record. Logs contain counters/error codes, no provider IDs/payloads.

Refresh tokens are AES-GCM envelopes bound to owner, connection ID, purpose and versioned key ID.
Access tokens remain transient. `YOUTUBE_TOKEN_KEYS_JSON` contains the key ring and
`YOUTUBE_TOKEN_ACTIVE_KEY_ID` selects new envelopes; maintenance rotates surviving grants to that
key. Keep retiring keys until no live credential/session or unexpired revocation queue needs them.
Never drop keys based solely on successful deployment. Terminal authorization rejection removes
all capabilities for that grant, not merely the upload that happened to detect it.

Restore must occur behind disabled public access and disabled provider jobs, in an isolated recovery
environment. Replay an independently retained authoritative deletion ledger, then call service-only
`studio_sanitize_restore({p_ledger:[{resource_kind,resource_id,deleted_at},…]})`. It merges tombstones,
applies account/album/entry erasures, removes restored sessions/provider associations/credentials/
workflows/probe material/revocation queue and scheduler config, invalidates current export status,
and preserves surviving independent album content. Reconnect and explicitly reassign are required.
Reconfigure schedules using current credentials before reopening. Never replay upload initiations.
The restore test verifies fail-closed sanitization; physical backup exclusion/expiry, external erasure
ledger storage, key custody and a hosted restore drill remain operator gates. Sanitizing a restored
copy does not prove historical backups have been erased within applicable deadlines.

## Migration, compatibility and rollback

Default frontend mode remains temporary compatibility until #49 switches to studio. Legacy
workflows keep their original seven-day deadline and old completion semantics; none are silently
converted into ongoing consent. Previously purged links/grants are unrecoverable. The compatibility
Account screen now explicitly creates/selects the target album before temporary `youtube/connect`;
SQL `start_youtube_workflow` adds `p_album` and rejects omission. Deploy this small compatibility
frontend update with the backend before allowing new temporary connections. Existing callback root,
`w_…` OAuth state, resumable recovery and workflow print bookmarks remain supported.

Do not mix temporary and ongoing consent; disconnect/reconnect explicitly when selecting studio.
The old `channel-library`, workflow download actions, `/tools` historical probes and compatibility/
share endpoints remain during #49 integration. Restrict probes to synthetic/test-account validation;
do not route studio through legacy share/probe/playback actions. #49 must retire the old controls and
then remove unused backend actions/grants in a reviewed migration after callbacks/in-flight jobs
have drained. No callback path is removed in #48.

Rollback the studio UI to a compatible build and disable new studio initiation if necessary; retain
the additive schema, existing saved albums, Unlisted enforcement and expiry/revocation schedules.
Never roll back to forbidden upload choices, drop saved associations or stop expiry to hide an
incident. Use restore sanitization only for disaster recovery, with explicit reconnect messaging.

Reuse the shared hosted Supabase/Google setup approved in #12. No shared-host reset, production
activation, credentials creation, real Public upload or paid change is part of these tests. #8/#10/
#11/#12/#14 retain their remaining provider approval, quota/headroom, hosting availability, backup/
restore and operator/manual paper-scan validation gates. #49 owns production studio UI/E2E sign-off.

## Implementation validation — 1 December 2026

Passed on the isolated `videoalbum-issue48` stack (ports 55320–55324), using synthetic identities,
provider fixtures and metadata only. The existing compatibility stack/shared hosted project was not
reset or deployed. Commands ran from `mvp/`:

```sh
npm ci --ignore-scripts
npm run style:check
npm test
npm run check
npm run build
supabase db reset --local --workdir /Users/studniarek/Workplace/VideoAlbum/issue48-test-stack
npm run test:db -- --workdir /Users/studniarek/Workplace/VideoAlbum/issue48-test-stack
SUPABASE_WORKDIR=/Users/studniarek/Workplace/VideoAlbum/issue48-test-stack npm run types:db:check
SUPABASE_WORKDIR=/Users/studniarek/Workplace/VideoAlbum/issue48-test-stack npm run test:local
PLAYWRIGHT_CHANNEL=chrome npm run test:routing
SUPABASE_WORKDIR=/Users/studniarek/Workplace/VideoAlbum/issue48-test-stack PLAYWRIGHT_CHANNEL=chrome npm run test:browser
```

Results: 446 SQL/RLS checks, 76 Deno tests plus 13 Node script tests, Auth/REST/Edge integration,
48 routing/print/recovery browser tests and 17 authenticated browser tests. Chrome was used because
the pinned Playwright Chromium binary was not cached. Optional local analytics/Studio images were
excluded after registry certificate failure; backend test images were cached. Docker-shared workspace
paths were required for local Edge entrypoints. These environment adjustments do not change app code.

Unperformed live checks: hosted migration/deployment/smoke, configured hosted cron/pg_net execution,
real continuing-consent/refresh/revocation, real uploads, production studio E2E (#49), hosted backup/
restore/physical erasure, provider quota/approval and representative paper/iPhone/Android scans.
These remain explicit release/operator gates; disposable tests do not establish live sign-off.
