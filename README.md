# DisasterX AI — Agentic Disaster Assessment & Response System

DisasterX AI is a full-stack geospatial, computer-vision, and multi-agent AI command platform for disaster assessment and human-approved emergency response planning.

## Core Modules & Routes
- `/` — Space-themed mission overview and live system health telemetry
- `/dashboard` — Live analytics dashboard (real database metrics or explicit Sample Data / DEMO MODE badges)
- `/satellite` — Sentinel-1 SAR / Sentinel-2 / ISRO Bhuvan connector status, STAC search, GeoTIFF upload, multi-temporal before/after comparison
- `/uav` — Drone image & video upload, FFmpeg frame extraction, EXIF/XMP GPS & gimbal attitude extraction, 7-class CV detection
- `/agents` — Central 8-agent orchestrator with real-time execution records and mandatory Human-in-the-Loop (HITL) approval gate
- `/map` — Interactive open-source Leaflet geospatial dashboard with layer toggles, bounding footprints, search, coordinate readout, and before/after swipe
- `/reports` — Automated **PDF**, **CSV**, and **GeoJSON** export distinguishing **Observed Data**, **Estimated Values**, and **AI Recommendations**
- `/resources` — Critical facilities & rescue inventory management
- `/support` & `/admin/support` — Customer help centre, anti-spam verification, unique ticket reference generation, email notifications (Resend/SendGrid/SMTP), and admin reply console
- `/admin/settings` — Protected write-only secret configuration, provider health, and security audit trail

## Environment Setup
1. Copy `.env.example` to `.env.local` and set at minimum:
   - `DISASTERX_SESSION_SECRET` (random 32+ chars)
   - `DISASTERX_ADMIN_EMAIL` and `DISASTERX_ADMIN_PASSWORD` (for initial admin provisioning)
2. Optionally configure AI CV/multimodal keys, Sentinel/Bhuvan credentials, UAV stream URL, and Resend/SendGrid/SMTP email credentials via `.env.local` or `/admin/settings`.
   - When no external CV model is configured, the detection pipeline transparently operates in **DEMO MODE**.

## PostgreSQL & Background Analysis
- Without `DATABASE_URL`, the app uses its local SQLite database. Without `REDIS_URL`, media analysis runs synchronously in the web process.
- To use PostgreSQL, configure `DATABASE_URL` (and `DATABASE_SSL=true` when required by the provider), then run `npm run db:migrate`. To copy existing SQLite records first, set the same `DATABASE_URL` and run `npm run db:import-sqlite`.
- When `REDIS_URL` is configured, the API enqueues analysis jobs. Run `npm run worker:analysis` as a separate process to consume them.
- The web process and worker must share the same persistent `DISASTERX_UPLOAD_DIR` because queued jobs store local upload paths in PostgreSQL. A shared/object-storage upload backend is not implemented yet; do not run the worker on an isolated filesystem.
- Production requires a stable `DISASTERX_SESSION_SECRET` with at least 32 bytes and `REDIS_URL` for shared rate limits. Configure `DISASTERX_TRUST_PROXY=true` only when your trusted edge proxy overwrites `X-Real-IP`; otherwise all requests share a conservative rate-limit identity.
- Secrets are stored in server environment variables or encrypted in the application database; Google Cloud Secret Manager integration is not implemented.

## Verification Commands
```bash
npm run typecheck
npm run lint
npm test
npm run test:coverage
npm audit
npm run build
```
