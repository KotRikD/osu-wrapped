# osu! Wrapped 2026 — TypeScript + NestJS + Next.js Rewrite Design

**Date:** 2026-12-07  
**Status:** Approved  
**Target Repository:** `D:\Projects\osu-wrapped`  
**Reference Architectures:** `D:\Projects\vrcatalogue` (monorepo, NestJS API + Worker, BullMQ/Redis, Drizzle/PostgreSQL, Docker Compose) and `D:\Projects\playosupro-monorepo\playosu-pro` (Next.js App Router + FSD frontend organization)

---

## 1. Intent & Why

`osu-wrapped` (currently v1.2.25) is a Vite + vanilla JS SPA backed by Netlify Functions and Neon PostgreSQL. Under real player traffic, its serverless architecture hits structural limits:

1. **osu! API v2 rate-limit pressure (~60 req/min sustained):** Request pacing (`wrapped_api_admit`) and the player queue (`wrapped_review_claim_v2`) rely on PostgreSQL `FOR UPDATE` row locks and browser-driven multi-stage polling (`stage=core|tags|full`).
2. **Ephemeral caches on serverless cold starts:** Beatmapset metadata, difficulty owners, mod-adjusted attributes, Osekai medals, TheAudioDB portraits, and global stats live largely in per-instance `Map` caches or encrypted blobs in Neon, causing repeated upstream osu! API calls.
3. **Duplicate upstream fetches:** Both `enrichMapDates` and `enrichSkillsetTags` independently request `GET /api/v2/beatmapsets/{id}`.
4. **Platform lock-in:** Hard dependency on Netlify Functions, Netlify CDN headers, `@neondatabase/serverless`, and external GitHub Actions for daily catalogue refreshes.

The goal of this rewrite is to move `osu-wrapped` onto a self-hosted **TypeScript + NestJS + Next.js + pure PostgreSQL (Drizzle ORM) + Redis (BullMQ)** stack so it stays fast and reliable under peak traffic without hitting osu! API rate limits or overloading the database, while preserving full functional and visual parity with the existing app.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Full feature parity with v1.2.25:**
  - osu! OAuth sign-in (`identify public`), session management, sign-out.
  - Personal Wrapped for all four modes (`osu`, `taiko`, `fruits`, `mania`): top-200 2026 best-score aggregation, monthly activity, average accuracy + grade, highest combo, favorite mod + full mod breakdown + official colored SVGs, top 25 PP plays, top mappers (including difficulty-level guest owners) and artists, rarest 2026 medal (Osekai), beatmap averages (base + mod-adjusted attributes), community-tagged skillsets, favorite mapper/artist beatmap panels.
  - All 27 playstyle clubs (`2026-v29`) and 6 mapping clubs (`mapping-2026-v1`), including primary/secondary selection, evidence weighting, club legends, and pseudonymous community percentages.
  - Personal mapping stats (hosted 2026 submissions across ranked/loved/pending/graveyard) and mapping-only Wrapped eligibility.
  - Interactive 29-slide audio slideshow with opening/finale tracks, beatmap previews, mapper/artist quizzes, sound effects, reduced-motion, and mobile adaptations.
  - Portrait & landscape PNG recap card generator, recap preview/zoom, JSON export, and share panel (X/Twitter, Bluesky, copy, download, native share).
  - Global stats (2026 top 25 PP plays from top 1,000, popular 2026 mapsets, global mod usage, ranked genres, ranked mapper leaderboard, community milestones) plus embedded ReplayViewer (with ownership / global top-25 verification) and JoSu beatmap viewer.
  - Offline-capable bundled demo mode for all 4 modes (without OAuth, database, or queue).
  - Admin controls (site maintenance, pause new generation, season close, notice banner, pre-release countdown override, admin allowlist) and public unique-Wraps counter.
