import {
    BadRequestException,
    ConflictException,
    type ExecutionContext,
    ForbiddenException,
    ServiceUnavailableException,
    UnauthorizedException
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import type { Job, Queue } from 'bullmq';
import { type NodePgClient, drizzle } from 'drizzle-orm/node-postgres';
import type { Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    AdminReleaseActionSchema,
    AdminUserMutationSchema,
    SiteSettingsUpdateSchema
} from '@osu-wrapped/contracts';
import { DEFAULT_SITE_SETTINGS_MESSAGE, type DrizzleDb, schema } from '@osu-wrapped/db';
import { AppModule } from '../../../app.module.js';
import { type AppConfig, createDefaultAppConfig } from '../../../common/env/config.js';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import { OriginGuard } from '../../../common/security/origin.guard.js';
import { OwnerGuard } from '../../auth/owner.guard.js';
import { type AuthSession, SESSION_COOKIE_NAME, SessionCrypto } from '../../auth/session-crypto.js';
import { SessionGuard } from '../../auth/session.guard.js';
import { OsuAppTokenService } from '../../osu-api/osu-app-token.service.js';
import { OsuClientService } from '../../osu-api/osu-client.service.js';
import { OsuRateLimiterService } from '../../osu-api/osu-rate-limiter.service.js';
import { InMemoryRedis } from '../../osu-api/test/in-memory-redis.js';
import { SnapshotsQueueModule } from '../../snapshots/snapshots-queue.module.js';
import { REFRESHABLE_SNAPSHOT_JOBS } from '../../snapshots/snapshots.constants.js';
import { SnapshotsModule } from '../../snapshots/snapshots.module.js';
import { AdminController } from '../admin.controller.js';
import { AdminService } from '../admin.service.js';
import { ReleaseGateService } from '../release-gate.service.js';
import { SiteSettingsService } from '../site-settings.service.js';

const TEST_SESSION_SECRET = 'admin-test-session-secret-at-least-32-chars';
const RELEASE_AT = '2026-11-29T00:00:00.000Z';

interface StoredSiteSettings {
    id: number;
    generation_paused: boolean;
    maintenance: boolean;
    season_closed: boolean;
    notice_enabled: boolean;
    message: string;
    public_access_override: boolean;
    updated_at: string;
}

interface StoredAdmin {
    user_id: number;
    username: string;
    added_by: number;
    added_at: string;
}

function createInMemoryAdminDb() {
    let siteRow: StoredSiteSettings | null = {
        id: 1,
        generation_paused: false,
        maintenance: false,
        season_closed: false,
        notice_enabled: false,
        message: DEFAULT_SITE_SETTINGS_MESSAGE,
        public_access_override: false,
        updated_at: '2026-10-01T00:00:00.000Z'
    };
    const admins = new Map<number, StoredAdmin>();
    const queries: Array<{ text: string; params: unknown[] }> = [];
    let failSiteReads = false;
    let failSiteWrites = false;
    let failAdminQueries = false;

    const extractColumns = (segment: string): string[] =>
        [...segment.matchAll(/"([a-z_]+)"(?:\s*,|\s*$|\s+from)/g)].map((m) => m[1]!);

    const projectSiteRow = (cols: string[]): unknown[] =>
        cols.map((col) => siteRow![col as keyof StoredSiteSettings]);

    const projectAdminRow = (row: StoredAdmin, cols: string[]): unknown[] =>
        cols.map((col) => row[col as keyof StoredAdmin]);

    const handleSiteSettingsQuery = (sqlText: string, lower: string, params: unknown[]) => {
        if (lower.startsWith('select')) {
            if (failSiteReads) {
                throw new Error('PG site_settings read failed');
            }
            if (!siteRow) {
                return { rows: [], rowCount: 0 };
            }
            const cols = extractColumns(sqlText.slice(7, lower.indexOf(' from ')));
            return { rows: [projectSiteRow(cols)], rowCount: 1 };
        }
        if (lower.startsWith('update')) {
            if (failSiteWrites) {
                throw new Error('PG site_settings write failed');
            }
            if (!siteRow) {
                return { rows: [], rowCount: 0 };
            }
            const setIdx = lower.indexOf(' set ');
            const whereIdx = lower.indexOf(' where ');
            const setClause = sqlText.slice(setIdx + 5, whereIdx);
            const assignments = [...setClause.matchAll(/"([a-z_]+)"\s*=\s*\$(\d+)/g)];
            for (const [, col, paramIdx] of assignments) {
                (siteRow as unknown as Record<string, unknown>)[col!] =
                    params[Number(paramIdx) - 1];
            }
            const retIdx = lower.indexOf(' returning ');
            if (retIdx === -1) {
                return { rows: [], rowCount: 1 };
            }
            const cols = extractColumns(sqlText.slice(retIdx + 11));
            return { rows: [projectSiteRow(cols)], rowCount: 1 };
        }
        throw new Error(`Unexpected site_settings SQL: ${sqlText}`);
    };

    const handleReleaseAdminsQuery = (sqlText: string, lower: string, params: unknown[]) => {
        if (failAdminQueries) {
            throw new Error('PG release_admins failed');
        }
        if (lower.startsWith('insert')) {
            const userId = Number(params[0]);
            const username = String(params[1]);
            const addedBy = Number(params[2]);
            const existing = admins.get(userId);
            admins.set(userId, {
                user_id: userId,
                username,
                added_by: existing?.added_by ?? addedBy,
                added_at: existing?.added_at ?? '2026-10-15T12:00:00.000Z'
            });
            return { rows: [], rowCount: 1 };
        }
        if (lower.startsWith('delete')) {
            const deleted = admins.delete(Number(params[0])) ? 1 : 0;
            return { rows: [], rowCount: deleted };
        }
        const cols = extractColumns(sqlText.slice(7, lower.indexOf(' from ')));
        if (lower.includes('where')) {
            const found = admins.get(Number(params[0]));
            return { rows: found ? [projectAdminRow(found, cols)] : [], rowCount: found ? 1 : 0 };
        }
        const sorted = [...admins.values()].sort(
            (a, b) => a.added_at.localeCompare(b.added_at) || a.user_id - b.user_id
        );
        return { rows: sorted.map((row) => projectAdminRow(row, cols)), rowCount: sorted.length };
    };

    const pool = {
        async query(queryConfig: { text: string; rowMode?: string }, params: unknown[] = []) {
            const sqlText = queryConfig.text;
            queries.push({ text: sqlText, params });
            const lower = sqlText.toLowerCase();
            if (lower.includes('"site_settings"')) {
                return handleSiteSettingsQuery(sqlText, lower, params);
            }
            if (lower.includes('"release_admins"')) {
                return handleReleaseAdminsQuery(sqlText, lower, params);
            }
            throw new Error(`Unexpected SQL in admin test mock: ${sqlText}`);
        }
    } as unknown as NodePgClient;

    const db: DrizzleDb = drizzle(pool, { schema });
    return {
        db,
        queries,
        admins,
        getSiteRow: () => siteRow,
        clearSiteRow: () => {
            siteRow = null;
        },
        setFailSiteReads: (fail: boolean) => {
            failSiteReads = fail;
        },
        setFailSiteWrites: (fail: boolean) => {
            failSiteWrites = fail;
        },
        setFailAdminQueries: (fail: boolean) => {
            failAdminQueries = fail;
        }
    };
}

function createConfig(overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        ...createDefaultAppConfig(),
        sessionSecret: TEST_SESSION_SECRET,
        siteUrl: 'https://wrapped.kotworks.cyou',
        siteOrigin: 'https://wrapped.kotworks.cyou',
        ownerOsuUserId: 7933825,
        releaseAt: RELEASE_AT,
        ...overrides
    };
}

