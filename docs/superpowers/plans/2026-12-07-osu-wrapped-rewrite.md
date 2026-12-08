# osu! Wrapped 2026 Rewrite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite `osu-wrapped` (v1.2.25) into a self-hosted TypeScript monorepo (`NestJS + BullMQ Worker + Next.js + Drizzle/PostgreSQL + Redis`) with full feature parity and strict osu! API v2 rate-limit and caching protection.

**Architecture:** `pnpm + Turborepo` monorepo modeled on `vrcatalogue` (`apps/api` NestJS 11 HTTP/SSE + separate `worker.ts` BullMQ process, `packages/db` Drizzle ORM + `pg.Pool`, `packages/contracts` Zod schemas, `packages/domain` pure TypeScript calculations) and `playosu-pro` (`apps/web` Next.js App Router + React 19 + Tailwind v4 organized in FSD layers). Public osu! metadata is shared across all users via a two-tier cache (Redis LRU + PostgreSQL durable tables), while all upstream osu! API calls pass through a centralized atomic Redis Lua rate limiter with priority lanes and AIMD `429` backoff.

**Tech Stack:** Node.js >= 22, pnpm, Turborepo, TypeScript 5.8 (ESM, `NodeNext`), NestJS 11, Express 5, BullMQ 5, ioredis 5, Drizzle ORM 0.41, `pg`, Zod 4, Next.js 15/16 App Router, React 19, Tailwind CSS v4, Vitest 3, ESLint 9, Prettier 3, Docker Compose.

**Spec:** [docs/superpowers/specs/2026-12-07-osu-wrapped-rewrite-design.md](../specs/2026-12-07-osu-wrapped-rewrite-design.md)

## Global Constraints

- Node.js >= 22, `pnpm` workspaces + `Turborepo`, strict TypeScript ESM (`"type": "module"`, `NodeNext`).
- Zero Netlify or Neon dependencies (remove `netlify/`, `netlify.toml`, `@neondatabase/serverless`).
- Pure PostgreSQL 16/17 via `pg.Pool` + Drizzle ORM (`drizzle-orm/node-postgres`).
- Root-domain production hosting at `https://wrapped.kotworks.cyou` (default `SITE_URL`; no Next.js `basePath`).
- All deployment constants env-configurable: `OWNER_OSU_USER_ID`, `RELEASE_AT`, `WRAPPED_YEAR=2026`, `SITE_URL`.
- Conservative osu! API rate limits via env: `OSU_API_MAX_RPM=60`, `OSU_API_BURST=30`, `OSU_API_MIN_RPM=30`, separate `OSU_REPLAY_MAX_RPM=10`, plus global `429 Retry-After` cooldown `[15s, 300s]` (default `60s`) and AIMD backoff.
- Production Redis split: `redis-queue` (`--appendonly yes --maxmemory-policy noeviction`) for BullMQ, rate limiter, locks, `osu:app_token`, Pub/Sub; `redis-cache` (`--maxmemory 256mb --maxmemory-policy allkeys-lru`) for hot caches. Dev defaults `REDIS_CACHE_HOST` to `REDIS_HOST`.
- Zero raw user OAuth tokens stored in PostgreSQL or BullMQ job payloads; sessions use AES-256-GCM encrypted `HttpOnly`, `SameSite=Lax` cookies (`Secure` in prod).
- Community club assignments stored only under HMAC-SHA256 pseudonymous keys (`CLUB_TRACKING_SECRET`); playstyle rules `2026-v29` (27 clubs), mapping rules `mapping-2026-v1` (6 clubs).
- `apps/api` is private (`InternalApiGuard` checks `X-Internal-Secret`); only `apps/web` is exposed publicly.
- Origin check compares `Origin === new URL(SITE_URL).origin` on all mutating `POST` routes.
- Preserve existing visual aesthetic, 29-slide audio experience, canvas PNG exporters, and offline bundled demo (English UI parity; no HeroUI or `react-intl`).

## Review Focus

1. **Concurrent `429 Retry-After` stampede across workers:** Multiple workers hitting `429` simultaneously (numeric seconds, HTTP-date, or missing header) must clamp cooldown to `[15s, 300s]` (default `60s`), halve effective RPM only once per cooldown epoch down to `OSU_API_MIN_RPM=30`, and immediately block all lanes. *(Pinned in Task 4)*
2. **Stale `schema_version` / `essential` → `full` upgrade without double-counting:** Requesting `full` when an `essentials_only` or obsolete-schema row exists in `wrapped_reviews` must reuse `upgrade_scores` (skipping `/scores/best` when upgrading), regenerate obsolete schemas, and never increment `wrapped_generation_events` twice. *(Pinned in Task 6 & Task 7)*
3. **SSRF, redirect, MIME, and oversize stream bypass on media/replay proxies:** Crafted URLs (`https://assets.ppy.sh@evil.com/...`), `302` redirects, non-image/non-replay MIME types, or >4 MiB replay / >2 MiB cover/avatar streams must fail closed (`400`/`502`) with `redirect: 'error'` and bounded stream reads. *(Pinned in Task 8)*
4. **Replay authorization bypass before rate-limit spend:** Requesting `/api/replay?id=<other-user>` or `/api/global-replay?id=<non-top-25>` must return `403` before touching the `10 RPM` replay-download bucket. *(Pinned in Task 8)*
5. **`redis-cache` outage & SSE disconnect degradation:** If `redis-cache` is unreachable, enrichment and wrap reads must transparently fall through to PostgreSQL without failing the job; SSE streams must emit `X-Accel-Buffering: no` + 15s heartbeats, and the web loader must seamlessly fall back to polling `GET /api/wrapped/jobs/:jobId`. *(Pinned in Task 6, Task 7 & Task 10)*

---

## File Structure Map

- **Root:** `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc`, `.env.example`, `docker-compose.yml`, `docker-compose.prod.yml`, `docker/api.Dockerfile`, `docker/web.Dockerfile`
- **`packages/contracts/src/`:** `modes.ts`, `osu.ts`, `review.ts`, `queue.ts`, `global.ts`, `admin.ts`, `index.ts`
- **`packages/domain/src/`:** `accuracy.ts`, `mods.ts`, `score-combo.ts`, `eligibility.ts`, `unique-counts.ts`, `beatmap-averages.ts`, `skillsets.ts`, `favorite-score-maps.ts`, `mapper-credits.ts`, `clubs.ts`, `mapping-clubs.ts`, `medals.ts`, `mapping.ts`, `summary.ts`, `global-normalize.ts`, `demo.ts`, `index.ts`
- **`packages/db/src/`:** `schema/wrapped.ts`, `schema/osu-cache.ts`, `schema/community.ts`, `schema/admin.ts`, `schema/index.ts`, `client.ts`, `migrate.ts`, `index.ts`, `drizzle/`
- **`apps/api/src/`:** `main.ts`, `worker.ts`, `app.module.ts`, `worker.module.ts`, `common/{env,drizzle,redis,security,pipes}/*`, `modules/{health,osu-api,auth,admin,community,wrapped,global,media,snapshots}/*`
- **`apps/web/src/`:** `app/{layout.tsx,globals.css,page.tsx,api/[...path]/route.ts}`, `widgets/{Dashboard,QueueWaitingRoom,WrappedSlideshow,RecapModal,GlobalStatsPanel,MappingPanel,AdminPanel,ReleaseCountdown}/*`, `features/{auth,mode-switcher,wrap-loader,replay-viewer,beatmap-viewer,club-legend,mod-breakdown,favorite-score-maps,recap-share}/*`, `entities/{wrapped-review,club,global-stats,site-settings}/*`, `shared/{api,audio,canvas,ui,lib}/*`