- **Rate-limit-safe osu! API orchestration:** Centralized Redis rate limiter with priority lanes, global `429 Retry-After` cooldown, request coalescing, and BullMQ deduplicated player queue with live progress (SSE + polling fallback).
- **Shared multi-tier caching (Redis + PostgreSQL):** Public osu! metadata (`beatmapsets`, `beatmaps/owners`, `beatmaps/attributes`) cached durably in PostgreSQL and hot-cached in Redis, shared across all players.
- **Self-hosted infrastructure:** Zero Netlify or Neon dependencies; pure PostgreSQL (`pg` + Drizzle ORM) + Redis + Docker Compose (`dev` and `prod`).
- **Verification parity:** Port existing domain and security regression test coverage (~58 test suites) to Vitest alongside `prettier`, `eslint`, `typecheck`, and `build`.

### Non-Goals
- Redesigning the visual style, slide flow, or club/scoring math (`2026-v29` / `mapping-2026-v1` formulas remain identical).
- Adding multi-language i18n in this rewrite (English UI parity first; FSD structure leaves room for `react-intl` later).
- Adopting HeroUI to replace custom slideshow/recap styling.
- Automatic data migration from an existing Neon database (fresh Drizzle-managed PostgreSQL schema).

### Anti-Goals
- Storing raw user OAuth access tokens in PostgreSQL or unencrypted BullMQ job payloads.
- Polling PostgreSQL on every client tick or every upstream osu! API call for queue position or rate-limit admission.
- Letting background snapshot jobs or bursts of player generations starve OAuth sign-ins or trigger cascading osu! `429` bans.
- Exposing `apps/api` directly to the public internet without the BFF boundary.

---

## 3. Constraints

- **No Netlify:** Remove `netlify/`, `netlify.toml`, `@neondatabase/serverless`, and Netlify CDN cache assumptions.
- **Pure PostgreSQL:** Standard `pg.Pool` + Drizzle ORM (`drizzle-orm/node-postgres`) against vanilla PostgreSQL 16/17.
- **Runtime & Tooling:** Node.js >= 22, `pnpm` workspace + `Turborepo`, strict TypeScript (ESM).
- **Root-domain hosting only:** Production deploys at a dedicated root subdomain (`https://wrapped.kotworks.cyou`, default `SITE_URL=https://wrapped.kotworks.cyou`). No Next.js `basePath` or subpath (`/osu-wrapped/`) mounting is required; OAuth callback is `${SITE_URL}/api/auth/callback` and static assets serve from `/`.
- **Configurable Deployment Constants:** Replace hardcoded owner ID (`7933825` / `ronaldonater`), release timestamp (`2026-11-29T00:00:00.000Z`), and target year (`2026`) with environment variables (`OWNER_OSU_USER_ID`, `RELEASE_AT`, `WRAPPED_YEAR`, `SITE_URL`) with safe defaults.
- **Security & Privacy:** Keep OAuth client secrets strictly server-side; encrypt session cookies with AES-256-GCM (`HttpOnly`, `SameSite=Lax`, `Secure` in prod); store community club assignments only under HMAC-SHA256 pseudonymous keys (`CLUB_TRACKING_SECRET`); never persist replay files; preserve strict SSRF allowlists and byte caps on media/replay proxies.

---

## 4. Approaches Considered

### Approach 1 (Selected) — `vrcatalogue` Backend/Monorepo + `playosu-pro` Next.js FSD + Drizzle ORM
- **Shape:** `pnpm + Turborepo` monorepo with `apps/api` (NestJS 11 HTTP/SSE + separate `worker.ts` BullMQ worker), `apps/web` (Next.js App Router + React 19 + Tailwind v4 organized in FSD layers), `packages/domain` (shared pure TS calculations), `packages/contracts` (Zod schemas), and `packages/db` (Drizzle ORM + `pg`). Redis powers BullMQ queues, the centralized osu! API rate limiter, Pub/Sub progress events, and hot caching; PostgreSQL stores durable shared caches, completed wraps, community stats, and admin/site settings.
- **Trade-offs:** Adds Redis alongside PostgreSQL in Docker Compose, but eliminates Postgres lock/polling contention, enables instant horizontal scaling, shares osu! metadata caches across all users, and matches the proven `vrcatalogue` operational blueprint.