function createMockResponse() {
    const headers: Record<string, string | string[]> = {};
    const res = {
        setHeader(name: string, value: string | string[]) {
            headers[name] = value;
            return res;
        }
    } as unknown as Response;
    return { res, headers };
}

function createGuardContext(
    req: Partial<Request & { session?: AuthSession }>,
    handler: (...args: unknown[]) => unknown
): ExecutionContext {
    return {
        switchToHttp: () => ({
            getRequest: () => req,
            getResponse: () => ({})
        }),
        getHandler: () => handler,
        getClass: () => AdminController
    } as unknown as ExecutionContext;
}

describe('AdminModule', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-28T12:00:00.000Z'));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    describe('SiteSettingsService', () => {
        it('reads, caches for 15s, coalesces concurrent reads, supports fresh bypass, and falls back gracefully on DB errors', async () => {
            const store = createInMemoryAdminDb();
            const service = new SiteSettingsService(store.db);

            const [a, b] = await Promise.all([service.getStatus(), service.getStatus()]);
            expect(a).toEqual({
                generationPaused: false,
                maintenance: false,
                seasonClosed: false,
                noticeEnabled: false,
                message: DEFAULT_SITE_SETTINGS_MESSAGE,
                siteSettingsAt: Date.now()
            });
            expect(b).toEqual(a);
            expect(store.queries).toHaveLength(1);

            // Cached within 15s
            vi.advanceTimersByTime(10_000);
            await service.getStatus();
            expect(store.queries).toHaveLength(1);

            // Fresh read bypasses cache
            await service.getStatus({ fresh: true });
            expect(store.queries).toHaveLength(2);

            // After 15s cache expires, DB failure falls back to previous cached value on non-fresh read
            vi.advanceTimersByTime(16_000);
            store.setFailSiteReads(true);
            const fallback = await service.getStatus();
            expect(fallback.message).toBe(DEFAULT_SITE_SETTINGS_MESSAGE);

            // Fresh read throws 503 when DB fails
            await expect(service.getStatus({ fresh: true })).rejects.toThrow(
                ServiceUnavailableException
            );
        });

        it('validates updates, persists to site_settings, preserves optional seasonClosed, and projects public settings', async () => {
            const store = createInMemoryAdminDb();
            const service = new SiteSettingsService(store.db);

            await expect(
                service.update({
                    generationPaused: false,
                    maintenance: false,
                    noticeEnabled: true,
                    message: '   '
                })
            ).rejects.toThrow(BadRequestException);

            await expect(
                service.update({
                    generationPaused: false,
                    maintenance: false,
                    noticeEnabled: true,
                    message: 'x'.repeat(501)
                })
            ).rejects.toThrow(BadRequestException);

            const updated = await service.update({
                generationPaused: true,
                maintenance: false,
                seasonClosed: true,
                noticeEnabled: true,
                message: '  Planned update tonight  '
            });
            expect(updated).toMatchObject({
                generationPaused: true,
                maintenance: false,
                seasonClosed: true,
                noticeEnabled: true,
                message: 'Planned update tonight'
            });
            expect(service.publicProjection(updated)).toEqual({
                maintenance: false,
                seasonClosed: true,
                generationPaused: true,
                siteSettingsAt: updated.siteSettingsAt,
                notice: 'Planned update tonight'
            });

            // Omitting seasonClosed preserves existing true value
            const second = await service.update({
                generationPaused: false,
                maintenance: false,
                noticeEnabled: false,
                message: 'Hidden notice'
            });
            expect(second.seasonClosed).toBe(true);
            expect(service.publicProjection(second).notice).toBe('');
        });
    });

    describe('ReleaseGateService', () => {
        it('opens automatically at Date.parse(RELEASE_AT), caches pre-release override for 10s, and fails closed on DB error', async () => {
            const store = createInMemoryAdminDb();
            const config = createConfig();
            const siteSettings = new SiteSettingsService(store.db);
            const gate = new ReleaseGateService(store.db, config, siteSettings);

            const before = Date.parse(RELEASE_AT) - 1;
            const after = Date.parse(RELEASE_AT);
            const preReleaseNow = Date.parse('2026-11-01T00:00:00.000Z');

            expect((await gate.getStatus(before)).publicAccess).toBe(false);
            expect((await gate.getStatus(before)).countdownEnabled).toBe(true);
            expect((await gate.getStatus(before)).scheduledRelease).toBe(false);

            const opened = await gate.setPublicAccessOverride(true, preReleaseNow);
            expect(opened.publicAccess).toBe(true);
            expect(opened.countdownEnabled).toBe(false);

            // Within 10s cache window, still reads cached override
            const queriesBeforeCache = store.queries.length;
            await gate.getStatus(preReleaseNow);
            expect(store.queries.length).toBe(queriesBeforeCache);

            // Restore and verify 10s cache expiration + fail-closed on DB read error
            await gate.setPublicAccessOverride(false, preReleaseNow);
            store.setFailSiteReads(true);
            expect((await gate.getStatus(preReleaseNow + 10_001)).publicAccess).toBe(false);
            store.setFailSiteReads(false);

            // Automatic release at RELEASE_AT
            const atRelease = await gate.getStatus(after);
            expect(atRelease.publicAccess).toBe(true);
            expect(atRelease.scheduledRelease).toBe(true);
            expect(atRelease.countdownEnabled).toBe(false);

            // Rejects override mutations once scheduled release has passed (409)
            await expect(gate.setPublicAccessOverride(false, after)).rejects.toThrow(
                ConflictException
            );
        });

        it('manages owner & allowlist admins, blocks removing owner with 400, and restricts maintenance/seasonClosed access to owner', async () => {
            const store = createInMemoryAdminDb();
            const config = createConfig({ ownerOsuUserId: 7933825 });
            const siteSettings = new SiteSettingsService(store.db);
            const gate = new ReleaseGateService(store.db, config, siteSettings);

            expect(gate.isOwner(7933825)).toBe(true);
            expect(gate.isOwner(123)).toBe(false);
            expect(await gate.isAdmin(7933825)).toBe(true);
            expect(await gate.isAdmin(123)).toBe(false);

            await gate.addAdmin({ id: 123, username: 'Tester' });
            expect(await gate.isAdmin(123)).toBe(true);
            await gate.addAdmin({ id: 123, username: 'Renamed' });
            const list = await gate.listAdmins();
            expect(list).toHaveLength(1);
            expect(list[0]).toMatchObject({ id: 123, username: 'Renamed', owner: false });

            // Owner cannot be added or removed
            await expect(gate.addAdmin({ id: 7933825, username: 'owner' })).rejects.toThrow(
                BadRequestException
            );
            await expect(gate.removeAdmin(7933825)).rejects.toThrow(BadRequestException);

            // Pre-release: allowlist admin is allowed, visitor is blocked
            const before = Date.parse(RELEASE_AT) - 1000;
            const adminSession: AuthSession = {
                kind: 'session',
                userId: 123,
                token: 'admin-tok',
                exp: before + 60_000
            };
            const ownerSession: AuthSession = {
                kind: 'session',
                userId: 7933825,
                token: 'owner-tok',
                exp: before + 60_000
            };
            expect((await gate.getStatus(before, adminSession)).allowed).toBe(true);
            expect((await gate.getStatus(before, null)).allowed).toBe(false);

            // Maintenance mode restricts allowed strictly to owner
            await siteSettings.update({
                generationPaused: false,
                maintenance: true,
                noticeEnabled: true,
                message: 'Maintenance'
            });
            expect((await gate.getStatus(before, adminSession)).allowed).toBe(false);
            expect((await gate.getStatus(before, ownerSession)).allowed).toBe(true);

            // Remove admin
            await gate.removeAdmin(123);
            expect(await gate.isAdmin(123)).toBe(false);

            // DB down -> non-owner isAdmin fails closed (false), owner stays true
            store.setFailAdminQueries(true);
            expect(await gate.isAdmin(123)).toBe(false);
            expect(await gate.isAdmin(7933825)).toBe(true);
        });
    });

    describe('AdminController & Guards', () => {
        function createControllerHarness(nowIso = '2026-10-28T12:00:00.000Z') {
            vi.setSystemTime(new Date(nowIso));
            const store = createInMemoryAdminDb();
            const config = createConfig();
            const redis = new InMemoryRedis();
            const rateLimiter = new OsuRateLimiterService(redis.asRedis(), config);
            const appTokenService = new OsuAppTokenService(redis.asRedis(), config, rateLimiter);
            const osuClient = new OsuClientService(config, rateLimiter, appTokenService);
            const siteSettings = new SiteSettingsService(store.db);
            const releaseGate = new ReleaseGateService(store.db, config, siteSettings);
            const snapshotJobs = new Map<string, { name: string; state: string }>();
            const snapshotsQueue = {
                getJob: vi.fn(async (jobId: string) => {
                    const entry = snapshotJobs.get(jobId);
                    if (!entry) return undefined;
                    return {
                        id: jobId,
                        name: entry.name,
                        getState: async () => entry.state,
                        remove: async () => {
                            snapshotJobs.delete(jobId);
                        }
                    };
                }),
                add: vi.fn(async (name: string, _data: unknown, opts?: { jobId?: string }) => {
                    if (opts?.jobId?.includes(':')) {
                        throw new Error('Custom Id cannot contain :');
                    }
                    const id = opts?.jobId ?? name;
                    snapshotJobs.set(id, { name, state: 'waiting' });
                    return { id } as Job;
                })
            } as unknown as Queue;
            const adminService = new AdminService(config, releaseGate, osuClient, snapshotsQueue);
            const sessionCrypto = new SessionCrypto(config);
            const controller = new AdminController(
                siteSettings,
                releaseGate,
                adminService,
                sessionCrypto
            );
            const sessionGuard = new SessionGuard(sessionCrypto);
            const ownerGuard = new OwnerGuard(config);
            const originGuard = new OriginGuard(config);

            const makeCookieHeader = (userId: number, username?: string) =>
                `${SESSION_COOKIE_NAME}=${sessionCrypto.seal({
                    kind: 'session',
                    userId,
                    ...(username ? { username } : {}),
                    token: `user-token-${userId}`,
                    exp: Date.now() + 60_000
                })}`;

            return {
                store,
                config,
                controller,
                adminService,
                snapshotJobs,
                snapshotsQueue,
                sessionGuard,
                ownerGuard,
                originGuard,
                makeCookieHeader
            };
        }

        it('enforces SessionGuard, OwnerGuard, and OriginGuard across all admin endpoints', async () => {
            const { sessionGuard, ownerGuard, originGuard, makeCookieHeader } =
                createControllerHarness();

            const adminRoutes: Array<{
                method: keyof AdminController;
                needsOrigin: boolean;
            }> = [
                { method: 'getSite', needsOrigin: false },
                { method: 'updateSite', needsOrigin: true },
                { method: 'getAdminRelease', needsOrigin: false },
                { method: 'updateAdminRelease', needsOrigin: true },
                { method: 'getUsers', needsOrigin: false },
                { method: 'mutateUsers', needsOrigin: true },
                { method: 'refreshSnapshots', needsOrigin: true }
            ];

            for (const { method, needsOrigin } of adminRoutes) {
                const handler = AdminController.prototype[method] as (
                    ...args: unknown[]
                ) => unknown;
                const guards = Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[];
                expect(guards).toContain(SessionGuard);
                expect(guards).toContain(OwnerGuard);
                if (needsOrigin) {
                    expect(guards).toContain(OriginGuard);
                }

                // Unauthenticated -> 401
                expect(() =>
                    sessionGuard.canActivate(createGuardContext({ headers: {} }, handler))
                ).toThrow(UnauthorizedException);

                // Authenticated non-owner -> 403
                const nonOwnerReq: Partial<Request & { session?: AuthSession }> = {
                    headers: { cookie: makeCookieHeader(123, 'NonOwner') }
                };
                expect(sessionGuard.canActivate(createGuardContext(nonOwnerReq, handler))).toBe(
                    true
                );
                expect(() =>
                    ownerGuard.canActivate(createGuardContext(nonOwnerReq, handler))
                ).toThrow(ForbiddenException);

                if (needsOrigin) {
                    const badOriginReq: Partial<Request> = {
                        headers: { origin: 'https://evil.example' }
                    };
                    expect(() =>
                        originGuard.canActivate(createGuardContext(badOriginReq, handler))
                    ).toThrow(ForbiddenException);
                }
            }
        });

        it('GET /release returns full ReleaseStatus without leaking session tokens', async () => {
            const { controller, makeCookieHeader } = createControllerHarness();
            const anonRes = createMockResponse();
            const anonStatus = await controller.getRelease({ headers: {} } as Request, anonRes.res);
            expect(anonStatus).toMatchObject({
                allowed: false,
                authenticated: false,
                admin: false,
                owner: false,
                publicAccess: false,
                countdownEnabled: true,
                scheduledRelease: false,
                releaseAt: RELEASE_AT
            });
            expect(anonRes.headers['Cache-Control']).toBe('no-store');

            const ownerRes = createMockResponse();
            const ownerStatus = await controller.getRelease(
                { headers: { cookie: makeCookieHeader(7933825, 'ronaldonater') } } as Request,
                ownerRes.res
            );
            expect(ownerStatus).toMatchObject({
                allowed: true,
                authenticated: true,
                admin: true,
                owner: true
            });
            expect(JSON.stringify(ownerStatus)).not.toContain('user-token-7933825');
        });

        it('POST /admin/release returns 409 after scheduled release and validates action via ZodValidationPipe', async () => {
            const pipe = new ZodValidationPipe(AdminReleaseActionSchema);
            expect(() => pipe.transform('invalid')).toThrow(BadRequestException);

            const preRelease = createControllerHarness('2026-10-28T12:00:00.000Z');
            const ownerSession: AuthSession = {
                kind: 'session',
                userId: 7933825,
                token: 'owner-tok',
                exp: Date.now() + 60_000
            };

            const opened = await preRelease.controller.updateAdminRelease(
                'open',
                ownerSession,
                createMockResponse().res
            );
            expect(opened.publicAccess).toBe(true);

            const postRelease = createControllerHarness(RELEASE_AT);
            await expect(
                postRelease.controller.updateAdminRelease(
                    'open',
                    { ...ownerSession, exp: Date.now() + 60_000 },
                    createMockResponse().res
                )
            ).rejects.toThrow(ConflictException);
        });

        it('POST /admin/users looks up osu! users on add, rejects owner removal with 400, and validates query via ZodValidationPipe', async () => {
            const { controller } = createControllerHarness();
            const queryPipe = new ZodValidationPipe(AdminUserMutationSchema);
            expect(() => queryPipe.transform({ action: 'add', user: '' })).toThrow(
                BadRequestException
            );

            const ownerSession: AuthSession = {
                kind: 'session',
                userId: 7933825,
                username: 'ronaldonater',
                token: 'owner-tok',
                exp: Date.now() + 60_000
            };

            vi.stubGlobal(
                'fetch',
                vi.fn(async (input: string | URL) => {
                    expect(String(input)).toBe(
                        'https://osu.ppy.sh/api/v2/users/Tester?key=username'
                    );
                    return new Response(JSON.stringify({ id: 123, username: 'Tester' }), {
                        status: 200,
                        headers: { 'content-type': 'application/json' }
                    });
                })
            );

            const added = await controller.mutateUsers(
                { action: 'add', user: 'Tester' },
                ownerSession,
                createMockResponse().res
            );
            expect(added.users).toHaveLength(2);
            expect(added.users[0]).toEqual({ id: 7933825, username: 'ronaldonater', owner: true });
            expect(added.users[1]).toMatchObject({ id: 123, username: 'Tester', owner: false });

            // Cannot remove owner -> 400
            await expect(
                controller.mutateUsers(
                    { action: 'remove', user: '7933825' },
                    ownerSession,
                    createMockResponse().res
                )
            ).rejects.toThrow(BadRequestException);

            // Can remove normal admin
            const removed = await controller.mutateUsers(
                { action: 'remove', user: '123' },
                ownerSession,
                createMockResponse().res
            );
            expect(removed.users).toEqual([{ id: 7933825, username: 'ronaldonater', owner: true }]);

            // Rejects non-numeric user ID on remove -> 400
            await expect(
                controller.mutateUsers(
                    { action: 'remove', user: 'not-a-number' },
                    ownerSession,
                    createMockResponse().res
                )
            ).rejects.toThrow(BadRequestException);

            // Looks up numeric ID with ?key=id and maps osu! 404 to 400
            vi.stubGlobal(
                'fetch',
                vi.fn(async (input: string | URL) => {
                    expect(String(input)).toBe('https://osu.ppy.sh/api/v2/users/999999?key=id');
                    return new Response(JSON.stringify({ error: 'Not Found' }), {
                        status: 404,
                        headers: { 'content-type': 'application/json' }
                    });
                })
            );
            await expect(
                controller.mutateUsers(
                    { action: 'add', user: '999999' },
                    ownerSession,
                    createMockResponse().res
                )
            ).rejects.toThrow(BadRequestException);

            // Site settings pipe validation
            const sitePipe = new ZodValidationPipe(SiteSettingsUpdateSchema);
            expect(() =>
                sitePipe.transform({
                    generationPaused: false,
                    maintenance: false,
                    noticeEnabled: true,
                    message: ''
                })
            ).toThrow(BadRequestException);
            const saved = await controller.updateSite(
                sitePipe.transform({
                    generationPaused: true,
                    maintenance: false,
                    noticeEnabled: true,
                    message: 'Paused briefly'
                }),
                createMockResponse().res
            );
            expect(saved.generationPaused).toBe(true);
            expect(saved.message).toBe('Paused briefly');
        });

        it('POST /admin/snapshots/refresh queues all snapshot jobs, deduplicates active jobs, and re-enqueues after completion', async () => {
            const { controller, snapshotJobs, config, store } = createControllerHarness();
            const appImports = Reflect.getMetadata('imports', AppModule) as unknown[];
            expect(appImports).toContain(SnapshotsQueueModule);
            expect(appImports).not.toContain(SnapshotsModule);

            const firstRes = createMockResponse();
            const first = await controller.refreshSnapshots(firstRes.res);
            expect(firstRes.headers['Cache-Control']).toBe('no-store');
            expect(first.queued).toEqual([...REFRESHABLE_SNAPSHOT_JOBS]);
            expect(first.alreadyRunning).toEqual([]);
            expect([...snapshotJobs.keys()].every((id) => !id.includes(':'))).toBe(true);

            // Second call while jobs are waiting -> deduplicated into alreadyRunning
            const second = await controller.refreshSnapshots(createMockResponse().res);
            expect(second.queued).toEqual([]);
            expect(second.alreadyRunning).toEqual([...REFRESHABLE_SNAPSHOT_JOBS]);

            // Completed job is removed and re-enqueued; active job stays in alreadyRunning
            snapshotJobs.get('manual-refresh-ranked-mappers')!.state = 'completed';
            snapshotJobs.get('manual-refresh-global-top-plays')!.state = 'active';
            const third = await controller.refreshSnapshots(createMockResponse().res);
            expect(third.queued).toEqual(['refresh-ranked-mappers']);
            expect(third.alreadyRunning).toContain('refresh-global-top-plays');

            // Missing queue throws 503
            const siteSettings = new SiteSettingsService(store.db);
            const releaseGate = new ReleaseGateService(store.db, config, siteSettings);
            const noQueueService = new AdminService(
                config,
                releaseGate,
                {} as unknown as OsuClientService
            );
            await expect(noQueueService.refreshGlobalSnapshots()).rejects.toThrow(
                ServiceUnavailableException
            );
        });
    });
});