---

### Task 1: Monorepo Foundation, Tooling & Shared Contracts (`packages/contracts`)

**Files:**
- Create: `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc`, `.prettierignore`, `docker-compose.yml`
- Modify: `package.json`, `.env.example`, `.gitignore`
- Create: `packages/contracts/package.json`, `packages/contracts/tsconfig.json`, `packages/contracts/src/{modes,osu,review,queue,global,admin,index}.ts`
- Test: `packages/contracts/src/test/contracts.test.ts`

**Interfaces:**
- Consumes: None
- Produces: `@osu-wrapped/contracts` exporting Zod schemas + TS types: `GameModeSchema`, `GameMode`, `DetailLevelSchema`, `WrappedReviewSchema`, `WrappedReview`, `WrappedJobRequestSchema`, `WrappedJobStatusSchema`, `WrappedJobSseEventSchema`, `GlobalStatsResponseSchema`, `SiteSettingsSchema`, `ReleaseStatusSchema`, `AdminUserSchema`, `PublicCountResponseSchema`.

- [ ] **Step 1: Scaffold root workspace config & local Docker Compose**
  Create `pnpm-workspace.yaml` (`apps/*`, `packages/*`), `turbo.json` (`build`, `typecheck`, `test`, `dev` matching `vrcatalogue`), `tsconfig.base.json` (`ES2022`, `NodeNext`, `strict: true`), `eslint.config.mjs`, `.prettierrc`, `docker-compose.yml` (`postgres:17-alpine` on `127.0.0.1:5432` and `redis:7-alpine` with `--maxmemory-policy noeviction` on `127.0.0.1:6379`). Update root `package.json` with `pnpm` scripts (`build`, `typecheck`, `test`, `lint`, `prettier:ci`, `verify`, `dev`, `db:generate`, `db:migrate`) and update `.env.example` with all spec env vars (`DATABASE_URL`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_CACHE_HOST`, `OSU_CLIENT_ID`, `OSU_CLIENT_SECRET`, `OSU_REDIRECT_URI`, `SESSION_SECRET`, `CLUB_TRACKING_SECRET`, `INTERNAL_API_SECRET`, `SITE_URL=https://wrapped.kotworks.cyou`, `OWNER_OSU_USER_ID`, `RELEASE_AT=2026-11-29T00:00:00.000Z`, `WRAPPED_YEAR=2026`, `OSU_API_MAX_RPM=60`, `OSU_API_BURST=30`, `OSU_API_MIN_RPM=30`, `OSU_REPLAY_MAX_RPM=10`, `WRAP_WORKER_CONCURRENCY=2`, `WRAP_CACHE_TTL_HOURS=24`, `WRAP_REFRESH_COOLDOWN_MINUTES=15`, `MEDIA_CACHE_DIR`).

- [ ] **Step 2: Write failing contract validation tests in `packages/contracts/src/test/contracts.test.ts`**
```ts
import { describe, expect, it } from 'vitest';
import {
  GameModeSchema,
  SiteSettingsUpdateSchema,
  WrappedJobRequestSchema,
  WrappedJobSseEventSchema,
} from '../index.js';

describe('@osu-wrapped/contracts', () => {
  it('accepts only the 4 osu! game modes', () => {
    expect(GameModeSchema.parse('osu')).toBe('osu');
    expect(() => GameModeSchema.parse('catch')).toThrow();
  });

  it('validates site settings notice length 1..500', () => {
    expect(
      SiteSettingsUpdateSchema.safeParse({
        generationPaused: false,
        maintenance: false,
        noticeEnabled: true,
        message: 'Short notice',
      }).success,
    ).toBe(true);
    expect(
      SiteSettingsUpdateSchema.safeParse({
        generationPaused: false,
        maintenance: false,
        noticeEnabled: true,
        message: 'x'.repeat(501),
      }).success,
    ).toBe(false);
  });

  it('discriminates SSE queue events (queued, progress, complete, error)', () => {
    expect(
      WrappedJobSseEventSchema.parse({
        type: 'queued',
        jobId: 'wrap:2026:123:osu',
        position: 3,
        totalQueued: 10,
        estimatedWaitSec: 18,
      }).type,
    ).toBe('queued');
    expect(
      WrappedJobRequestSchema.parse({ mode: 'mania', detail: 'essential' }),
    ).toEqual({ mode: 'mania', detail: 'essential' });
  });
});
```

- [ ] **Step 3: Install workspace dependencies and run failing test**
  Run: `pnpm install` (outside sandbox on Windows per tooling rule) then `pnpm --filter @osu-wrapped/contracts test`
  Expected: FAIL (`Cannot find module '../index.js'`).

- [ ] **Step 4: Implement `packages/contracts/src/*.ts`**
  Define Zod v4 schemas mirroring v1.2.25 API payloads (`WrappedReview`, `ClubAssignment`, `MappingStats`, `GlobalStatsResponse`, `SiteSettings`, `ReleaseStatus`, `AdminUsersResponse`, `WrappedJobRequest`, `WrappedJobStatus`, `WrappedJobSseEvent`) and re-export from `packages/contracts/src/index.ts`.

- [ ] **Step 5: Verify build, typecheck, and tests pass**
  Run: `pnpm --filter @osu-wrapped/contracts build; pnpm --filter @osu-wrapped/contracts typecheck; pnpm --filter @osu-wrapped/contracts test`
  Expected: PASS.

- [ ] **Step 6: Commit**
  `git add pnpm-workspace.yaml turbo.json tsconfig.base.json eslint.config.mjs .prettierrc .prettierignore docker-compose.yml package.json pnpm-lock.yaml .env.example .gitignore packages/contracts`
  `git commit -m "chore: scaffold pnpm/turbo monorepo and @osu-wrapped/contracts"`

---

### Task 2: Pure TypeScript Domain Engine (`packages/domain`)

**Files:**
- Create: `packages/domain/package.json`, `packages/domain/tsconfig.json`, `packages/domain/src/{accuracy,mods,score-combo,eligibility,unique-counts,beatmap-averages,skillsets,favorite-score-maps,mapper-credits,clubs,mapping-clubs,medals,mapping,summary,global-normalize,demo,index}.ts`
- Test: `packages/domain/src/test/{accuracy,mods,clubs,mapping-clubs,summary,beatmap-averages,skillsets,medals,mapping,global-normalize,eligibility,score-combo,favorite-score-maps,unique-counts}.test.ts`

**Interfaces:**
- Consumes: `@osu-wrapped/contracts` types (`GameMode`, `WrappedReview`, `GlobalStatsResponse`).
- Produces: `@osu-wrapped/domain` exporting `CLUB_RULES_VERSION = '2026-v29'`, `MAPPING_CLUB_RULES_VERSION = 'mapping-2026-v1'`, `CLUBS`, `MAPPING_CLUBS`, `summarize(user, scores, mode, options?)`, `assignClubs(metrics, mode)`, `assignMappingClub(mapping)`, `beatmapAverages(scores, mode)`, `skillsetSummary(scores, mode)`, `selectRarestMedal(achievements, osekaiRows, year)`, `mappingCounts(rows, userId, year)`, `normalizeGlobalScores(rows, mode, year)`, `normalizePopularBeatmapsets(rows, mode)`, `parseOfficialScores(html)`, `isEligibleReview(summary, mapping)`, `accuracyGrade(avg)`, `scoreMods(score)`, `comboInfo(score)`.

- [ ] **Step 1: Port legacy unit tests from `tests/*.test.mjs` into `packages/domain/src/test/*.test.ts`**
  Port all pure-logic assertions from existing `tests/summary.test.mjs`, `tests/clubs.test.mjs`, `tests/mapping-clubs.test.mjs`, `tests/mods.test.mjs`, `tests/beatmap-averages.test.mjs`, `tests/skillsets.test.mjs`, `tests/medals.test.mjs`, `tests/mapping-stats.test.mjs`, `tests/global-stats.test.mjs`, `tests/score-combo.test.mjs`, `tests/favorite-score-maps.test.mjs`, `tests/unique-counts.test.mjs`, and `tests/replay-club-summary.test.mjs` to Vitest importing from `../index.js`. Verify deterministic club ranking, evidence weights (`0.5 + 0.5 * min(evidenceScores / 20, 1)`), CL exclusion, tie-breaking by highest PP, and UTC year filtering (`year` param defaulting to `2026`).

- [ ] **Step 2: Run tests to verify they fail**
  Run: `pnpm --filter @osu-wrapped/domain test`
  Expected: FAIL (missing source modules).

- [ ] **Step 3: Port pure calculation modules from `src/*.js` and `netlify/functions/lib/{medals,mapping-stats,global-stats,popular-beatmapsets}.mjs` into `packages/domain/src/*.ts`**
  Keep every threshold, weight, tie-breaker, and formula bit-for-bit identical to v1.2.25, adding strict TypeScript types and parameterizing `year` (default `2026`) instead of hardcoding `2026`.

- [ ] **Step 4: Run build, typecheck, and full domain test suite**
  Run: `pnpm --filter @osu-wrapped/domain build; pnpm --filter @osu-wrapped/domain typecheck; pnpm --filter @osu-wrapped/domain test`
  Expected: All ported domain tests PASS with zero type errors.

- [ ] **Step 5: Commit**
  `git add packages/domain`
  `git commit -m "feat(domain): port osu-wrapped 2026 scoring, clubs, and aggregation logic to TypeScript"`

---

### Task 3: Pure PostgreSQL Schema & Drizzle Client (`packages/db`)

**Files:**
- Create: `packages/db/package.json`, `packages/db/tsconfig.json`, `packages/db/drizzle.config.ts`
- Create: `packages/db/src/schema/{wrapped,osu-cache,community,admin,index}.ts`, `packages/db/src/{client,migrate,seed-defaults,index}.ts`
- Create: `packages/db/drizzle/0000_initial.sql` (generated via `drizzle-kit generate`)
- Test: `packages/db/src/test/schema.test.ts`

**Interfaces:**
- Consumes: `@osu-wrapped/contracts`
- Produces: `@osu-wrapped/db` exporting `createDb(connectionString: string): { db: DrizzleDb; pool: Pool }`, `runMigrations(connectionString: string): Promise<void>`, `ensureDefaultSiteSettings(db: DrizzleDb): Promise<void>`, `DrizzleDb`, and all 10 Drizzle tables (`wrappedReviews`, `wrappedGenerationEvents`, `clubAssignments`, `mappingClubAssignments`, `osuBeatmapsetCache`, `osuBeatmapOwnersCache`, `osuBeatmapAttributesCache`, `globalSnapshots`, `siteSettings`, `releaseAdmins`).

- [ ] **Step 1: Write failing schema & client contract test in `packages/db/src/test/schema.test.ts`**
```ts
import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import * as schema from '../schema/index.js';

describe('@osu-wrapped/db schema', () => {
  it('defines all 10 required PostgreSQL tables with expected primary keys', () => {
    const names = [
      schema.wrappedReviews,
      schema.wrappedGenerationEvents,
      schema.clubAssignments,
      schema.mappingClubAssignments,
      schema.osuBeatmapsetCache,
      schema.osuBeatmapOwnersCache,
      schema.osuBeatmapAttributesCache,
      schema.globalSnapshots,
      schema.siteSettings,
      schema.releaseAdmins,
    ].map((t) => getTableConfig(t).name);
    expect(names).toEqual([
      'wrapped_reviews',
      'wrapped_generation_events',
      'club_assignments',
      'mapping_club_assignments',
      'osu_beatmapset_cache',
      'osu_beatmap_owners_cache',
      'osu_beatmap_attributes_cache',
      'global_snapshots',
      'site_settings',
      'release_admins',
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  Run: `pnpm --filter @osu-wrapped/db test`
  Expected: FAIL.

- [ ] **Step 3: Implement Drizzle schema, `pg.Pool` client, migration runner, and default `site_settings` seeder**
  Match Section 5.5 of the spec exactly (composite PKs, `expires_at` indexes, `site_settings` singleton `id = 1` check constraint, `bigint({ mode: 'number' })` for osu! IDs). Generate initial SQL migration with `pnpm --filter @osu-wrapped/db db:generate`.

- [ ] **Step 4: Run build, typecheck, and tests**
  Run: `pnpm --filter @osu-wrapped/db build; pnpm --filter @osu-wrapped/db typecheck; pnpm --filter @osu-wrapped/db test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add packages/db`
  `git commit -m "feat(db): add pure PostgreSQL Drizzle schema and migrations"`

---

### Task 4: NestJS Core Infrastructure & Centralized osu! API Rate Limiter (`apps/api`)

**Files:**
- Create: `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/nest-cli.json`
- Create: `apps/api/src/{main,worker,app.module,worker.module}.ts`
- Create: `apps/api/src/common/env/config.ts`
- Create: `apps/api/src/common/drizzle/drizzle.module.ts`
- Create: `apps/api/src/common/redis/redis.module.ts`
- Create: `apps/api/src/common/security/{internal-api.guard,origin.guard,rate-limit.guard,security.module}.ts`
- Create: `apps/api/src/common/pipes/zod-validation.pipe.ts`
- Create: `apps/api/src/modules/health/health.controller.ts`
- Create: `apps/api/src/modules/osu-api/{osu-api.module,osu-app-token.service,osu-rate-limiter.service,osu-rate-limiter.lua,osu-client.service}.ts`
- Test: `apps/api/src/modules/osu-api/test/{osu-rate-limiter.service,osu-client.service}.test.ts`
- Test: `apps/api/src/common/security/test/security.test.ts`

**Interfaces:**
- Consumes: `@osu-wrapped/db`, `@osu-wrapped/contracts`
- Produces:
  - DI tokens: `DRIZZLE_DB`, `REDIS_QUEUE_CLIENT`, `REDIS_CACHE_CLIENT`, `APP_CONFIG`.
  - `OsuRateLimiterService`: `acquire(lane: 'signin' | 'player' | 'background' | 'replay', signal?: AbortSignal): Promise<void>`, `reportRateLimit(retryAfterHeader: string | null): Promise<number>`, `reportSuccess(): Promise<void>`.
  - `OsuAppTokenService`: `getAppToken(forceRefresh?: boolean): Promise<string>`.
  - `OsuClientService`: `fetchJson<T>(path: string, opts: { lane: 'signin' | 'player' | 'background'; token?: string; method?: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal; coalesceKey?: string }): Promise<{ status: number; data: T | null; headers: Headers }>`, `fetchReplayBytes(scoreId: number, userToken: string, signal?: AbortSignal): Promise<Buffer>`.
  - Guards: `InternalApiGuard`, `OriginGuard`, `RateLimitGuard`.

- [ ] **Step 1: Write failing tests for `OsuRateLimiterService`, `OsuClientService`, and `SecurityModule`**
  Cover:
  1. General bucket enforces `OSU_API_MAX_RPM=60` / `OSU_API_BURST=30` and `signin` preempts `player` & `background` (1-in-10 fairness for `background`).
  2. Separate replay bucket enforces `OSU_REPLAY_MAX_RPM=10` independently of general bucket.
  3. **Review Focus #1 (Concurrent `429` stampede):** Calling `reportRateLimit` concurrently from 5 workers with numeric (`"45"`), HTTP-date, `"2"` (clamped to `15s`), `"999"` (clamped to `300s`), or `null` (`60s`) sets shared Redis `osu:cooldown_until`, halves effective RPM **once per cooldown epoch** down to `OSU_API_MIN_RPM=30`, and immediately blocks subsequent `acquire()` calls until cooldown expires; sustained `reportSuccess()` windows recover effective RPM toward `60`.
  4. `OsuClientService` coalesces identical concurrent `coalesceKey` calls into one upstream fetch.
  5. `InternalApiGuard` rejects missing/wrong `X-Internal-Secret` (allowing `/api/v1/health`); `OriginGuard` validates `Origin === new URL(SITE_URL).origin`.

- [ ] **Step 2: Run tests to verify they fail**
  Run: `pnpm --filter @osu-wrapped/api test`
  Expected: FAIL.

- [ ] **Step 3: Implement NestJS core modules, dual Redis wiring, security guards, and `OsuApiModule`**
  - `RedisModule` provides both `REDIS_QUEUE_CLIENT` (`REDIS_HOST`/`REDIS_PORT`, `maxRetriesPerRequest: null`) and `REDIS_CACHE_CLIENT` (`REDIS_CACHE_HOST || REDIS_HOST`, `REDIS_CACHE_PORT || REDIS_PORT`, fast command timeout `1500ms` so cache outages never stall workers).
  - `osu-rate-limiter.lua`: atomic Redis Lua script storing token bucket state, lane wait leases, `osu:cooldown_until`, `osu:effective_rpm`, and `osu:cooldown_epoch` (preventing double-halving on simultaneous `429` responses).
  - `OsuAppTokenService`: caches `client_credentials` token in `REDIS_QUEUE_CLIENT` with `SET NX PX` refresh mutex, proactive 5-minute refresh.
  - `main.ts` optionally runs Drizzle migrations (`RUN_MIGRATIONS_ON_STARTUP=true`) + `ensureDefaultSiteSettings`.

- [ ] **Step 4: Run build, typecheck, and unit tests**
  Run: `pnpm --filter @osu-wrapped/api build; pnpm --filter @osu-wrapped/api typecheck; pnpm --filter @osu-wrapped/api test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add apps/api`
  `git commit -m "feat(api): add NestJS core, dual Redis wiring, and atomic osu! API rate limiter"`

---

### Task 5: Auth, Admin & Community Modules (`apps/api`)

**Files:**
- Create: `apps/api/src/modules/auth/{auth.module,auth.controller,auth.service,session-crypto,session.guard,owner.guard,current-session.decorator}.ts`
- Create: `apps/api/src/modules/admin/{admin.module,admin.controller,admin.service,site-settings.service,release-gate.service}.ts`
- Create: `apps/api/src/modules/community/{community.module,community.controller,community.service}.ts`
- Modify: `apps/api/src/app.module.ts`
- Test: `apps/api/src/modules/auth/test/auth.test.ts`
- Test: `apps/api/src/modules/admin/test/admin.test.ts`
- Test: `apps/api/src/modules/community/test/community.test.ts`

**Interfaces:**
- Consumes: `DRIZZLE_DB`, `REDIS_CACHE_CLIENT`, `APP_CONFIG`, `OsuClientService`, `OriginGuard`, `InternalApiGuard`, `@osu-wrapped/domain` (`CLUBS`, `MAPPING_CLUBS`, `CLUB_RULES_VERSION`, `MAPPING_CLUB_RULES_VERSION`).
- Produces:
  - `AuthSession` (`{ userId: number; username?: string; playmode?: GameMode; token: string; exp: number }`), `SessionGuard`, `OwnerGuard`, `@CurrentSession()`.
  - `SiteSettingsService`: `getStatus(opts?: { fresh?: boolean }): Promise<SiteSettings>`, `update(input: SiteSettingsUpdate): Promise<SiteSettings>`.
  - `ReleaseGateService`: `getStatus(now?: number): Promise<ReleaseStatus>`, `isAdmin(userId: number): Promise<boolean>`, `isOwner(userId: number): boolean`.
  - `CommunityService`: `recordPlaystyleClub(review: WrappedReview): Promise<ClubCommunityStats>`, `readPlaystyleCounts(year: number, mode: GameMode): Promise<ClubCommunityStats>`, `recordMappingClub(review: WrappedReview): Promise<ClubCommunityStats>`, `readMappingCounts(year: number): Promise<ClubCommunityStats>`, `recordGenerationEvent(year: number, userId: number, mode: GameMode): Promise<void>`, `getGeneratedCount(): Promise<number>`.

- [ ] **Step 1: Write failing tests for Auth, Admin, and Community**
  Port legacy `tests/security.test.mjs`, `tests/release-gate.test.mjs`, `tests/release-settings.test.mjs`, `tests/admin-allowlist.test.mjs`, `tests/club-community.test.mjs`, and `tests/mapping-community.test.mjs` behaviors:
  - AES-256-GCM `seal`/`unseal` round-trip, tamper rejection, expiry rejection, `timingSafeEqual` OAuth `state` check.
  - Pre-release gate blocks non-admins with `423`, allows `OWNER_OSU_USER_ID` and `release_admins` rows, auto-opens when `Date.now() >= Date.parse(RELEASE_AT)`.
  - Admin endpoints enforce `OwnerGuard` + `OriginGuard`; owner cannot be removed from allowlist.
  - Community upserts use HMAC-SHA256 with `CLUB_TRACKING_SECRET` (raw `userId` never written), cache aggregates 60s in `REDIS_CACHE_CLIENT`, and `recordGenerationEvent` is idempotent (`ON CONFLICT DO NOTHING`).

- [ ] **Step 2: Run tests to verify they fail**
  Run: `pnpm --filter @osu-wrapped/api test`
  Expected: FAIL.

- [ ] **Step 3: Implement `AuthModule`, `AdminModule`, and `CommunityModule`**
  Routes under `/api/v1`:
  - `GET /auth/login`, `GET /auth/callback`, `POST /auth/logout` (hookable by Task 7 for waiting-job cleanup)
  - `GET /release`, `GET/POST /admin/site`, `GET/POST /admin/release`, `GET/POST /admin/users`
  - `GET /wrapped/count` (returns `{ count, ...publicSiteSettings }`)
  Wire all three modules into `AppModule`.

- [ ] **Step 4: Run build, typecheck, and tests**
  Run: `pnpm --filter @osu-wrapped/api build; pnpm --filter @osu-wrapped/api typecheck; pnpm --filter @osu-wrapped/api test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add apps/api`
  `git commit -m "feat(api): add OAuth session auth, admin/release gate, and community stats modules"`

---

### Task 6: Multi-Tier Cache Repository & Wrapped Generation Worker (`apps/api`)

**Files:**
- Create: `apps/api/src/modules/wrapped/{wrapped.constants,osu-cache.repository,wrapped-review.repository,wrapped-generation.pipeline,wrapped-generation.processor,wrapped.module}.ts`
- Modify: `apps/api/src/worker.module.ts`
- Test: `apps/api/src/modules/wrapped/test/{osu-cache.repository,wrapped-generation.pipeline}.test.ts`

**Interfaces:**
- Consumes: `DRIZZLE_DB`, `REDIS_QUEUE_CLIENT`, `REDIS_CACHE_CLIENT`, `OsuClientService`, `CommunityService`, `@osu-wrapped/domain` (`summarize`, `beatmapAverages`, `skillsetSummary`, `mappingCounts`, `selectRarestMedal`), `@osu-wrapped/contracts`.
- Produces:
  - `WRAPPED_GENERATION_QUEUE = 'wrapped-generation'`, `WRAP_SCHEMA_VERSION = '2026-v2'`, `ATTR_CACHE_VERSION = 'v1'`.
  - `OsuCacheRepository`: `getBeatmapsets(ids: number[]): Promise<Map<number, CachedBeatmapset>>`, `putBeatmapset(entry: CachedBeatmapset): Promise<void>`, `getBeatmapOwners(ids: number[]): Promise<Map<number, BeatmapOwner[]>>`, `putBeatmapOwners(entries: Map<number, BeatmapOwner[]>): Promise<void>`, `getAttributes(keys: AttributeCacheKey[]): Promise<Map<string, CachedAttribute>>`, `putAttribute(key: AttributeCacheKey, value: CachedAttribute): Promise<void>`.
  - `WrappedReviewRepository`: `find(year: number, userId: number, mode: GameMode): Promise<StoredWrappedReview | null>`, `save(row: StoredWrappedReview): Promise<void>`, `invalidate(year: number, userId: number, mode: GameMode): Promise<void>`.
  - `WrappedGenerationProcessor` (BullMQ `@Processor(WRAPPED_GENERATION_QUEUE)` with `concurrency: config.wrapWorkerConcurrency`), publishing `WrappedJobSseEvent` JSON to Redis Pub/Sub channel `wrap:events:${jobId}` on `REDIS_QUEUE_CLIENT`.

- [ ] **Step 1: Write failing tests for multi-tier cache and generation pipeline**
  Cover:
  1. **Combined beatmapset fetch:** A single `GET /api/v2/beatmapsets/{id}` populates BOTH `ranked_date` and `skillset/*` tags in `osu_beatmapset_cache` + `redis-cache` (never fetched twice per job).
  2. **Batched owners fetch:** 75 missing beatmap IDs make exactly 2 requests (`50 + 25`) to `/api/v2/beatmaps?ids[]=...`.
  3. **Review Focus #5 (`redis-cache` outage):** When `REDIS_CACHE_CLIENT.get/set` throws connection errors, `OsuCacheRepository` logs once and reads/writes PostgreSQL cleanly so the pipeline finishes with `complete: true`.
  4. **Review Focus #2 (`essential` → `full` upgrade & stale schema):** Upgrading an `essentials_only` review reuses persisted `upgrade_scores` (zero `/scores/best` calls), enriches missing attributes & tags, persists `essentials_only: false`, and calls `recordGenerationEvent` idempotently (count does not increase).
  5. **Crash/retry checkpointing:** Each fetched beatmapset/owner/attribute is written immediately to PG so a retried job makes zero duplicate osu! API calls for already-enriched items.
  6. **Progress events:** Pipeline emits `progress` events for `core → enrich (owners/mapsets/attributes/mapping/medals) → compute → complete` to `wrap:events:${jobId}`.

- [ ] **Step 2: Run tests to verify they fail**
  Run: `pnpm --filter @osu-wrapped/api test`
  Expected: FAIL.

- [ ] **Step 3: Implement `OsuCacheRepository`, `WrappedReviewRepository`, `WrappedGenerationPipeline`, and `WrappedGenerationProcessor`**
  Follow `vrcatalogue`'s `DynamicModule` pattern (`WrappedModule.forApi()` vs `WrappedModule.forWorker()`) so only `worker.ts` registers the BullMQ `@Processor`. Use `OsuClientService` with `lane: 'player'` and app token (`client_credentials`); verify `GET /api/v2/users/{id}/{mode}` returns `monthly_playcounts`, `replays_watched_counts`, and `user_achievements` via app token (if any field is omitted, pass an ephemeral AES-256-GCM encrypted user token in `REDIS_QUEUE_CLIENT` with 10-min TTL deleted right after the core fetch). Store compact `upgrade_scores` only when `detail === 'essential'`. Wire `WrappedModule.forWorker()` into `WorkerModule`.

- [ ] **Step 4: Run build, typecheck, and tests**
  Run: `pnpm --filter @osu-wrapped/api build; pnpm --filter @osu-wrapped/api typecheck; pnpm --filter @osu-wrapped/api test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add apps/api`
  `git commit -m "feat(api): implement multi-tier osu! cache and BullMQ wrapped generation worker"`

---

### Task 7: Wrapped HTTP API, Queue Position & SSE Stream (`apps/api`)

**Files:**
- Create: `apps/api/src/modules/wrapped/{wrapped-queue.service,wrapped.controller}.ts`
- Modify: `apps/api/src/modules/wrapped/wrapped.module.ts`, `apps/api/src/modules/auth/auth.controller.ts`, `apps/api/src/app.module.ts`
- Test: `apps/api/src/modules/wrapped/test/wrapped-queue.service.test.ts`

**Interfaces:**
- Consumes: `WRAPPED_GENERATION_QUEUE`, `REDIS_QUEUE_CLIENT`, `WrappedReviewRepository`, `SiteSettingsService`, `ReleaseGateService`, `CommunityService`, `SessionGuard`, `OriginGuard`.
- Produces:
  - `WrappedQueueService`: `requestWrap(params: { userId: number; mode?: GameMode; playmode?: GameMode; detail: 'full' | 'essential'; playerLookup?: string }): Promise<WrappedRequestOutcome>`, `getJobStatus(jobId: string, userId: number): Promise<WrappedJobStatus>`, `refreshWrap(userId: number, mode: GameMode, upgrade: boolean): Promise<WrappedJobStatus>`, `removeWaitingJobsForUser(userId: number): Promise<void>`.
  - Endpoints under `/api/v1/wrapped`:
    - `POST /jobs` (returns `200` with fresh review + updated community percentages, or `202` with `{ jobId, status, position, totalQueued, estimatedWaitSec, progress }`)
    - `GET /jobs/:jobId` (stateless polling fallback verifying `jobId` belongs to `session.userId`)
    - `GET /jobs/:jobId/events` (SSE stream with `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`, 15s keepalive `: ping\n\n`, subscribed to `wrap:events:${jobId}` via dedicated duplicate `ioredis` subscriber)
    - `POST /refresh` (enforces `WRAP_REFRESH_COOLDOWN_MINUTES=15` via Redis key `wrap:refresh_cd:${userId}:${mode}`, invalidates cache unless `upgrade=true`, enqueues job).

- [ ] **Step 1: Write failing tests in `apps/api/src/modules/wrapped/test/wrapped-queue.service.test.ts`**
  Cover:
  1. Fresh cached review returns `200` without enqueueing BullMQ job; obsolete `schema_version` or `essentials_only` (when `full` requested) triggers enqueue.
  2. Deduplication: two concurrent `requestWrap` calls for the same `(year, userId, mode)` attach to the exact same `jobId = wrap:2026:<userId>:<mode>` and return accurate `position` & `totalQueued` from BullMQ (zero Postgres queries).
  3. Site settings enforcement: `seasonClosed` / `maintenance` returns `423`; `generationPaused` returns `409` for new jobs while still serving already-cached reviews.
  4. `refreshWrap` rejects within 15-minute cooldown (`429`) and bypasses cooldown for `essential` → `full` upgrade.
  5. `removeWaitingJobsForUser` (wired into `POST /auth/logout`) removes only `waiting`/`delayed` jobs and leaves `active` jobs untouched.
  6. **Review Focus #5 (SSE headers & ownership):** `GET /jobs/:jobId/events` returns `403` for another user's `jobId` and sets `X-Accel-Buffering: no` + emits initial status snapshot immediately on subscribe.

- [ ] **Step 2: Run tests to verify they fail**
  Run: `pnpm --filter @osu-wrapped/api test`
  Expected: FAIL.

- [ ] **Step 3: Implement `WrappedQueueService` and `WrappedController` and wire into `AppModule` + `AuthController` logout**
  Preserve dev-only `WRAPPED_LOCAL_PLAYER_LOOKUP=1` guard for admin/local preview lookups.

- [ ] **Step 4: Run build, typecheck, and tests**
  Run: `pnpm --filter @osu-wrapped/api build; pnpm --filter @osu-wrapped/api typecheck; pnpm --filter @osu-wrapped/api test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add apps/api`
  `git commit -m "feat(api): add wrapped job API, BullMQ queue position, and SSE progress stream"`

---

### Task 8: Global Stats, Media/Replay Proxies & Repeatable Snapshot Worker (`apps/api`)

**Files:**
- Create: `apps/api/src/modules/global/{global.module,global.controller,global.service,global-seed-data}.ts`
- Create: `apps/api/src/modules/media/{media.module,media.controller,media.service,media-hardening}.ts`
- Create: `apps/api/src/modules/snapshots/{snapshots.module,snapshots.constants,snapshots.processor,snapshots.scheduler}.ts`
- Modify: `apps/api/src/app.module.ts`, `apps/api/src/worker.module.ts`
- Test: `apps/api/src/modules/media/test/media.service.test.ts`
- Test: `apps/api/src/modules/global/test/global.service.test.ts`

**Interfaces:**
- Consumes: `DRIZZLE_DB`, `REDIS_QUEUE_CLIENT`, `REDIS_CACHE_CLIENT`, `OsuClientService`, `OsuRateLimiterService`, `SessionGuard`, `@osu-wrapped/domain` (`parseOfficialScores`, `normalizeGlobalScores`, `normalizePopularBeatmapsets`).
- Produces:
  - Endpoints under `/api/v1`: `GET /global?mode=...`, `GET /replay?id=...`, `GET /global-replay?id=...&mode=...`, `GET /cover?url=...`, `GET /avatar?id=...`, `GET /medal-image?file=...`, `GET /artist-image?name=...`.
  - BullMQ `wrapped-snapshots` repeatable jobs registered on worker boot (`refresh-global-top-plays` every 15m, `refresh-osekai-medals` every 12h, `refresh-ranked-mappers` daily 08:23 UTC, `refresh-popular-beatmapsets` daily, `cleanup-expired` hourly).

- [ ] **Step 1: Write failing tests for Media security hardening, Replay authorization, and Global stale-fallback**
  Cover:
  1. **Review Focus #3 (SSRF & oversize caps):** `/cover` rejects non-`assets.ppy.sh` hosts, credentialed URLs (`https://assets.ppy.sh@evil.com/...`), non-cover paths, `302` redirects (`redirect: 'error'`), `text/html` MIME, and >2 MiB bodies; `/artist-image` enforces TheAudioDB hostname/path allowlist, 512 KiB cap, and 25 req/min Redis guard.
  2. **Review Focus #4 (Replay auth before rate-limit spend):** `/replay?id=...` verifies `score.user_id === session.userId` and `/global-replay?id=...` verifies score is in current mode's global top 25 — returning `403` **without calling `acquire('replay')`** when unauthorized, and enforcing the 4 MiB cap and `application/octet-stream` MIME check when authorized.
  3. **Global stale fallback:** `GlobalService` serves Redis → `global_snapshots` PG table → bundled JSON seed (`popular-beatmaps.json` / `ranked-mappers.json`) and returns `stale: true` instead of `503` when upstream fails after a previous snapshot exists.

- [ ] **Step 2: Run tests to verify they fail**
  Run: `pnpm --filter @osu-wrapped/api test`
  Expected: FAIL.

- [ ] **Step 3: Implement `GlobalModule`, `MediaModule`, and `SnapshotsModule`**
  - Copy seed JSON snapshots (`src/data/popular-beatmaps.json`, `netlify/functions/lib/data/ranked-mappers.json`) into `apps/api/src/modules/global/seed/` so cold deploys have instant popular/mapper data before the first daily job runs.
  - `MediaService` caches validated covers, avatars, medal icons, and TheAudioDB thumbs on disk under `MEDIA_CACHE_DIR` (7-day TTL) + metadata/404 negative cache in `REDIS_CACHE_CLIENT`.
  - `SnapshotsProcessor` runs ranked-mappers and popular-mapsets pagination strictly through `lane: 'background'`.

- [ ] **Step 4: Run build, typecheck, and tests**
  Run: `pnpm --filter @osu-wrapped/api build; pnpm --filter @osu-wrapped/api typecheck; pnpm --filter @osu-wrapped/api test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add apps/api`
  `git commit -m "feat(api): add global stats, hardened media/replay proxies, and BullMQ snapshot jobs"`

---

### Task 9: Next.js App Shell, Streaming BFF Proxy & Shared Assets (`apps/web` foundation)

**Files:**
- Create: `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/next.config.ts`, `apps/web/postcss.config.mjs`
- Create: `apps/web/src/app/{layout.tsx,globals.css,page.tsx}`
- Create: `apps/web/src/app/api/[...path]/route.ts`
- Create: `apps/web/src/shared/api/{client.ts,bff-proxy.ts}`
- Create: `apps/web/src/shared/lib/{format.ts,storage.ts}`
- Copy: `public/{fonts,images,sounds,osu-wrapped-preview.png}` → `apps/web/public/` and `src/data/demo-*.json` → `apps/web/src/shared/data/`
- Test: `apps/web/src/shared/api/test/bff-proxy.test.ts`

**Interfaces:**
- Consumes: `@osu-wrapped/contracts`, `@osu-wrapped/domain`.
- Produces:
  - Next.js BFF `/api/[...path]` mapping `/api/*` → `${API_INTERNAL_URL}/api/v1/*` with `X-Internal-Secret`, forwarding `Cookie`, `Set-Cookie`, `Origin`, `Referer`, binary bodies, and unbuffered `ReadableStream` for `text/event-stream`.
  - `apiClient` in `apps/web/src/shared/api/client.ts` with typed methods: `getRelease()`, `getCount()`, `requestWrap()`, `getJobStatus()`, `subscribeJobEvents()`, `refreshWrap()`, `logout()`, `getGlobalStats()`, `getAdminSite()`, `saveAdminSite()`, `getAdminRelease()`, `setAdminRelease()`, `getAdminUsers()`, `mutateAdminUser()`.

- [ ] **Step 1: Write failing BFF proxy unit test in `apps/web/src/shared/api/test/bff-proxy.test.ts`**
```ts
import { describe, expect, it, vi } from 'vitest';
import { forwardToApi } from '../bff-proxy.js';

describe('Next.js BFF proxy', () => {
  it('injects X-Internal-Secret, strips spoofed headers, and streams SSE without buffering', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(new ReadableStream(), {
        status: 200,
        headers: { 'content-type': 'text/event-stream', 'x-accel-buffering': 'no' },
      }),
    );
    const req = new Request('https://wrapped.kotworks.cyou/api/wrapped/jobs/wrap:2026:1:osu/events', {
      headers: { cookie: 'ow_session=abc', 'x-internal-secret': 'spoofed' },
    });
    const res = await forwardToApi(req, ['wrapped', 'jobs', 'wrap:2026:1:osu', 'events'], {
      apiInternalUrl: 'http://api:4000',
      internalSecret: 'real-secret',
      fetchImpl: fetchMock,
    });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get('x-internal-secret')).toBe('real-secret');
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    expect(res.headers.get('x-accel-buffering')).toBe('no');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**
  Run: `pnpm --filter @osu-wrapped/web test`
  Expected: FAIL.

- [ ] **Step 3: Scaffold `apps/web`, migrate static assets & CSS design tokens, and implement BFF proxy + typed `apiClient`**
  Configure `next.config.ts` with `output: 'standalone'`, `transpilePackages: ['@osu-wrapped/contracts', '@osu-wrapped/domain']`, `images: { unoptimized: true }`. Port `src/style.css` design tokens, keyframes, and theme variables into `apps/web/src/app/globals.css` layered cleanly with `@import "tailwindcss";`.

- [ ] **Step 4: Verify build, typecheck, and tests pass**
  Run: `pnpm --filter @osu-wrapped/web build; pnpm --filter @osu-wrapped/web typecheck; pnpm --filter @osu-wrapped/web test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add apps/web`
  `git commit -m "feat(web): scaffold Next.js FSD app shell, streaming BFF proxy, and static assets"`

---

### Task 10: Dashboard, Queue Waiting Room, Global Stats & Admin UI (`apps/web`)

**Files:**
- Create: `apps/web/src/entities/{wrapped-review,club,global-stats,site-settings}/index.ts`
- Create: `apps/web/src/features/wrap-loader/use-wrap-loader.ts`
- Create: `apps/web/src/features/{auth,mode-switcher,replay-viewer,beatmap-viewer,club-legend,mod-breakdown,favorite-score-maps}/*`
- Create: `apps/web/src/widgets/{QueueWaitingRoom,Dashboard,GlobalStatsPanel,MappingPanel,AdminPanel,ReleaseCountdown,CreditsModal}/*`
- Modify: `apps/web/src/app/page.tsx`
- Test: `apps/web/src/features/wrap-loader/test/use-wrap-loader.test.ts`

**Interfaces:**
- Consumes: `apiClient`, `@osu-wrapped/contracts`, `@osu-wrapped/domain` (`CLUBS`, `MAPPING_CLUBS`, `summarize`, demo snapshot helpers).
- Produces: Full interactive Wrapped Dashboard shell (sign-in/landing, offline 4-mode Demo button, `QueueWaitingRoom`, personal stats dashboard, Global Stats view, embedded ReplayViewer & JoSu panels, release countdown, owner Admin Panel).

- [ ] **Step 1: Write failing tests for `useWrapLoader` (SSE + polling fallback)**
  Cover:
  1. Immediate `200` cached review transitions directly to `ready` without opening `EventSource`.
  2. `202` queued response opens `EventSource('/api/wrapped/jobs/:jobId/events')`, updates live `position`, `totalQueued`, and `checks`, and resolves to `ready` on `complete` event.
  3. **Review Focus #5 (SSE disconnect fallback):** When `EventSource` emits `error`, `useWrapLoader` closes the stream and seamlessly switches to polling `GET /api/wrapped/jobs/:jobId` until `complete`.
  4. Switching game modes or triggering `refresh` aborts the previous stream cleanly.

- [ ] **Step 2: Run test to verify it fails**
  Run: `pnpm --filter @osu-wrapped/web test`
  Expected: FAIL.

- [ ] **Step 3: Implement `useWrapLoader`, FSD features, and dashboard widgets**
  Port all dashboard interactions from `src/main.js`, `src/global.js`, `src/mapping.js`, `src/admin.js`, `src/replay.js`, `src/beatmap-viewer.js`, `src/release-entry.js`, `src/credits.js`, and `src/demo.js`:
  - Offline demo loads directly from `shared/data/demo-*.json` + `/images/demo/*` + `/sounds/demo/*` without hitting `/api/*`.
  - Mode switcher (`osu`, `taiko`, `fruits`, `mania`), `Your Stats / Global Stats` switcher, `Essential / Full` detail support + upgrade trigger, `Refresh Wrapped` button, and live public Wraps counter.

- [ ] **Step 4: Run build, typecheck, and tests**
  Run: `pnpm --filter @osu-wrapped/web build; pnpm --filter @osu-wrapped/web typecheck; pnpm --filter @osu-wrapped/web test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add apps/web`
  `git commit -m "feat(web): implement dashboard, SSE queue room, global stats, demo, and admin UI"`

---

### Task 11: Interactive 29-Slide Audio Experience & Canvas PNG Recap Exporter (`apps/web`)

**Files:**
- Create: `apps/web/src/shared/audio/{audio-engine.ts,sound-effects.ts,preview-pool.ts}`
- Create: `apps/web/src/widgets/WrappedSlideshow/{WrappedSlideshow.tsx,slide-builders.ts,QuizSlide.tsx,ClubRevealSlide.tsx,index.ts}`
- Create: `apps/web/src/shared/canvas/{recap-portrait.ts,recap-landscape.ts,image-loader.ts}`
- Create: `apps/web/src/widgets/RecapModal/{RecapModal.tsx,index.ts}`
- Create: `apps/web/src/features/recap-share/{RecapSharePanel.tsx,share-utils.ts,index.ts}`
- Modify: `apps/web/src/widgets/Dashboard/Dashboard.tsx`
- Test: `apps/web/src/widgets/WrappedSlideshow/test/slide-builders.test.ts`
- Test: `apps/web/src/shared/canvas/test/recap-layout.test.ts`

**Interfaces:**
- Consumes: `@osu-wrapped/contracts` (`WrappedReview`, `GlobalStatsResponse`), `@osu-wrapped/domain` (`CLUBS`, `MAPPING_CLUBS`), `apps/web/public/{sounds,images,fonts}`.
- Produces: `WrappedSlideshow` (29 slides max, auto-open once per player/year via `localStorage`, Replay Experience trigger), `RecapModal` (portrait & landscape Canvas PNG rendering, preview zoom, JSON export), `RecapSharePanel` (Twitter/X, Bluesky, clipboard image/text copy, download, Web Share API).

- [ ] **Step 1: Write failing tests for slide builder & recap layout policies**
  Port behaviors from `tests/experience.test.mjs`, `tests/landscape-recap.test.mjs`, `tests/mapping-only-recap.test.mjs`, `tests/recap-preview-policy.test.mjs`, `tests/quiz-volume.test.mjs`, and `tests/completion-sound.test.mjs`:
  - Full experience builds up to 29 slides when both mapper & artist quizzes have sufficient candidates, includes personal mapping slide when eligible, and handles mapping-only reviews.
  - Reduced-motion starts paused and skips animated openings; pausing preserves progress; skipping slides while paused renders completed counters without replaying entrance SFX.
  - Opening Share panel pauses slideshow and resumes on close only if the panel caused that pause.

- [ ] **Step 2: Run tests to verify they fail**
  Run: `pnpm --filter @osu-wrapped/web test`
  Expected: FAIL.

- [ ] **Step 3: Implement audio engine, `WrappedSlideshow`, canvas portrait/landscape renderers, `RecapModal`, and `RecapSharePanel`**
  Port exact slide choreography, audio crossfades (`cYsmix - Triangles`, `nekodex - circles!`, quiz ambient loop, beatmap previews, SFX), keyboard/swipe/Escape controls, and `Aller_Std_Bd.ttf` canvas drawing from `src/experience.js`, `src/recap.js`, `src/recap-landscape.js`, `src/recap-viewer.js`, and `src/share.js`.

- [ ] **Step 4: Run build, typecheck, and tests**
  Run: `pnpm --filter @osu-wrapped/web build; pnpm --filter @osu-wrapped/web typecheck; pnpm --filter @osu-wrapped/web test`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add apps/web`
  `git commit -m "feat(web): port 29-slide audio slideshow, canvas PNG recaps, and share panel"`

---

### Task 12: Production Dockerfiles, Compose, Legacy Cleanup & Full Verification

**Files:**
- Create: `docker/api.Dockerfile`, `docker/web.Dockerfile`, `docker-compose.prod.yml`
- Modify: `README.md` (update local dev & Docker deployment instructions for `wrapped.kotworks.cyou`)
- Remove: legacy `src/`, `netlify/`, `index.html`, `netlify.toml`, `scripts/dev.mjs`, `scripts/sql/`, `tests/`, `public/`, `deno.lock`, `package-lock.json`, `.github/workflows/` Netlify/GH-Action catalogue cron if superseded

**Interfaces:**
- Consumes: All workspace packages and apps (`@osu-wrapped/contracts`, `@osu-wrapped/domain`, `@osu-wrapped/db`, `@osu-wrapped/api`, `@osu-wrapped/web`).
- Produces: Production multi-container stack (`postgres`, `redis-queue` `noeviction` + AOF, `redis-cache` `allkeys-lru`, `api`, `worker`, `web`) ready for `docker compose -f docker-compose.prod.yml up -d --build`.

- [ ] **Step 1: Author `docker/api.Dockerfile`, `docker/web.Dockerfile`, and `docker-compose.prod.yml`**
  Mirror `vrcatalogue` multi-stage Node 22 + pnpm builds:
  - `api.Dockerfile` builds `@osu-wrapped/api` (`dist/main.js` and `dist/worker.js`) + Drizzle migrations.
  - `web.Dockerfile` builds Next.js `standalone` output with `apps/web/public` and `.next/static`.
  - `docker-compose.prod.yml` wires `postgres` (`postgres:17-alpine`), `redis-queue` (`--appendonly yes --maxmemory-policy noeviction`), `redis-cache` (`--maxmemory 256mb --maxmemory-policy allkeys-lru`), `api` (`RUN_MIGRATIONS_ON_STARTUP=true`, internal `:4000`), `worker` (`node apps/api/dist/worker.js`), `web` (`127.0.0.1:${WEB_PORT:-3000}:3000`, `API_INTERNAL_URL=http://api:4000`), all with healthchecks and named volumes (`postgres_data`, `redis_queue_data`, `media_cache`).

- [ ] **Step 2: Remove legacy Netlify/Vite files and update `README.md`**
  Remove `netlify/`, `netlify.toml`, `index.html`, `src/`, `public/`, `tests/`, `scripts/sql/`, `scripts/dev.mjs`, `deno.lock`, `package-lock.json`. Document local dev (`docker compose up -d`, `pnpm dev`) and production Docker deployment for `https://wrapped.kotworks.cyou` in `README.md`.

- [ ] **Step 3: Run full monorepo verification suite**
  Run: `pnpm run verify` (`prettier:ci` → `lint` → `build` → `typecheck` → `test`)
  Expected: All checks and all Vitest suites across `contracts`, `domain`, `db`, `api`, and `web` PASS with 0 errors.

- [ ] **Step 4: Run Docker Compose smoke verification (if Docker daemon is available)**
  Start `docker compose up -d`, run `pnpm db:migrate`, verify `/api/v1/health` reports Postgres + Redis Queue + Redis Cache healthy, and verify `/` renders demo mode cleanly.

- [ ] **Step 5: Commit**
  `git add -A`
  `git commit -m "chore: add production Docker Compose stack, remove legacy Netlify files, and verify build"`
