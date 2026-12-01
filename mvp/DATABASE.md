# Production metadata and security contract

The active schema is defined by additive migrations in `supabase/migrations/`. [ADR 003](../docs/ADR-003-persistent-albums.md)
and the [Album Studio API/lifecycle contract](ALBUM-STUDIO.md) govern persistent albums; ADR 002
continues to govern direct per-video YouTube QR destinations. Legacy Python sources are reference.

## Owner data and protected evidence

| Relation | Data and access |
| --- | --- |
| `profiles` | Auth identity reference/display name; owner reads/edits authored fields. Deletion markers are backend-owned. |
| `albums` | Title, optional client/event fields, order, preset, print settings. Owner CRUD; revision/timestamps/export metadata are backend-owned. |
| `videos` | Independently authored caption/order tied to one owner-owned album. Capacity includes all drafts. Provider cleanup does not remove these rows. |
| `saved_video_associations` | Minimal API-derived ID/title, actual visibility/processing, grant provenance, trusted fetch/refresh/expiry timestamps. Owner-read-only RLS, backend writes. Unique provider ID per album; same-owner albums may independently use one video. |
| `album_exports` | Owner-readable output event/count/revision; no provider destination or rendered file archive. |
| `upload_workflows`, `upload_jobs`, `youtube_connections` | Existing seven-day temporary transfer/compatibility records. A workflow may reference continuing consent but cannot own/cascade-delete a saved attachment. |
| `videoalbum_private.album_connections`, `album_oauth` | Explicit continuing consent, encrypted versioned refresh credentials and ten-minute one-use PKCE state. Private schema is not exposed. |
| `videoalbum_private.album_export_preparations` | Five-minute revision/count ticket, no destination payload. Acknowledged tickets support output receipts. |
| Private session, controls, idempotency, quota, deletion/revocation and maintenance tables | Backend-only capabilities and bounded operational work. No anonymous/user table or RPC access. |

RLS ties every exposed child to the caller's owner-owned parent. Column grants keep verification,
revision, provenance and deadlines unforgeable. Backend mutation functions lock the owner/album and
recheck live profile/grant/deadlines. Composite FKs prevent cross-owner attachments. Every insert is
serialized for 5-album, 50-entry/album and 200-entry/account capacity. Atomic full-set ordering/caption
RPC checks expected revision; duplicate/missing/foreign entries roll back the entire transaction.

Generated types contain the **public schema only**; types do not confer permission to call privileged
RPCs. `videoalbum_private` must never enter exposed schemas or frontend type generation.

## Transfers, assignments and export

Unlisted is the only accepted new-upload visibility. Edge validation, still-callable SQL request APIs,
insert guard and provider metadata construction reject Public/Private. Existing Public/Unlisted
selection verifies exact ID, connected-channel identity and processing through trusted YouTube API
responses. Assignment does not alter provider visibility. Private/unprocessed/foreign/missing videos
cannot establish printable attachments. Backend verification fields cannot come from the browser.

A successfully verified new upload establishes its saved association only for the explicitly targeted
album and only after file size/duration verification. Existing dispatch leases, admission, idempotency
and ambiguous-dispatch handling remain. Neither retries nor restore may blindly initiate a new upload.
Temporary sessions are erased on terminal transfer, and temporary workflow cleanup keeps original
seven-day deadlines. Saved attachments and independently consented grants do not cascade from jobs.

Export revalidates retained metadata, captures ordered current entries/settings, reports exclusions,
and provides canonical direct watch URLs only for fresh Public/Unlisted successful entries. Snapshot
acknowledgement records an output only for that unchanged revision. Authored or association/state
changes invalidate current exported status. Provider timestamp-only refresh does not. Export never
deletes an album, valid association or reusable consent, and never changes old downloaded files.

## Erasure and restoration

Saved associations/channel metadata refresh after 20 days and expire after 29 days from successful
fetch, bounded by earlier authorization deadlines. Reads, retries and credential rotation do not reset
the video clock. Minute SQL expiry physically removes provider fields independently of Edge/provider
availability. Ten-minute scheduled HTTP maintenance refreshes inactive owners and retries account
identity deletion/provider revocation with bounded batches/quota/backoff. Operators must configure,
monitor and validate the schedules; handler implementation alone is not live sign-off.

Disconnect/revocation immediately removes live capabilities and saved authorized fields, preserving
independent captions/design. Bounded encrypted revocation material survives only until its original
earlier deadline/seven-day maximum. Album/entry deletion affects its own attachments; other albums
retain valid grants. Account deletion blocks access, removes live Auth sessions, erases owned data
and queues provider/Auth retries. No app operation deletes YouTube media or changes printed codes.

Deletion tombstones survive identity deletion. Restore behind disabled access/jobs, replay the external
authoritative ledger and invoke `studio_sanitize_restore` before reopening. It discards restored
provider credentials/links/sessions/jobs/queues/configuration and applies account/album/entry erasures,
preserving surviving authored content. Owners explicitly reconnect/reassign. Physical backup erasure,
external ledger retention, key custody and a hosted restore drill remain operator gates. See the
[operations runbook](ALBUM-STUDIO.md#operations-and-restoration); encryption/masking alone is not erasure.

## Verification

`npm run test:db` explicitly selects all SQL test files. `npm run test:local` uses disposable Auth-issued
JWTs, direct PostgREST and Edge calls to test ownership, privileged-field denial, fresh-session reopen,
settings/order/caption persistence, stale export acknowledgement and deletion. Provider HTTP fixtures
are synthetic unit tests, never shared-host resets or real video uploads. Run `npm run reset`, SQL/RLS,
local integration, generated types/check, style/test/type/build checks against an isolated local stack.
The exact API requests/responses/errors and compatibility/rollout/rollback contract live in
[ALBUM-STUDIO.md](ALBUM-STUDIO.md).
