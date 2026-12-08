import { HttpStatus, Logger, ServiceUnavailableException } from '@nestjs/common';
import { type NodePgClient, drizzle } from 'drizzle-orm/node-postgres';
import type { Request, Response } from 'express';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GAME_MODES, type GameMode, GlobalStatsResponseSchema } from '@osu-wrapped/contracts';
import { type DrizzleDb, schema } from '@osu-wrapped/db';
import { type AppConfig, createDefaultAppConfig } from '../../../common/env/config.js';
import type { ReleaseGateService } from '../../admin/release-gate.service.js';
import { type AuthSession, SESSION_COOKIE_NAME, SessionCrypto } from '../../auth/session-crypto.js';
import { InMemoryRedis } from '../../osu-api/test/in-memory-redis.js';
import { GlobalController } from '../global.controller.js';
import { GlobalService } from '../global.service.js';

const TEST_SECRET = 'global-test-session-secret-at-least-32-chars';

interface StoredSnapshot {
    kind: string;
    year: number;
    mode: string;
    payload: unknown;
    updated_at: string;
}

function createInMemoryGlobalDb() {
    const snapshots = new Map<string, StoredSnapshot>();
    const queries: Array<{ text: string; params: unknown[] }> = [];
    let shouldFail = false;

    const extractSelectColumns = (sqlText: string): string[] => {
        const lower = sqlText.toLowerCase();
        const fromIdx = lower.indexOf(' from ');
        const selectClause = sqlText.slice(7, fromIdx);
        return [...selectClause.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]!);
    };

    const pool = {
        async query(queryConfig: { text: string }, params: unknown[] = []) {
            const sqlText = queryConfig.text;
            queries.push({ text: sqlText, params });
            if (shouldFail) {
                throw new Error('PG offline');
            }
            const lower = sqlText.toLowerCase();
            if (!lower.includes('"global_snapshots"')) {
                throw new Error(`Unexpected SQL in global test DB: ${sqlText}`);
            }
            if (lower.startsWith('insert')) {
                const [kind, year, mode, rawPayload, updatedAt] = params as [
                    string,
                    number,
                    string,
                    unknown,
                    unknown
                ];
                const payload =
                    typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload;
                const iso = updatedAt instanceof Date ? updatedAt.toISOString() : String(updatedAt);
                snapshots.set(`${kind}:${year}:${mode}`, {
                    kind,
                    year,
                    mode,
                    payload,
                    updated_at: iso
                });
                return { rows: [], rowCount: 1 };
            }
            const cols = extractSelectColumns(sqlText);
            const kindMatch = sqlText.match(/"kind"\s*=\s*\$(\d+)/i);
            const yearMatch = sqlText.match(/"year"\s*=\s*\$(\d+)/i);
            const modeMatch = sqlText.match(/"mode"\s*=\s*\$(\d+)/i);
            const kind = kindMatch ? String(params[Number(kindMatch[1]) - 1]) : null;
            const year = yearMatch ? Number(params[Number(yearMatch[1]) - 1]) : null;
            const mode = modeMatch ? String(params[Number(modeMatch[1]) - 1]) : null;
            const matched = [...snapshots.values()]
                .filter(
                    (row) =>
                        (kind === null || row.kind === kind) &&
                        (year === null || row.year === year) &&
                        (mode === null || row.mode === mode)
                )
                .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
            return {
                rows: matched.map((row) => cols.map((c) => row[c as keyof StoredSnapshot])),
                rowCount: matched.length
            };
        }
    } as unknown as NodePgClient;

    const db: DrizzleDb = drizzle(pool, { schema });
    return {
        db,
        snapshots,
        queries,
        setSnapshot(row: StoredSnapshot) {
            snapshots.set(`${row.kind}:${row.year}:${row.mode}`, row);
        },
        setFail(fail: boolean) {
            shouldFail = fail;
        }
    };
}

