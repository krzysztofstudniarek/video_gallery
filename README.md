# Video Album / Fotoplastikon

Turn videos hosted in your own accounts into QR codes for a physical photo album.

## Project status

The active Supabase MVP workspace is in [mvp/](mvp/README.md), with a React/TypeScript/Vite frontend, SQL/RLS tests, generated database types and pull request CI. The compatibility app has been validated on staging. The original 2017 Python 2/Bottle prototype remains as reference. Do not deploy the legacy application for public use: its authentication, ownership checks, dependencies and filesystem storage require replacement.

## Free MVP

The product flow is **Create Album → Assign Videos to Album → Design Labels → Review & Export**.
[Persistent-album backend #48](mvp/ALBUM-STUDIO.md) preserves editable client albums, captions,
ordering, print settings and verified assignments across exports and authenticated sessions. #49
delivers the production studio UI. New uploads are Unlisted only; existing Public/Unlisted channel
videos can be assigned after trusted verification. Private videos cannot be printed. Each QR links
directly to YouTube, independently of app hosting. Continuing authorization and scheduled provider
refresh/deletion govern saved associations; temporary upload capabilities keep seven-day deadlines.
No video files are stored. See [ADR 003](docs/ADR-003-persistent-albums.md) and the exact
[backend/rollout contract](mvp/ALBUM-STUDIO.md).

- [MVP scope and architecture](docs/MVP.md)
- [Bookmarkable navigation and implementation plan](docs/ROUTING.md)
- [Minimal video list and existing Unlisted channel videos](mvp/VIDEOS.md)
- [Future album creation and one QR code per album](docs/FUTURE.md)
- [Accepted direct YouTube QR and simple retention decision](docs/ADR-002-direct-youtube-qr.md)
- [Free MVP milestone](https://github.com/krzysztofstudniarek/video_gallery/milestone/1)
- [Implementation backlog](docs/MVP.md#implementation-order)
- [Contributing](CONTRIBUTING.md)
- [Authentication, browser sessions and account deletion](mvp/AUTH.md)

YouTube uploads are required for the MVP. Other platforms, payments, AI features and service-owned video hosting are deferred. Applicable Google/YouTube approvals and quotas must be verified before public launch.

## MVP stack

Supabase Auth for Google sign-in, Supabase PostgreSQL with row-level security for metadata, and TypeScript/Deno Edge Functions for YouTube OAuth, upload coordination and pre-print verification. React/TypeScript/Vite supplies the frontend and browser-generated styled QR sheets. Supabase is the backend; frontend hosting, SPA routing and OAuth callbacks are validated in #26, with production activation and operations in #10. #25 is recorded in ADR 002; it supersedes the app redirect/album-sharing plan. ADR 003 adds scheduled provider refresh/deletion for saved albums; no app-hosted QR resolver is required.

This supersedes the Python/FastAPI/Cloudflare architecture: Supabase Edge Functions do not host Python. The original Python code and any local spike work remain reference; no new Python service is planned. Issue #1 validates the Supabase stack.

## Legacy source

`application.py`, `src/`, `views/`, `static/`, `tests/`, and the Pipfiles remain intact as reference. The active [Supabase workspace](mvp/README.md) provides local development and validation commands. The earlier Python Workers spike remains preserved locally in backend/.

## Feedback and privacy

Public GitHub issues are suitable for general suggestions and sanitised bug reports. Never post unlisted video URLs, printed QR images, family media, credentials or personal information. The owner collects pilot feedback face to face; the app has no feedback form or feedback storage.

## Hosting

The frontend is deployed on Vercel, currently backed by the staging Supabase project. Use [video-gallery-flax.vercel.app](https://video-gallery-flax.vercel.app/) temporarily while the owner’s network blocks the new [momentsreply.com](https://momentsreply.com/) domain. Google login and separate YouTube authorization were owner-confirmed on 29 October 2026. #26 now owns bookmarkable browser-history routes, reload/Back/Forward behavior and remaining callback/host-privacy validation. Production Supabase environments, activation, usage limits, backups and release checks remain in #10; the live domain is not a production-readiness claim.

Supabase Free can pause after low activity. Select production hosting for upload availability and reliable expiry cleanup; printed YouTube codes continue independently of the app. See [backend architecture](docs/ADR-001-supabase.md) and [direct-QR decision](docs/ADR-002-direct-youtube-qr.md).

## Staging deployment

The [deployment guide](mvp/DEPLOYMENT.md) separates the Vercel frontend from the manually triggered Supabase backend workflow. The workflow applies migrations, deploys functions and runs smoke checks; it no longer builds or publishes a Pages frontend. The guide includes the one-time unpublication of the existing Pages site after this change is merged. Live Google sign-in and browser-to-YouTube validation evidence is recorded in the [workspace README](mvp/README.md), with current host/callback evidence in the deployment and routing plans.
