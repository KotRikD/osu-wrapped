# osu! Wrapped 2026

**Version 2.0.0** | [Changelog](CHANGELOG.md) | [Detailed guide](docs/FEATURE-GUIDE.md)

An independent fan app that turns your osu! profile into a 2026 review, an interactive slideshow, and shareable recap cards. Supports osu!, osu!taiko, osu!catch, and osu!mania.

## Architecture

This repository is a Node.js >= 22 `pnpm` + Turborepo TypeScript ESM monorepo:

- `packages/contracts` (`@osu-wrapped/contracts`) — Zod schemas and shared API/worker contracts.
- `packages/domain` (`@osu-wrapped/domain`) — Pure domain logic for score aggregation, beatmap averages, playstyle/mapping clubs, skillsets, demo hydration, and global rankings.
- `packages/db` (`@osu-wrapped/db`) — Drizzle ORM schema, advisory-locked PostgreSQL 17 migrations (`packages/db/drizzle`), and database helpers.
- `apps/api` (`@osu-wrapped/api`) — Private NestJS 11 HTTP API (`src/main.ts` on `:4000`, global prefix `/api/v1`) and BullMQ background worker (`src/worker.ts`) for Wrapped generation, SSE progress streaming, scheduled global snapshots, and cache cleanup.
- `apps/web` (`@osu-wrapped/web`) — Next.js 16 App Router frontend (`output: 'standalone'` on `:3000`) with a server-side BFF proxy (`/api/*` -> `API_INTERNAL_URL` with `X-Internal-Secret`).
- **PostgreSQL 17** (`postgres:17-alpine`) — Persistent storage for cached reviews, osu! metadata caches, global snapshots, site settings, and anonymized community counts.
- **Dual Redis 7** (`redis:7-alpine`):
  - `redis-queue` (`--appendonly yes --maxmemory-policy noeviction`) — BullMQ job queues, SSE Pub/Sub events, distributed locks, and osu! API rate limiter state.
  - `redis-cache` (`--maxmemory 256mb --maxmemory-policy allkeys-lru`) — Bounded LRU cache for ephemeral API/media lookups.

## Run Locally

Requires **Node.js >= 22**, **pnpm 12** (`corepack enable`), and **Docker** (for local PostgreSQL 17 and Redis).

1. Install workspace dependencies:

   ```sh
   pnpm install
   ```

2. Start PostgreSQL 17 and Redis from the root dev Compose file (`127.0.0.1:5432` and `127.0.0.1:6379`):

   ```sh
   docker compose up -d
   ```

