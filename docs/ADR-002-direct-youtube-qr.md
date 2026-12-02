# ADR 002: Direct YouTube QR codes

Status: accepted 22 October 2026; **partially superseded by [ADR 003](ADR-003-persistent-albums.md)**
on 26–27 November 2026.

Each video QR contains its canonical direct `https://www.youtube.com/watch?v=VIDEO_ID` destination.
Scanning never calls VideoAlbum, requires an app account, or depends on app hosting. App resolvers,
public album/cover pages, a single QR for an album and app-hosted playback are outside scope.
The owner collects pilot feedback face to face; no app feedback table or public submission endpoint.

ADR 003 replaces this ADR's original temporary-only destination retention, ban on re-export,
workflow-only authorization, and Public/Private upload options. The current rule is Unlisted-only
uploads, trusted assignment of existing Public/Unlisted videos, and persistent editable albums with
continuing consent and scheduled provider refresh/deletion. The exact implemented contract is
[mvp/ALBUM-STUDIO.md](../mvp/ALBUM-STUDIO.md). Previously purged data cannot be recovered.

The seven-day maximum still applies to expendable upload jobs, upload-only inputs and resumable
capabilities. Clear terminal transfer capabilities promptly; OAuth state remains one-use/ten minutes.
Compatibility workflows retain their original deadlines and completion behavior. Saved associations
are separate and must survive export and temporary workflow cleanup.

Private, unavailable, foreign-channel and unprocessed videos are not printable. Revalidate provider
identity/channel, processing and actual visibility before every new export. No anonymous playback
worker/probe/attestation is required. Manual paper scans remain release validation.

Owner-only RLS and backend verification protect provider metadata and capabilities. Disconnect and
account deletion stop new provider requests immediately, request revocation and erase authorized
provider data promptly within seven calendar days or an earlier deadline. Independent album content
survives provider cleanup. App deletion never alters YouTube media or printed codes.

Never log provider response bodies, tokens, video/channel IDs, watch/session URLs or QR payloads.
Backups and restoration cannot extend deadlines or resurrect erased links. Excluding provider data
or verifying physical erasure remains an operator gate; encryption alone is insufficient.
