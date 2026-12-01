# Album workflow decisions

The owner accepted **Create Album → Assign Videos to Album → Design Labels → Review & Export** on
26–27 November 2026. This saved-album workflow is now MVP scope under [ADR 003](ADR-003-persistent-albums.md),
with backend #48 and production studio UI #49. It supersedes the October deferral of album controls.

Every QR continues to represent one verified Public/Unlisted YouTube video. A single QR for an entire
album, public album pages and app-hosted playback/resolvers remain deferred and require a separate
destination/lifecycle decision. Reading YouTube's automatic uploads playlist is discovery only; the
app does not create or edit YouTube playlists or alter existing video visibility.