function makeScoreRow(pp: number, id = pp, overrides: Record<string, unknown> = {}) {
    return {
        id: 7_000_000_000 + id,
        user_id: 100 + id,
        beatmap_id: 500 + id,
        ruleset_id: 0,
        pp,
        accuracy: 0.985,
        max_combo: 450,
        ended_at: '2026-06-01T00:00:00.000Z',
        rank: 'S',
        has_replay: true,
        mods: [{ acronym: 'HR' }, { acronym: 'CL' }],
        user: { username: `Player${id}` },
        beatmap: { version: 'Extra', bpm: 190 },
        beatmapset: {
            title: `Song ${id}`,
            artist: `Artist ${id}`,
            creator: `Mapper ${id}`,
            covers: { cover: `https://assets.ppy.sh/beatmaps/${id}/covers/cover.jpg` }
        },
        ...overrides
    };
}

function makeRankingsPage(rows: unknown[]): string {
    const escaped = JSON.stringify({ scores: rows })
        .replaceAll('&', '&amp;')
        .replaceAll('"', '&quot;');
    return `<html><body><div data-props="${escaped}"></div></body></html>`;
}

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        ...createDefaultAppConfig(),
        wrappedYear: 2026,
        sessionSecret: TEST_SECRET,
        releaseAt: '2026-11-29T00:00:00.000Z',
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