### Approach 2 (Rejected) — PostgreSQL-Only Queue & Rate Limiter (No Redis)
- **Shape:** Same monorepo, using `pg-boss` / `SKIP LOCKED` and `UNLOGGED` Postgres tables instead of Redis.
- **Trade-offs:** One fewer container, but high-frequency rate-limit ticks and queue-status polling hammer Postgres WAL/IOPS during traffic spikes, and live SSE progress lacks native Pub/Sub.

### Approach 3 (Rejected) — Next.js-Centric with Prisma + Thin NestJS Worker
- **Shape:** Closer to `playosu-pro` (Prisma 7, OAuth and read routes inside Next.js, NestJS only for background jobs).
- **Trade-offs:** Splits database access, caching, and domain boundaries across two server runtimes, complicating contracts and rate-limit coordination.

**Decision:** User selected **Approach 1 with Drizzle ORM**.

---

## 5. System Architecture

### 5.1 Monorepo Layout

```text
osu-wrapped/
├── apps/
│   ├── api/                     # NestJS 11 (Express 5)
│   │   └── src/
│   │       ├── main.ts          # HTTP + SSE API server (AppModule)
│   │       ├── worker.ts        # Dedicated BullMQ worker process (WorkerModule)
│   │       ├── app.module.ts
│   │       ├── worker.module.ts
│   │       ├── common/          # drizzle, redis, env, security guards, zod pipes
│   │       └── modules/
│   │           ├── auth/        # osu! OAuth login/callback/logout, encrypted session cookie
│   │           ├── osu-api/     # OsuAppTokenService, OsuRateLimiterService, OsuClientService
│   │           ├── wrapped/     # Job enqueue, status, SSE stream, refresh, generation pipeline
│   │           ├── community/   # Playstyle & mapping club percentages + unique generation counter
│   │           ├── global/      # Global top 25 PP, popular mapsets, genres, ranked mappers
│   │           ├── media/       # Replay proxy, cover/avatar/medal/TheAudioDB proxy + disk cache
│   │           ├── admin/       # Site settings, release gate override, admin allowlist
│   │           ├── snapshots/   # BullMQ repeatable jobs (global top plays, Osekai, mappers, cleanup)
│   │           └── health/      # Liveness & readiness (Postgres + Redis checks)
│   └── web/                     # Next.js App Router (React 19, Tailwind v4, output: 'standalone')
│       ├── public/              # Ported fonts, mod SVGs, sounds, demo images/audio
│       └── src/
│           ├── app/             # Routes + /api/[...path] BFF proxy (with SSE pass-through)
│           ├── widgets/         # Dashboard, Slideshow, RecapModal, GlobalStats, QueueRoom, AdminPanel
│           ├── features/        # Auth, ModeSwitcher, WrapLoader, ReplayViewer, BeatmapViewer, Share
│           ├── entities/        # WrappedReview, Club, Score, Medal, GlobalStats, SiteSettings
│           └── shared/          # Typed API client, audio engine, canvas renderer, UI primitives
├── packages/
│   ├── domain/                  # Pure TS port of scoring, 27 clubs, 6 mapping clubs, mods, accuracy,
│   │                            # skillsets, beatmap averages, eligibility, combo, demo data helpers
│   ├── contracts/               # Zod schemas & inferred TS types shared by api, worker, and web
│   └── db/                      # Drizzle schema, pg.Pool factory, drizzle-kit migrations
├── docker/
│   ├── api.Dockerfile           # Builds both main.js and worker.js
│   └── web.Dockerfile           # Next.js standalone build
├── docker-compose.yml           # Local dev: postgres:17-alpine + redis:7-alpine
├── docker-compose.prod.yml      # Prod: postgres + redis-queue + redis-cache + api + worker + web
├── turbo.json
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

### 5.2 osu! API v2 Token Separation & Rate-Limit Protection

#### Token Separation
1. **App Token (`client_credentials`, `scope=public`):**
   - Managed by `OsuAppTokenService`, cached in Redis (`osu:app_token`) with a distributed refresh lock (`SET NX`) and refreshed proactively 5 minutes before expiry.
   - Used by the Worker for **all public osu! API v2 endpoints**:
     - `GET /api/v2/users/{id}/{mode}` (profile, `monthly_playcounts`, `replays_watched_counts`, `user_achievements`)
     - `GET /api/v2/users/{id}/scores/best?mode={mode}&limit=100&offset=0|100&legacy_only=0`
     - `GET /api/v2/users/{id}/beatmapsets/{ranked|loved|pending|graveyard}?limit=100&offset=...`
     - `GET /api/v2/beatmapsets/{id}` (**single combined fetch** extracting both `ranked_date` and `related_tags`/`top_tag_ids` — cutting beatmapset calls in half compared to the old app)
     - `GET /api/v2/beatmaps?ids[]=...` (batched 50 IDs per request for `owners` / guest mapper credits)
     - `POST /api/v2/beatmaps/{id}/attributes` (mod-adjusted attributes)
     - Background catalogue scans for `ranked_mappers` and `popular_mapsets`.
   - **Builder verification note:** Confirm against live osu! API v2 that `GET /api/v2/users/{id}/{mode}` with a `client_credentials` token returns `monthly_playcounts`, `replays_watched_counts`, and `user_achievements`. If any field is omitted under `client_credentials`, fall back to passing an ephemeral AES-256-GCM encrypted user token stored in Redis with a short TTL (10 min), deleted immediately after the core fetch completes.
2. **User OAuth Token (`identify public`, inside encrypted `ow_session` cookie):**
   - Used **only synchronously in `apps/api`** for:
     - `POST /oauth/token` and `GET /api/v2/me` during sign-in,
     - `GET /api/v2/scores/{id}` and `GET /api/v2/scores/{id}/download` during replay viewing (after verifying score ownership or global top-25 membership).
   - Never persisted in PostgreSQL or BullMQ job data.

#### Centralized Redis Rate Limiter (`OsuRateLimiterService`)
- Implemented as an **atomic Redis Lua script** shared across all `api` and `worker` instances (zero Postgres locking).
- **Two Separate Redis Buckets:**
  - **General osu! API bucket:** Conservative ToS-compliant defaults via env (`OSU_API_MAX_RPM=60` sustained, `OSU_API_BURST=30` for fast cold-start/login bursts, `OSU_API_MIN_RPM=30` floor).
  - **Replay download bucket:** Separate strict limit (`OSU_REPLAY_MAX_RPM=10`) for `/api/v2/scores/{id}/download` so replay traffic never depletes or throttles Wrapped generation.
- **3 Priority Lanes (within the general bucket):**
  1. `signin`: OAuth token exchange, `/me`, replay ownership check. Always admitted ahead of `player` and `background` (reserves burst headroom).
  2. `player`: Active Wrapped generation enrichment.
  3. `background`: Scheduled global/catalogue snapshot refreshes. Yields whenever `signin` or `player` demand is active, except for a 1-in-10 fairness slot when a background job has been waiting.
- **Global `429` / `503` Cooldown + Adaptive Throttling (AIMD):** Any `429` response sets `osu:cooldown_until` in Redis from `Retry-After` (clamped between 15s and 300s; default 60s if header missing) and halves the effective RPM in Redis (down to `OSU_API_MIN_RPM`), gradually recovering back toward `OSU_API_MAX_RPM` after sustained clean `200` windows. All workers/API instances immediately respect the shared cooldown and effective RPM before making any upstream call.
- **Single-Flight Request Coalescing:** Identical in-flight public lookups (`beatmapset:{id}`, `attributes:{bmId}:{mode}:{mods}`, `owners:{bmId}`) share one upstream call via in-process promise deduplication + short Redis lock (`SET NX PX`), preventing duplicate API spend when concurrent jobs touch the same popular beatmaps.

### 5.3 Multi-Tier Caching Strategy

Because top-200 plays overlap heavily across osu! players, durable cross-user caching in PostgreSQL + hot Redis caching cuts per-player API calls from ~150+ (cold) down to ~5–15 (warm).

| Data Category | Redis Key & Hot TTL | PostgreSQL Table & Durable TTL | Notes |
| --- | --- | --- | --- |
| Beatmapset (`ranked_date` + skillset tags) | `osu:bms:{setId}` (6h) | `osu_beatmapset_cache` (7d; 404 neg-cache 6h) | Single fetch feeds both Map Dates & Skillset Tags |
| Beatmap difficulty owners | `osu:bm_owners:{bmId}` (6h) | `osu_beatmap_owners_cache` (14d) | Fetched in batches of 50 via `/api/v2/beatmaps?ids[]=` |
| Mod-adjusted beatmap attributes | `osu:bm_attr:{v}:{bmId}:{mode}:{mods}` (12h) | `osu_beatmap_attributes_cache` (30d) | Versioned (`ATTR_CACHE_VERSION`) for pp/SR updates |
| User core (`/users/{id}` + top 200 scores) | `osu:core:{userId}:{mode}` (5m) | — | Bypassed on manual Refresh |
| User mapping catalogue | `osu:mapping:{userId}` (15m) | — | Paginated 4 statuses; bypassed on manual Refresh |
| Completed Wrapped review | `wrap:result:{year}:{userId}:{mode}` (1h) | `wrapped_reviews` (24h, env `WRAP_CACHE_TTL_HOURS`) | Refresh allowed after per-user cooldown (`15m`) |
| Global top 25 PP plays | `wrap:global:top:{year}:{mode}` (15m) | `global_snapshots` (stale fallback) | Refreshed every 15m by worker |
| Popular 2026 mapsets & Ranked mappers/genres | `wrap:global:cat:{year}:{mode}` (6h) | `global_snapshots` (stale fallback) | Refreshed daily by worker; seeded from bundled JSON on first boot |
| Osekai medal rarities | `ext:osekai:medals` (12h) | `global_snapshots` (stale fallback) | Refreshed every 12h by worker |
| TheAudioDB artist thumbs & osu! covers/avatars | `ext:media_meta:{key}` (24h; 404 1h) | Disk cache (`MEDIA_CACHE_DIR`, 7d) | TheAudioDB upstream capped at 25 req/min in Redis |
| Club community % & generated total | `wrap:community:{kind}:{year}:{mode}` (60s) | `club_assignments`, `mapping_club_assignments`, `wrapped_generation_events` | Zero heavy counts on hot path |

### 5.4 Player Queue & Job Lifecycle (BullMQ + Redis)

#### Queue `wrapped-generation`
- **Deduplicated Job ID:** `wrap:${year}:${userId}:${mode}` (active/waiting jobs cannot be duplicated by opening multiple tabs or refreshing).
- **Modes & Detail:** Supports `detail: 'full' | 'essential'` and upgrading an `essential` wrap to `full` (reusing stored core scores without refetching `/scores/best`).
- **Worker Concurrency:** Configurable (`WRAP_WORKER_CONCURRENCY`, default `2`). Concurrency allows cache-hit jobs to finish immediately while another job awaits an osu! API slot; actual upstream RPS is strictly bounded by `OsuRateLimiterService`.
- **Stage Pipeline (inside Worker):**
  1. `core`: Load profile + top 200 best scores (2 pages) + filter/deduplicate `WRAPPED_YEAR` scores.
  2. `enrich`:
     - Batch-fetch missing beatmap owners (`ids[]` up to 50/call).
     - Fetch missing beatmapsets (once per set → populates both `ranked_date` and `skillset/*` tags).
     - Fetch missing mod-adjusted attributes (skipped in `essential` mode).
     - Fetch personal mapping catalogue (`ranked/loved/pending/graveyard`) + Osekai rarity from cache.
     - Each fetched beatmapset/owner/attribute is persisted immediately to PG+Redis so any worker crash/retry resumes with near-zero wasted API calls.
  3. `compute`: Run `@osu-wrapped/domain` `summarize()` (stats, 27 playstyle clubs, 6 mapping clubs, beatmap averages, skillsets, favorite score maps).
  4. `persist`: Save completed review to `wrapped_reviews` + Redis, record idempotent event in `wrapped_generation_events`, upsert pseudonymous `club_assignments` & `mapping_club_assignments`, publish `complete` event to Redis Pub/Sub.
- **Live Queue Position & Progress (Zero Postgres Polling):**
  - `POST /api/v1/wrapped/jobs` (exposed via BFF as `POST /api/wrapped/jobs` or `GET /api/wrapped`):
    - Returns `200` immediately if fresh completed wrap exists in Redis/PG.
    - Checks site settings (`seasonClosed`, `maintenance`, `generationPaused`) and release gate before enqueueing new jobs.
    - Enqueues or attaches to existing BullMQ job and returns `202` with `{ jobId, status: 'queued' | 'active', position, totalQueued, estimatedWaitSec, progress }`.
  - `GET /api/v1/wrapped/jobs/:jobId/events`: **SSE endpoint** subscribed to Redis Pub/Sub `wrap:events:{jobId}` (15s keepalive heartbeat; streams stage progress, check counts, queue position updates, and final `complete` / `error` event).
  - `GET /api/v1/wrapped/jobs/:jobId`: Stateless fallback polling endpoint reading job status/position from BullMQ/Redis.
  - `POST /api/v1/wrapped/refresh`: Validates per-user refresh cooldown (`WRAP_REFRESH_COOLDOWN_MINUTES=15`), deletes cached review, and enqueues a fresh job.
  - **Tab close / reload / sign-out behavior (my call):** Unlike the legacy browser-driven Netlify queue, server-side BullMQ jobs do **not** cancel on tab close or reload (`depart` endpoint is dropped). Deduplication (`wrap:${year}:${userId}:${mode}`) already caps each authenticated player to one queued job per mode, so letting an active/queued job complete populates the 24-hour cache and avoids losing queue position on F5 or mobile backgrounding. On explicit **sign-out**, any *unstarted waiting* jobs for that user are removed from BullMQ; an already-active job is allowed to finish safely in the background.

#### Queue `wrapped-snapshots` (Repeatable Background Jobs)
Replaces the external GitHub Actions cron and per-instance warm caches:
- `refresh-global-top-plays`: Every 15 minutes (all 4 modes).
- `refresh-osekai-medals`: Every 12 hours.
- `refresh-ranked-mappers`: Daily at 08:23 UTC (uses `background` rate-limit lane; replaces `scripts/update-ranked-mappers.mjs` GH Action).
- `refresh-popular-beatmapsets`: Daily (uses `background` lane).
- `cleanup-expired`: Hourly cleanup of expired PG cache rows and stale `MEDIA_CACHE_DIR` files.

### 5.5 PostgreSQL Schema (`packages/db`, Drizzle ORM)

All tables live in standard PostgreSQL managed by Drizzle migrations (`drizzle-kit`):

1. `wrapped_reviews` — `(year, user_id, mode)` composite PK; `schema_version` text, `essentials_only` boolean, `payload` jsonb, `upgrade_scores` jsonb nullable, `generated_at`, `expires_at`, `updated_at`. Index on `expires_at`.
2. `wrapped_generation_events` — `(year, participant_hash, mode)` composite PK; `counted_at`. Provides exact, deduplicated public wrap count (`Refresh` never increments).
3. `club_assignments` — `(participant_hash, year, mode)` composite PK; `club_id`, `rules_version`, `updated_at`. Index on `(year, mode, rules_version)`.
4. `mapping_club_assignments` — `(participant_hash, year)` composite PK; `club_id`, `rules_version`, `updated_at`. Index on `(year, rules_version)`.
5. `osu_beatmapset_cache` — `beatmapset_id` bigint PK; `status` (`ok|not_found`), `ranked_date` timestamptz nullable, `tags_payload` jsonb, `fetched_at`, `expires_at`. Index on `expires_at`.
6. `osu_beatmap_owners_cache` — `beatmap_id` bigint PK; `owners` jsonb, `fetched_at`, `expires_at`. Index on `expires_at`.
7. `osu_beatmap_attributes_cache` — `(beatmap_id, mode, mods_key, cache_version)` composite PK; `unsupported` boolean, `attributes` jsonb nullable, `fetched_at`, `expires_at`. Index on `expires_at`.
8. `global_snapshots` — `(kind, year, mode)` composite PK (`top_plays|popular_mapsets|ranked_mappers|osekai_medals`); `payload` jsonb, `updated_at`.
9. `site_settings` — `id` smallint PK (`CHECK (id = 1)`); `generation_paused`, `maintenance`, `season_closed`, `notice_enabled`, `message`, `public_access_override`, `updated_at`. Seeded with default row on migration/startup.
10. `release_admins` — `user_id` bigint PK; `username` text, `added_by` bigint, `added_at` timestamptz.

### 5.6 API & BFF Security Boundary (modeled on `vrcatalogue`)

- `apps/web` exposes port `3000` (behind Nginx / Cloudflare Tunnel in prod).
- `apps/api` listens internally on `4000` (not published to the host in prod). Every request from Next.js BFF to NestJS carries `X-Internal-Secret: INTERNAL_API_SECRET` verified by `InternalApiGuard` (skipped only for `/api/v1/health`).
- Next.js BFF route handler (`apps/web/src/app/api/[...path]/route.ts`) proxies `/api/*` to `apps/api/api/v1/*`, forwarding cookies (`Cookie` / `Set-Cookie`), `Origin`, and streaming SSE responses (`text/event-stream`) without buffering.
- Origin validation (`Origin === new URL(SITE_URL).origin`) enforced on all mutating `POST` routes (`auth/logout`, `wrapped/refresh`, `wrapped/jobs`, `admin/*`).
- Per-IP `RateLimitGuard` (Redis-backed sliding window) protects public proxy and job-creation routes from abuse.

### 5.7 Frontend Architecture (`apps/web`, Next.js App Router + FSD)

- Preserves the complete visual identity, dark theme, typography (`Aller`), animations, 29-slide story, quizzes, sound effects, canvas PNG generators (portrait + landscape), and bundled demo experience from `osu-wrapped` v1.2.25.
- Structured with Feature-Sliced Design (`app/`, `widgets/`, `features/`, `entities/`, `shared/`), using typed Zod contracts from `@osu-wrapped/contracts` and domain helpers from `@osu-wrapped/domain`.
- **Queue Waiting Room UX upgrade:** Uses SSE from `/api/wrapped/jobs/:jobId/events` to show live queue position (`#X of Y`), estimated wait time, and real-time enrichment stage checklist (Core profile → Mapper credits → Ranked dates & Skillsets → Mod-adjusted attributes → Mapping & Medals), seamlessly transitioning into the slideshow/dashboard on completion (with automatic fallback to polling if SSE disconnects).
- **Demo Mode:** Runs completely client-side using `@osu-wrapped/domain` and bundled static JSON/images/audio in `apps/web/public`, requiring zero backend/API calls.

### 5.8 Deployment & Verification

- **Redis Split for Safety (my call):** BullMQ and the osu! API rate limiter require `maxmemory-policy noeviction` (LRU eviction can drop BullMQ locks, repeatable schedules, or `osu:cooldown_until` and trigger `429` storms). Therefore production uses **two Redis roles**:
  - `redis-queue`: `redis:7-alpine` with `--appendonly yes --maxmemory-policy noeviction` — stores **only** BullMQ queues/repeatable jobs, `OsuRateLimiterService` state, `osu:cooldown_until`, `osu:app_token`, single-flight locks, and Pub/Sub progress events.
  - `redis-cache`: `redis:7-alpine` with `--maxmemory 256mb --maxmemory-policy allkeys-lru` — stores hot caches (`osu:bms:*`, `osu:bm_owners:*`, `osu:bm_attr:*`, `osu:core:*`, `wrap:result:*`, `wrap:global:*`, community counts, media metadata). Evictions simply fall through to PostgreSQL or upstream.
  - In local dev (`docker-compose.yml`), `REDIS_CACHE_HOST` defaults to `REDIS_HOST` so one local `noeviction` Redis container suffices.
- **Docker Compose (Local Dev):** `docker-compose.yml` starts `postgres:17-alpine` (`127.0.0.1:5432`) and `redis:7-alpine` (`127.0.0.1:6379`, `noeviction`). Developers run `pnpm dev` (Turborepo runs `api`, `worker`, `web` concurrently).
- **Docker Compose (Production):** `docker-compose.prod.yml` builds and runs `postgres`, `redis-queue` (`noeviction` + AOF), `redis-cache` (`allkeys-lru`), `api` (`RUN_MIGRATIONS_ON_STARTUP=true`), `worker` (`node apps/api/dist/worker.js`), and `web` (`127.0.0.1:3000:3000`) with healthchecks and named volumes (`postgres_data`, `redis_queue_data`, `media_cache`).
- **Verification Pipeline (`pnpm verify`):**
  1. `pnpm run prettier:ci`
  2. `pnpm run lint` (ESLint 9 flat config)
  3. `pnpm run build` (Turbo build across `contracts`, `db`, `domain`, `api`, `web`)
  4. `pnpm run typecheck`
  5. `pnpm run test` (Vitest suites across `packages/domain`, `packages/contracts`, `packages/db`, `apps/api`, `apps/web` — covering all ported v1.2.25 domain/club/security tests plus new rate-limiter, BullMQ queue deduplication, cache tier, and SSE tests).

---

## 6. Decisions Made vs. Left to the Builder

### Decided by the User
- Rewrite on **TypeScript + NestJS + Next.js** (Approach 1).
- **Drizzle ORM** on **pure PostgreSQL** (no Netlify, no Neon).
- Reference structure: `vrcatalogue` for monorepo / NestJS API + Worker / BullMQ + Redis / Drizzle / Docker Compose; `playosu-pro` for Next.js FSD frontend conventions.
- Production hosting at root subdomain (`https://wrapped.kotworks.cyou`, no subpath/basePath).
- Primary objective: avoid hitting osu! API rate limits via player queuing and multi-tier caching while preserving the `osu-wrapped` product.

### Proposed Defaults (My Calls — User May Override)
- Keep original `osu-wrapped` visual design & CSS tokens (migrated cleanly into Next.js + Tailwind v4) rather than introducing HeroUI.
- Keep English UI parity initially (no `react-intl` extraction pipeline in v1).
- Use app `client_credentials` token in the worker for public osu! API calls and keep user OAuth tokens strictly in `apps/api` for login + replay downloads (with encrypted ephemeral Redis fallback only if live API testing shows any profile field requires user context).
- Default operational parameters (all env-configurable): conservative osu! API limits (`OSU_API_MAX_RPM=60`, `OSU_API_BURST=30`, `OSU_API_MIN_RPM=30`, separate `OSU_REPLAY_MAX_RPM=10`) with AIMD backoff on `429`, `WRAP_WORKER_CONCURRENCY=2`, `WRAP_CACHE_TTL_HOURS=24`, `WRAP_REFRESH_COOLDOWN_MINUTES=15`, `WRAPPED_YEAR=2026`.
- Local player lookup (`WRAPPED_LOCAL_PLAYER_LOOKUP=1`) preserved as a dev-only admin/local flag, disabled in production.
- Split Redis in production into `redis-queue` (`noeviction` + AOF for BullMQ/rate-limiter/cooldown) and `redis-cache` (`allkeys-lru` for hot caches) to prevent LRU eviction from corrupting BullMQ or dropping `429` cooldowns.
- Drop the legacy `/api/wrapped/depart` endpoint: BullMQ jobs stay deduplicated per `year:userId:mode` and finish in the background on reload/tab-close to warm the 24h cache; explicit sign-out removes only unstarted waiting jobs.

### Left to the Builder
- Exact internal NestJS service/file splits inside each module and Drizzle column naming conventions.
- Exact Redis Lua script implementation details for token-bucket + priority-lane fairness.
- Exact CSS-to-Tailwind-v4 modularization inside `apps/web/src/widgets/*` (preserving existing animations and responsive layout).
- Exact SSE retry backoff parameters and Vitest fixture organization.
- Cleanup/removal of legacy `src/`, `netlify/`, `index.html`, `netlify.toml`, and `scripts/sql/` files after parity is verified.