3. Copy [.env.example](.env.example) to `.env` and configure your local environment:

   - Register an osu! OAuth application in [osu! account settings](https://osu.ppy.sh/home/account/edit) with callback `http://127.0.0.1:3000/api/auth/callback`.
   - Set `OSU_CLIENT_ID`, `OSU_CLIENT_SECRET`, `OSU_REDIRECT_URI=http://127.0.0.1:3000/api/auth/callback`, and `SITE_URL=http://127.0.0.1:3000` (local `POST` requests fail `OriginGuard` with `403 Invalid origin` if `SITE_URL` points to production).
   - Generate 32-byte hex secrets for `SESSION_SECRET`, `CLUB_TRACKING_SECRET`, and `INTERNAL_API_SECRET`:

     ```sh
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```

   - For local single-Redis development, `REDIS_HOST` and `REDIS_CACHE_HOST` both default to `127.0.0.1:6379`.

4. Start the API + Next.js web dev servers and the BullMQ worker:

   ```sh
   pnpm run dev
   ```

   In a second terminal, start the BullMQ background worker:

   ```sh
   pnpm --filter @osu-wrapped/api dev:worker
   ```

   Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Database migrations run automatically on API startup when `RUN_MIGRATIONS_ON_STARTUP=true` (or run `pnpm run db:migrate` manually).

## Environment Variables

See [.env.example](.env.example) for all supported settings. Key production variables:

| Variable | Purpose | Production Default / Example |
| --- | --- | --- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | PostgreSQL 17 container credentials | `osu_wrapped` / required secret / `osu_wrapped` |
| `DATABASE_URL` | PostgreSQL connection string | Constructed by Compose from `POSTGRES_*` |
| `REDIS_HOST`, `REDIS_PORT` | Queue/lock/rate-limiter Redis (`noeviction`) | `redis-queue` / `6379` |
| `REDIS_CACHE_HOST`, `REDIS_CACHE_PORT` | Ephemeral LRU cache Redis (`allkeys-lru`) | `redis-cache` / `6379` |
| `OSU_CLIENT_ID`, `OSU_CLIENT_SECRET` | osu! OAuth v2 credentials | Required for live login & refreshes |
| `OSU_REDIRECT_URI` | Exact OAuth callback URL | `https://wrapped.kotworks.cyou/api/auth/callback` |
| `SITE_URL` | Canonical public URL | `https://wrapped.kotworks.cyou` |
| `SESSION_SECRET` | Cookie & ephemeral OAuth token encryption key | Required 32+ byte hex secret |
| `CLUB_TRACKING_SECRET` | HMAC key for anonymized community counts | Required 32+ byte hex secret |
| `INTERNAL_API_SECRET` | Shared secret between Next.js BFF and private API | Required 32+ byte hex secret |
| `OSU_API_MAX_RPM`, `OSU_API_BURST`, `OSU_API_MIN_RPM`, `OSU_REPLAY_MAX_RPM` | Adaptive osu! API v2 rate-limit budgets | `60` / `30` / `30` / `10` |
| `WRAP_WORKER_CONCURRENCY`, `WRAP_CACHE_TTL_HOURS`, `WRAP_REFRESH_COOLDOWN_MINUTES` | Worker concurrency, cache TTL, and refresh cooldown | `2` / `24` / `15` |

## Production Deployment (Docker Compose)

Production uses multi-stage Node 22 + pnpm Dockerfiles ([docker/api.Dockerfile](docker/api.Dockerfile) and [docker/web.Dockerfile](docker/web.Dockerfile)) orchestrated by [docker-compose.prod.yml](docker-compose.prod.yml) (all-in-one standalone) or [docker-compose.dokploy.yml](docker-compose.dokploy.yml) (Dokploy with managed PostgreSQL 17 and Redis services over `dokploy-network`) for `https://wrapped.kotworks.cyou`:

1. Register `https://wrapped.kotworks.cyou/api/auth/callback` in your osu! OAuth application settings.
2. Copy [.env.example](.env.example) to `.env` on the server and set:
   - `POSTGRES_PASSWORD`, `INTERNAL_API_SECRET`, `SESSION_SECRET`, `CLUB_TRACKING_SECRET`
   - `OSU_CLIENT_ID`, `OSU_CLIENT_SECRET`
   - `OSU_REDIRECT_URI=https://wrapped.kotworks.cyou/api/auth/callback`
   - `SITE_URL=https://wrapped.kotworks.cyou`
3. Build and start the stack:

   ```sh
   docker compose -f docker-compose.prod.yml up -d --build
   ```

4. Route HTTPS traffic to the internal `web` service on port `3000` (e.g., via Dokploy Domains / Traefik, Caddy, or Nginx on the Docker network). `apps/api` (`:4000`, `REQUIRE_INTERNAL_SECRET="true"`), PostgreSQL 17, and both Redis instances stay completely private on the internal Docker network with no host ports exposed.

The release gate opens November 29, 2026 at 00:00 UTC (`RELEASE_AT`). Before release, the owner (`OWNER_OSU_USER_ID`) and approved admins can sign in early.

## Checks & Verification

```sh
pnpm run verify
```

`pnpm run verify` runs Prettier formatting checks (`prettier:ci`), ESLint (`lint`), Turborepo builds (`build`), TypeScript checks (`typecheck`), and Vitest suites (`test`) across all workspace packages and apps. Use `pnpm run format` to auto-format workspace files.

## Data Scope & Privacy

Score-based statistics use deduplicated 2026 scores found in the selected mode's **current top 200 best plays**, not a complete annual score archive. Monthly activity and medal history are profile-wide. Personal uploads use hosted mapsets first submitted in 2026; ranked status and playcounts are current. Skillset tags describe map patterns, not measured proficiency.

OAuth credentials remain on the backend; sessions use AES-256-GCM encrypted `HttpOnly` cookies. Pseudonymous club assignments and temporary review/beatmap caches are stored in PostgreSQL 17 and Redis; OAuth tokens are never stored permanently in PostgreSQL, and replay files are streamed directly without disk persistence. See [docs/SECURITY-REVIEW.md](docs/SECURITY-REVIEW.md) and [docs/FEATURE-GUIDE.md](docs/FEATURE-GUIDE.md).

## Credits

Data and assets come from osu! / ppy, beatmap creators, Osekai, and TheAudioDB. Music and sound credits include cYsmix, nekodex, pola[r]is, and Aireu. ReplayViewer and JoSu provide embedded viewers. An independent fan project, not affiliated with ppy or osu!. All assets remain the property of their respective owners.
