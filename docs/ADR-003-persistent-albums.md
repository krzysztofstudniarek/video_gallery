# ADR 003: Persistent editable albums and repeatable exports

Status: **accepted by the owner on 26 November 2026** during UI design.
This records the product and retention policy. Issue #48 implements the backend contract in
[mvp/ALBUM-STUDIO.md](../mvp/ALBUM-STUDIO.md). Production studio UI and integration remain #49;
implementation does not establish deployment or operational sign-off.

## Decision and precedence

VideoAlbum serves photographers preparing client photo albums, with a clean studio interface
optimized for desktop use. The primary workflow is:

**Create Album → Assign Videos to Album → Design Labels → Review & Export**

Albums are saved projects. Owners can reopen an album, edit its details, video assignments,
captions, ordering and label design, then generate fresh previews and exports. Exporting or
finishing a preparation session does not delete the album or its valid video associations.

This decision supersedes ADR 002 wherever it requires deletion of saved video associations at
workflow completion, prohibits later QR regeneration, limits credentials to a single workflow,
or excludes periodic provider refresh. It also supersedes the earlier deferral of album management
in MVP.md and FUTURE.md. ADR 002 remains the historical decision and continues to apply to direct
YouTube QR destinations, access controls, temporary upload capabilities and deletion safeguards
except where explicitly revised here. Existing implementation documents describe the POC until
migrations and application changes implement this decision; this document takes precedence for
new product work. Previously purged attachments cannot be recovered by this policy change.

## Upload visibility amendment — 27 November 2026

The owner now requires all new uploads through VideoAlbum to be **Unlisted only**. Remove the
visibility selector and Public confirmation flow; explicitly request Unlisted on every upload.
Production upload endpoints must reject Private or Public requests rather than trusting the UI.
Existing Public and Unlisted videos may be selected from the connected channel after trusted
processing, ownership/channel and visibility checks. Private videos remain ineligible for printing.
Do not change an existing video's YouTube visibility when assigning it to an album.

This supersedes earlier permission to upload Private or explicitly confirmed Public videos in
ADR 002, MVP.md and historical implementation documents. The backend now rejects non-Unlisted uploads at Edge and SQL boundaries and discovers existing
Public/Unlisted videos. Deploying and validating these changes remains a release operation.

## Album and export behavior

- Retain independently authored album details, captions, ordering and label settings until the
  owner deletes the relevant entry, album or account. Retain any user-selected client/event fields
  under the same rule if those fields are introduced; their UI is not prescribed by this decision.
- Retain the minimum authorized YouTube video association needed for later editing and QR
  regeneration while authorization remains valid and provider-data refresh succeeds.
- Reopening an album restores its saved work. A completed export is an output, not a terminal
  album state. Subsequent edits do not change files already downloaded or codes already printed.
- Re-exports use current album content and trusted provider checks. Never infer current print
  eligibility solely from a previous successful export or stale metadata.
- Generate print sheets, individual codes and captions-and-links exports on demand from retained
  album data. A permanent server archive of rendered PDFs/SVGs is not required.
- Each video QR continues to encode its final YouTube watch URL. One QR for an entire album,
  app-hosted playback, public album pages and redirects remain separate, unapproved decisions.
- Deleting an album or unassigning a video affects app data only; it must not delete the source
  video from YouTube. Shared underlying associations must not bypass owner boundaries or delete
  another album's valid reference.

## Retention and authorization

| Data | Revised policy |
| --- | --- |
| Independently authored album/entry data and label design | Retain until applicable owner deletion; no seven-day preparation-session expiry. |
| Saved API-derived video/channel identifiers, watch URLs and required metadata | Owner-only album associations, distinct from temporary jobs. Refresh or delete within 30 calendar days of the last successful fetch/refresh, or earlier if required by revocation/deletion. Keep only needed fields. |
| Processing, visibility and print eligibility evidence | Trusted backend fields with verification timestamps. Revalidate before each export; old evidence does not permanently authorize printing. |
| YouTube credentials | Encrypted, backend-only, retained only as necessary under explicit continuing consent to maintain saved album associations. Finishing an export does not revoke that consent. Stop use immediately on disconnect or detected revocation. |
| Upload jobs, upload-only inputs, resumable-session capabilities | Remain temporary: erase terminal session capabilities promptly; clear remaining temporary data at completion/cancellation or the original seven-day workflow deadline, whichever is earlier. Promote only verified, owner-authorized associations into saved album storage before cleanup. |
| OAuth state / PKCE | Single use, ten-minute expiry, unchanged. |
| Downloaded/printed artifacts | Controlled by the user; independent of app session cleanup. No promise that the app can recover an identical historical export. |
| Logs, backups and recovery copies | Keep existing redaction rules. Backups cannot extend provider refresh/deletion deadlines or resurrect deleted associations; restore must apply deletion records and expiry checks before access. |