describe('GlobalService & GlobalController', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-07T12:00:00.000Z'));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('serves Redis -> PG -> live osu! fetch combined with bundled JSON seeds and coalesces concurrent fetches without credentials', async () => {
        const store = createInMemoryGlobalDb();
        const redis = new InMemoryRedis();
        const config = makeConfig();
        const service = new GlobalService(store.db, redis.asRedis(), config);

        const urls: string[] = [];
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL, init?: RequestInit) => {
                urls.push(String(input));
                expect(init?.redirect).toBe('error');
                const headers = new Headers(init?.headers);
                expect(headers.get('authorization')).toBeNull();
                return new Response(
                    makeRankingsPage([makeScoreRow(950, 1), makeScoreRow(900, 2)]),
                    {
                        status: 200,
                        headers: { 'content-type': 'text/html' }
                    }
                );
            })
        );

        // Concurrent cold fetches coalesce into 1 upstream call and combine bundled JSON seeds
        const [first, second] = await Promise.all([
            service.getGlobalStats('osu'),
            service.getGlobalStats('osu')
        ]);
        expect(first).toEqual(second);
        GlobalStatsResponseSchema.parse(first);
        expect(urls).toEqual(['https://osu.ppy.sh/rankings/top-plays/osu?page=1']);
        expect(first.top).toHaveLength(2);
        expect(first.top[0]?.pp).toBe(950);
        expect(first.popularBeatmapsets).toHaveLength(25);
        expect(first.rankedMappers?.top.length).toBeGreaterThan(0);
        expect(first.rankedGenres?.rows.length).toBeGreaterThan(0);
        expect(first.stale).toBeUndefined();

        // Subsequent call within 15m hits Redis without touching PG or fetch
        const queriesAfterFirst = store.queries.length;
        const fromRedis = await service.getGlobalStats('osu');
        expect(fromRedis.top[0]?.pp).toBe(950);
        expect(store.queries.length).toBe(queriesAfterFirst);
        expect(urls).toHaveLength(1);

        // Redis evicted/missed while PG snapshot is < 15m old -> serves PG + backfills Redis without calling fetch
        await redis.del('wrap:global:top:2026:osu');
        const fromPg = await service.getGlobalStats('osu');
        expect(fromPg.top[0]?.pp).toBe(950);
        expect(urls).toHaveLength(1);
        expect(await redis.get('wrap:global:top:2026:osu')).toBeTruthy();

        // Prefers PG popular_mapsets & ranked_mappers snapshots over bundled JSON seeds when present
        store.setSnapshot({
            kind: 'popular_mapsets',
            year: 2026,
            mode: 'osu',
            payload: {
                updatedAt: '2026-12-07T08:45:00.000Z',
                popularBeatmapsets: [
                    {
                        id: 999999,
                        genreId: 5,
                        beatmapId: 888888,
                        previewUrl: null,
                        title: 'PG Snapshot Map',
                        artist: 'PG Artist',
                        creator: 'PG Mapper',
                        creatorId: 55,
                        plays: 123456,
                        rankedDate: '2026-10-01T00:00:00Z',
                        cover: null
                    }
                ]
            },
            updated_at: '2026-12-07T08:45:00.000Z'
        });
        await redis.del('wrap:global:top:2026:osu');
        const withPgPopular = await service.getGlobalStats('osu');
        expect(withPgPopular.popularBeatmapsets?.[0]?.title).toBe('PG Snapshot Map');
        expect(withPgPopular.popularUpdatedAt).toBe('2026-12-07T08:45:00.000Z');
    });

    it('paginates up to 10 pages until 25 eligible plays are collected and survives Redis-cache outage', async () => {
        const store = createInMemoryGlobalDb();
        const brokenRedis = {
            status: 'end',
            connect: vi.fn(),
            get: vi.fn(async () => {
                throw new Error('Redis offline');
            }),
            set: vi.fn(async () => {
                throw new Error('Redis offline');
            })
        } as unknown as Redis;
        vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

        const service = new GlobalService(store.db, brokenRedis, makeConfig());

        const requestedPages: string[] = [];
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL) => {
                const url = String(input);
                requestedPages.push(url);
                if (url.endsWith('page=1')) {
                    // 100 plays from 2025 -> excluded, continues to page 2
                    return new Response(
                        makeRankingsPage(
                            Array.from({ length: 100 }, (_, i) =>
                                makeScoreRow(1200 - i, i + 1, { ended_at: '2025-12-31T23:59:59Z' })
                            )
                        ),
                        { status: 200 }
                    );
                }
                return new Response(
                    makeRankingsPage(
                        Array.from({ length: 30 }, (_, i) => makeScoreRow(800 - i, 200 + i))
                    ),
                    { status: 200 }
                );
            })
        );

        const stats = await service.getGlobalStats('osu');
        expect(requestedPages).toHaveLength(2);
        expect(stats.top).toHaveLength(25);
        expect(brokenRedis.get).not.toHaveBeenCalled();
    });

    it('returns stale: true (not 503) when upstream fails after a previous snapshot exists, and 503 only when no prior snapshot exists', async () => {
        const store = createInMemoryGlobalDb();
        const redis = new InMemoryRedis();
        const service = new GlobalService(store.db, redis.asRedis(), makeConfig());

        // 1. Cold start with no prior snapshot and upstream error -> 503
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response('blocked', { status: 403 }))
        );
        await expect(service.getGlobalStats('osu')).rejects.toBeInstanceOf(
            ServiceUnavailableException
        );

        // 2. Oversized (>3 MiB) HTML response -> 503 on cold start
        vi.stubGlobal(
            'fetch',
            vi.fn(
                async () =>
                    new Response('', {
                        status: 200,
                        headers: { 'content-length': String(3 * 1024 * 1024 + 1) }
                    })
            )
        );
        await expect(service.getGlobalStats('osu')).rejects.toBeInstanceOf(
            ServiceUnavailableException
        );

        // 3. Seed an older (>15m) PG snapshot, then upstream fails -> returns stale: true (200, NOT 503)
        vi.stubGlobal(
            'fetch',
            vi.fn(
                async () => new Response(makeRankingsPage([makeScoreRow(999, 1)]), { status: 200 })
            )
        );
        const fresh = await service.getGlobalStats('osu');
        expect(fresh.stale).toBeUndefined();

        // Advance past 15m so Redis expires and PG row is older than 15m
        await vi.advanceTimersByTimeAsync(16 * 60 * 1000);
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                throw new Error('osu! offline');
            })
        );

        const staleResult = await service.getGlobalStats('osu');
        expect(staleResult.stale).toBe(true);
        expect(staleResult.top[0]?.pp).toBe(999);
        expect(staleResult.popularBeatmapsets).toHaveLength(25);
        expect(staleResult.rankedMappers?.top.length).toBeGreaterThan(0);
    });

    it('GlobalController sets public max-age=300 when fresh, no-store when stale or pre-release admin, and blocks pre-release visitors with 423', async () => {
        const store = createInMemoryGlobalDb();
        const redis = new InMemoryRedis();
        const config = makeConfig();
        const service = new GlobalService(store.db, redis.asRedis(), config);
        const sessionCrypto = new SessionCrypto(config);

        let publicAccess = true;
        let isAdmin = false;
        const releaseGate = {
            getStatus: vi.fn(async (_now?: number, session?: AuthSession | null) => ({
                publicAccess,
                countdownEnabled: !publicAccess,
                scheduledRelease: publicAccess,
                maintenance: false,
                seasonClosed: false,
                generationPaused: false,
                siteSettingsAt: Date.now(),
                notice: '',
                allowed: publicAccess || Boolean(session && isAdmin),
                authenticated: Boolean(session),
                admin: Boolean(session && isAdmin),
                owner: false,
                releaseAt: config.releaseAt,
                serverNow: Date.now()
            }))
        } as unknown as ReleaseGateService;

        const controller = new GlobalController(service, releaseGate, sessionCrypto, config);

        vi.stubGlobal(
            'fetch',
            vi.fn(
                async () => new Response(makeRankingsPage([makeScoreRow(850, 1)]), { status: 200 })
            )
        );

        const freshRes = createMockResponse();
        const freshBody = await controller.getGlobal(
            { mode: 'osu' as GameMode },
            { headers: {} } as Request,
            freshRes.res
        );
        expect(freshBody.top[0]?.pp).toBe(850);
        expect(freshRes.headers['Cache-Control']).toBe('public, max-age=300');

        // Stale response -> Cache-Control: no-store
        await vi.advanceTimersByTimeAsync(16 * 60 * 1000);
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response('down', { status: 503 }))
        );
        const staleRes = createMockResponse();
        const staleBody = await controller.getGlobal(
            { mode: 'osu' as GameMode },
            { headers: {} } as Request,
            staleRes.res
        );
        expect(staleBody.stale).toBe(true);
        expect(staleRes.headers['Cache-Control']).toBe('no-store');

        // Pre-release visitor -> 423 Locked; admin -> 200 with Cache-Control: no-store
        publicAccess = false;
        isAdmin = false;
        await expect(
            controller.getGlobal(
                { mode: 'osu' as GameMode },
                { headers: {} } as Request,
                createMockResponse().res
            )
        ).rejects.toMatchObject({ status: HttpStatus.LOCKED });

        isAdmin = true;
        const adminCookie = `${SESSION_COOKIE_NAME}=${sessionCrypto.seal({
            kind: 'session',
            userId: 7933825,
            token: 'admin-tok',
            exp: Date.now() + 60_000
        })}`;
        const adminRes = createMockResponse();
        await controller.getGlobal(
            { mode: 'osu' as GameMode },
            { headers: { cookie: adminCookie } } as Request,
            adminRes.res
        );
        expect(adminRes.headers['Cache-Control']).toBe('no-store');

        // All 4 game modes hydrate valid GlobalStatsResponse from bundled seeds + refreshAllTopPlays updates all 4 modes
        publicAccess = true;
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL) => {
                const url = String(input);
                const modeMatch = url.match(/top-plays\/(osu|taiko|fruits|mania)/);
                const mode = (modeMatch?.[1] ?? 'osu') as GameMode;
                const rulesetId = { osu: 0, taiko: 1, fruits: 2, mania: 3 }[mode];
                return new Response(
                    makeRankingsPage([
                        makeScoreRow(700 + rulesetId, 50 + rulesetId, { ruleset_id: rulesetId })
                    ]),
                    { status: 200 }
                );
            })
        );
        await service.refreshAllTopPlays();
        for (const mode of GAME_MODES) {
            const modeStats = await service.getGlobalStats(mode);
            GlobalStatsResponseSchema.parse(modeStats);
            expect(modeStats.mode).toBe(mode);
            expect(modeStats.popularBeatmapsets).toHaveLength(25);
            expect(modeStats.rankedMappers?.top.length).toBeGreaterThan(0);
        }
    });
});