Use a scheduled backend refresh/expiry process covering inactive owners, with retries and safety
margin before the 30-day deadline. Reads, exports, refreshes and cleanup must enforce authorization,
ownership and deadlines. Opening an album or retrying a failed request does not reset a data
refresh deadline. If refresh cannot succeed before expiry, erase the affected API-derived fields
and derived artifacts instead of retaining them indefinitely. Hide stale data immediately when
it is no longer authorized for display/use.

Keep independently authored album content when provider data must be removed. The entry becomes
**Reconnect / reassign video required**; it is not exportable until the owner reconnects, reassigns
if necessary, and verification succeeds. Explain this recovery path in the UI. Persistent albums
do not guarantee permanent YouTube availability or recoverability of erased video links.

On explicit disconnect, stop requests immediately, request token revocation, and remove credentials
and authorized provider data as soon as possible and within seven calendar days, preserving
independent app content. On detected external revocation or terminal authorization rejection,
stop requests and apply the same seven-day product cleanup maximum (or any earlier existing
expiry). Do not keep hidden usable links or QR payloads as a substitute for deleting API data.

On entry/album/account deletion, deny access immediately and remove applicable data as soon as
possible and within seven calendar days, respecting any earlier expiry. Account deletion also
stops work, revokes app sessions and requests provider revocation. Bounded revocation retries may
retain only the encrypted token necessary for revocation, never for new API calls. Physical
YouTube videos and already printed codes remain unaffected by app deletion.

## Provider policy basis

Checked 26 November 2026 against [YouTube Developer Policies, III.D.3 and III.E.4](https://developers.google.com/youtube/terms/developer-policies).
Applicable stored API data must be refreshed or deleted within 30 calendar days; in-app consent
revocation requires immediate token revocation requests and authorized-data deletion within seven
calendar days. User deletion requests must be completed as soon as possible and within seven days.
The product chooses a seven-day cleanup maximum after detected external revocation as well.
Long-lived albums do not exempt API-derived data, including encoded identifiers, from these rules.

## Implementation handoff and acceptance

Backend implementation and disposable validation are recorded in [the contract](../mvp/ALBUM-STUDIO.md).
The complete product still requires the following backend, UI and operator acceptance together:

1. Add owner-only persistent album/video association storage with provenance, refresh deadlines
   and protected verification fields; keep upload jobs and capabilities separate.
2. Add continuing-consent connection storage and scheduled provider refresh/deletion, including
   inactive owners, quota budgeting, failure handling, revocation and restore behavior.
3. Add album creation/list/detail and editing, assignment, label design and repeat-export UI.
   Replace terminal “Finish workflow” messaging with saved-album/export messaging where appropriate.
4. Verify reopening after export, browser reload and a new session restores valid assignments,
   captions, ordering and style and allows another export after fresh provider verification.
5. Verify session cleanup removes capabilities without deleting valid saved associations; failed,
   ambiguous or cancelled uploads never create unverified saved assignments or duplicate uploads.
6. Verify expiry/revocation removes API-derived links while preserving independent album content;
   reconnect/reassignment recovers work without restoring erased data from hidden copies.
7. Verify owner isolation, entry/album/account deletion, backup erasure/restore, and no changes to
   YouTube videos or printed codes. Private, unavailable, unprocessed or otherwise ineligible
   destinations cannot pass the print check.

No live schema, cleanup schedule, account settings, deployment or GitHub issues are changed by
accepting this policy. Existing pilot limits remain unchanged; recurring refresh costs and quotas
must be accounted for before enabling persistent provider associations.
