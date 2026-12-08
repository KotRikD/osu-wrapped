import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { type Job, type Queue, UnrecoverableError } from 'bullmq';
import { type NodePgClient, drizzle } from 'drizzle-orm/node-postgres';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type DrizzleDb, schema } from '@osu-wrapped/db';
import { DrizzleModule } from '../../../common/drizzle/drizzle.module.js';
import { type AppConfig, createDefaultAppConfig } from '../../../common/env/config.js';
import { EnvModule } from '../../../common/env/env.module.js';
import { RedisModule } from '../../../common/redis/redis.module.js';
import { WorkerModule } from '../../../worker.module.js';
import { AdminModule } from '../../admin/admin.module.js';
import { AuthModule } from '../../auth/auth.module.js';
import { GlobalModule } from '../../global/global.module.js';
import { GlobalService } from '../../global/global.service.js';
import { OsuApiModule } from '../../osu-api/osu-api.module.js';
import type {
    OsuClientService,
    OsuJsonFetchOptions,
    OsuJsonResponse
} from '../../osu-api/osu-client.service.js';
import { InMemoryRedis } from '../../osu-api/test/in-memory-redis.js';
import { SNAPSHOT_JOB_NAMES, WRAPPED_SNAPSHOTS_QUEUE } from '../snapshots.constants.js';
import { SnapshotsModule } from '../snapshots.module.js';
import { SnapshotsProcessor } from '../snapshots.processor.js';
import { SnapshotsScheduler } from '../snapshots.scheduler.js';

interface ExpiringRow {
    id: string;
    expires_at: string;
}

function createInMemorySnapshotsDb() {
    const snapshots = new Map<
        string,
        { kind: string; year: number; mode: string; payload: unknown; updated_at: string }
    >();
    const wrappedReviews = new Map<string, ExpiringRow>();
    const beatmapsetCache = new Map<string, ExpiringRow>();
    const beatmapOwnersCache = new Map<string, ExpiringRow>();
    const beatmapAttributesCache = new Map<string, ExpiringRow>();

    const pruneTable = (map: Map<string, ExpiringRow>, thresholdMs: number): number => {
        let removed = 0;
        for (const [k, row] of map.entries()) {
            if (Date.parse(row.expires_at) < thresholdMs) {
                map.delete(k);
                removed++;
            }
        }
        return removed;
    };

    const extractColumns = (segment: string): string[] =>
        [...segment.matchAll(/"([a-z_]+)"(?:\s*,|\s*$|\s+from)/g)].map((m) => m[1]!);

    const handleSnapshotSql = (sqlText: string, lower: string, params: unknown[]) => {
        if (lower.startsWith('select')) {
            const year = Number(params[0]);
            const cols = extractColumns(sqlText.slice(7, lower.indexOf(' from ')));
            const matching = [...snapshots.values()].filter((row) => row.year === year);
            return {
                rows: matching.map((row) => cols.map((c) => row[c as keyof typeof row])),
                rowCount: matching.length
            };
        }
        if (!lower.startsWith('insert')) {
            return { rows: [], rowCount: 0 };
        }
        const [kind, year, mode, rawPayload, updatedAt] = params as [
            string,
            number,
            string,
            unknown,
            unknown
        ];
        const payload = typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload;
        const iso = updatedAt instanceof Date ? updatedAt.toISOString() : String(updatedAt);
        snapshots.set(`${kind}:${year}:${mode}`, { kind, year, mode, payload, updated_at: iso });
        return { rows: [], rowCount: 1 };
    };

    const handleDeleteSql = (lower: string, params: unknown[]) => {
        const rawThreshold = params[0];
        const thresholdMs =
            rawThreshold instanceof Date
                ? rawThreshold.getTime()
                : Date.parse(String(rawThreshold));
        const tableMap: Array<[string, Map<string, ExpiringRow>]> = [
            ['"wrapped_reviews"', wrappedReviews],
            ['"osu_beatmapset_cache"', beatmapsetCache],
            ['"osu_beatmap_owners_cache"', beatmapOwnersCache],
            ['"osu_beatmap_attributes_cache"', beatmapAttributesCache]
        ];
        for (const [tableToken, map] of tableMap) {
            if (lower.includes(tableToken)) {
                return { rows: [], rowCount: pruneTable(map, thresholdMs) };
            }
        }
        return null;
    };

    const pool = {
        async query(queryConfig: { text: string }, params: unknown[] = []) {
            const sqlText = queryConfig.text;
            const lower = sqlText.toLowerCase();
            if (lower.includes('"global_snapshots"')) {
                return handleSnapshotSql(sqlText, lower, params);
            }
            if (lower.startsWith('delete')) {
                const deleted = handleDeleteSql(lower, params);
                if (deleted) {
                    return deleted;
                }
            }
            throw new Error(`Unexpected SQL in snapshots test DB: ${sqlText}`);
        }
    } as unknown as NodePgClient;

    const db: DrizzleDb = drizzle(pool, { schema });
    return {
        db,
        snapshots,
        wrappedReviews,
        beatmapsetCache,
        beatmapOwnersCache,
        beatmapAttributesCache
    };
}

function makeConfig(mediaCacheDir: string, overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        ...createDefaultAppConfig(),
        wrappedYear: 2026,
        mediaCacheDir,
        ...overrides
    };
}

function jsonRes<T>(data: T, status = 200): OsuJsonResponse<T> {
    return {
        status,
        data,
        headers: new Headers({ 'content-type': 'application/json' })
    };
}

describe('SnapshotsScheduler & SnapshotsProcessor', () => {
    let tempDirs: string[] = [];

    async function createTempDir(): Promise<string> {
        const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'osu-wrapped-snap-'));
        tempDirs.push(dir);
        return dir;
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-07T12:00:00.000Z'));
    });

    afterEach(async () => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.useRealTimers();
        await Promise.all(
            tempDirs.map((dir) =>
                fs.rm(dir, { recursive: true, force: true }).catch(() => undefined)
            )
        );
        tempDirs = [];
    });

    it('SnapshotsScheduler registers all 5 deterministic BullMQ repeatable job schedulers and warms missing snapshots on bootstrap', async () => {
        const registered: Array<{
            id: string;
            repeat: Record<string, unknown>;
            template: Record<string, unknown>;
        }> = [];
        const added: Array<{ name: string; opts?: { jobId?: string } }> = [];
        const jobs = new Map<string, { state: string; removed: boolean }>();
        const queueMock = {
            upsertJobScheduler: vi.fn(
                async (
                    id: string,
                    repeat: Record<string, unknown>,
                    template: Record<string, unknown>
                ) => {
                    registered.push({ id, repeat, template });
                    return { id } as Job;
                }
            ),
            getJob: vi.fn(async (jobId: string) => {
                const entry = jobs.get(jobId);
                if (!entry || entry.removed) return undefined;
                return {
                    id: jobId,
                    getState: async () => entry.state,
                    remove: async () => {
                        entry.removed = true;
                        jobs.delete(jobId);
                    }
                };
            }),
            add: vi.fn(async (name: string, _data: unknown, opts?: { jobId?: string }) => {
                if (opts?.jobId?.includes(':')) {
                    throw new Error('Custom Id cannot contain :');
                }
                added.push({ name, opts });
                if (opts?.jobId) {
                    jobs.set(opts.jobId, { state: 'waiting', removed: false });
                }
                return { id: opts?.jobId ?? name } as Job;
            })
        } as unknown as Queue;

        const store = createInMemorySnapshotsDb();
        const config = makeConfig('unused-media-cache-dir');
        const scheduler = new SnapshotsScheduler(queueMock, store.db, config);
        await scheduler.onApplicationBootstrap();

        expect(registered).toHaveLength(5);
        expect(registered.map((r) => r.id)).toEqual([
            SNAPSHOT_JOB_NAMES.REFRESH_GLOBAL_TOP_PLAYS,
            SNAPSHOT_JOB_NAMES.REFRESH_OSEKAI_MEDALS,
            SNAPSHOT_JOB_NAMES.REFRESH_RANKED_MAPPERS,
            SNAPSHOT_JOB_NAMES.REFRESH_POPULAR_BEATMAPSETS,
            SNAPSHOT_JOB_NAMES.CLEANUP_EXPIRED
        ]);

        const byId = new Map(registered.map((r) => [r.id, r]));
        expect(byId.get('refresh-global-top-plays')?.repeat).toEqual({ every: 15 * 60 * 1000 });
        expect(byId.get('refresh-osekai-medals')?.repeat).toEqual({ every: 12 * 60 * 60 * 1000 });
        expect(byId.get('refresh-ranked-mappers')?.repeat).toEqual({
            pattern: '23 8 * * *',
            tz: 'UTC'
        });
        expect(byId.get('refresh-popular-beatmapsets')?.repeat).toEqual({
            pattern: '45 8 * * *',
            tz: 'UTC'
        });
        expect(byId.get('cleanup-expired')?.repeat).toEqual({ every: 60 * 60 * 1000 });

        // Cold DB -> all 4 snapshot warm-up jobs queued with colon-free bootstrap IDs
        expect(added.map((a) => a.name)).toEqual([
            SNAPSHOT_JOB_NAMES.REFRESH_GLOBAL_TOP_PLAYS,
            SNAPSHOT_JOB_NAMES.REFRESH_OSEKAI_MEDALS,
            SNAPSHOT_JOB_NAMES.REFRESH_RANKED_MAPPERS,
            SNAPSHOT_JOB_NAMES.REFRESH_POPULAR_BEATMAPSETS
        ]);
        expect(added.every((a) => a.opts?.jobId?.startsWith('bootstrap-'))).toBe(true);

        // Calling again while jobs are still waiting skips duplicates
        added.length = 0;
        expect(await scheduler.enqueueMissingSnapshots()).toEqual([]);
        expect(added).toHaveLength(0);

        // Once jobs finish and DB has top_plays (all 4 modes) + osekai_medals, only missing ones enqueue
        jobs.clear();
        const now = new Date().toISOString();
        for (const mode of ['osu', 'taiko', 'fruits', 'mania']) {
            store.snapshots.set(`top_plays:2026:${mode}`, {
                kind: 'top_plays',
                year: 2026,
                mode,
                payload: {},
                updated_at: now
            });
        }
        store.snapshots.set('osekai_medals:2026:all', {
            kind: 'osekai_medals',
            year: 2026,
            mode: 'all',
            payload: [],
            updated_at: now
        });
        // Partial popular_mapsets (only osu) still triggers refresh-popular-beatmapsets
        store.snapshots.set('popular_mapsets:2026:osu', {
            kind: 'popular_mapsets',
            year: 2026,
            mode: 'osu',
            payload: {},
            updated_at: now
        });

        const secondQueued = await scheduler.enqueueMissingSnapshots();
        expect(secondQueued).toEqual([
            SNAPSHOT_JOB_NAMES.REFRESH_RANKED_MAPPERS,
            SNAPSHOT_JOB_NAMES.REFRESH_POPULAR_BEATMAPSETS
        ]);
    });

    it('executes refresh-global-top-plays, refresh-osekai-medals, refresh-ranked-mappers & refresh-popular-beatmapsets strictly on lane: background', async () => {
        const cacheDir = await createTempDir();
        const store = createInMemorySnapshotsDb();
        const cacheRedis = new InMemoryRedis();
        const config = makeConfig(cacheDir);
        const globalService = new GlobalService(store.db, cacheRedis.asRedis(), config);
        const refreshAllSpy = vi
            .spyOn(globalService, 'refreshAllTopPlays')
            .mockResolvedValue(undefined);

        const apiCalls: Array<{ path: string; opts: OsuJsonFetchOptions }> = [];
        const osuClient = {
            fetchJson: vi.fn(async <T>(reqPath: string, opts: OsuJsonFetchOptions) => {
                apiCalls.push({ path: reqPath, opts });
                const url = new URL(reqPath, 'https://osu.ppy.sh/api/v2');
                const cursor = url.searchParams.get('cursor_string');
                if (!cursor) {
                    return jsonRes({
                        search: { sort: 'ranked_asc' },
                        cursor_string: 'page2',
                        total: 3,
                        beatmapsets: [
                            {
                                id: 1,
                                user_id: 10,
                                creator: 'HostA',
                                status: 'ranked',
                                ranked_date: '2026-03-01T00:00:00Z',
                                play_count: 5000,
                                genre_id: 5,
                                title: 'Map One',
                                artist: 'Artist One',
                                beatmaps: [{ id: 101, mode: 'osu', playcount: 4000 }]
                            },
                            {
                                id: 2,
                                user_id: 10,
                                creator: 'HostA',
                                status: 'ranked',
                                ranked_date: '2026-04-01T00:00:00Z',
                                play_count: 8000,
                                genre_id: 10,
                                title: 'Map Two',
                                artist: 'Artist Two',
                                beatmaps: [
                                    { id: 201, mode: 'osu', playcount: 7000 },
                                    { id: 202, mode: 'mania', playcount: 1000 }
                                ]
                            }
                        ]
                    }) as OsuJsonResponse<T>;
                }
                return jsonRes({
                    search: { sort: 'ranked_asc' },
                    cursor_string: null,
                    total: 3,
                    beatmapsets: [
                        {
                            id: 3,
                            user_id: 20,
                            creator: 'HostB',
                            status: 'ranked',
                            ranked_date: '2026-05-01T00:00:00Z',
                            play_count: 2000,
                            genre_id: 5,
                            title: 'Map Three',
                            artist: 'Artist Three',
                            beatmaps: [
                                { id: 301, mode: 'taiko', playcount: 2000 },
                                { id: 302, mode: 'fruits', playcount: 500 },
                                { id: 303, mode: 'osu', convert: true, playcount: 9999 }
                            ]
                        }
                    ]
                }) as OsuJsonResponse<T>;
            })
        } as unknown as OsuClientService;

        const processor = new SnapshotsProcessor(
            config,
            store.db,
            cacheRedis.asRedis(),
            osuClient,
            globalService
        );

        // 1. refresh-global-top-plays
        await processor.process({ name: SNAPSHOT_JOB_NAMES.REFRESH_GLOBAL_TOP_PLAYS } as Job);
        expect(refreshAllSpy).toHaveBeenCalledTimes(1);

        // 2. refresh-osekai-medals
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL, init?: RequestInit) => {
                expect(String(input)).toBe('https://osekai.net/medals/api/medals.php');
                expect(init?.redirect).toBe('error');
                return Response.json([
                    {
                        MedalID: 1,
                        Name: 'Osekai Medal',
                        Description: 'Test',
                        Rarity: '0.25',
                        Link: 'https://assets.ppy.sh/medals/web/test.png'
                    }
                ]);
            })
        );
        await processor.process({ name: SNAPSHOT_JOB_NAMES.REFRESH_OSEKAI_MEDALS } as Job);
        expect(store.snapshots.get('osekai_medals:2026:all')).toBeDefined();
        const osekaiRedis = await cacheRedis.get('ext:osekai:medals');
        expect(osekaiRedis).toBeTruthy();

        // 3. refresh-ranked-mappers (strictly lane: 'background')
        await processor.process({ name: SNAPSHOT_JOB_NAMES.REFRESH_RANKED_MAPPERS } as Job);
        expect(apiCalls.length).toBe(2);
        expect(apiCalls.every((c) => c.opts.lane === 'background')).toBe(true);
        const mapperSnap = store.snapshots.get('ranked_mappers:2026:all')?.payload as {
            totalSets: number;
            modes: Record<
                string,
                { totalSets: number; top: Array<{ userId: number; count: number; rank: number }> }
            >;
        };
        expect(mapperSnap.totalSets).toBe(3);
        // Set #3 only has convert osu, NOT native osu -> osu has 2 sets (both by HostA)
        expect(mapperSnap.modes.osu?.totalSets).toBe(2);
        expect(mapperSnap.modes.osu?.top[0]).toMatchObject({ userId: 10, count: 2, rank: 1 });
        expect(mapperSnap.modes.taiko?.totalSets).toBe(1);
        expect(mapperSnap.modes.fruits?.totalSets).toBe(1);
        expect(mapperSnap.modes.mania?.totalSets).toBe(1);

        // 4. refresh-popular-beatmapsets (strictly lane: 'background')
        apiCalls.length = 0;
        await processor.process({ name: SNAPSHOT_JOB_NAMES.REFRESH_POPULAR_BEATMAPSETS } as Job);
        expect(apiCalls.length).toBe(2);
        expect(apiCalls.every((c) => c.opts.lane === 'background')).toBe(true);
        const osuPopular = store.snapshots.get('popular_mapsets:2026:osu')?.payload as {
            popularBeatmapsets: Array<{ id: number; plays: number }>;
        };
        expect(osuPopular.popularBeatmapsets.map((m) => m.id)).toEqual([2, 1]);
        expect(store.snapshots.get('popular_mapsets:2026:taiko')).toBeDefined();
        expect(store.snapshots.get('popular_mapsets:2026:fruits')).toBeDefined();
        expect(store.snapshots.get('popular_mapsets:2026:mania')).toBeDefined();

        // 5. Repeated search cursor throws without overwriting existing snapshot
        const repeatedOsuClient = {
            fetchJson: vi.fn(
                async <T>() =>
                    jsonRes({
                        search: { sort: 'ranked_asc' },
                        cursor_string: 'loop-cursor',
                        beatmapsets: []
                    }) as OsuJsonResponse<T>
            )
        } as unknown as OsuClientService;
        const failProcessor = new SnapshotsProcessor(
            config,
            store.db,
            cacheRedis.asRedis(),
            repeatedOsuClient,
            globalService
        );
        await expect(
            failProcessor.process({ name: SNAPSHOT_JOB_NAMES.REFRESH_RANKED_MAPPERS } as Job)
        ).rejects.toThrow('Repeated search cursor');
        expect(
            (store.snapshots.get('ranked_mappers:2026:all')?.payload as { totalSets: number })
                .totalSets
        ).toBe(3);

        // 6. Unknown job throws UnrecoverableError
        await expect(processor.process({ name: 'unknown-job' } as Job)).rejects.toBeInstanceOf(
            UnrecoverableError
        );
    });

    it('cleanup-expired deletes expired PG cache rows and prunes MEDIA_CACHE_DIR files older than 7 days while keeping fresh entries', async () => {
        const cacheDir = await createTempDir();
        const store = createInMemorySnapshotsDb();
        const cacheRedis = new InMemoryRedis();
        const config = makeConfig(cacheDir);
        const globalService = new GlobalService(store.db, cacheRedis.asRedis(), config);
        const osuClient = { fetchJson: vi.fn() } as unknown as OsuClientService;

        // Seed 1 expired + 1 fresh row per table
        const past = '2026-11-01T00:00:00.000Z';
        const future = '2026-12-30T00:00:00.000Z';
        store.wrappedReviews.set('expired', { id: 'expired', expires_at: past });
        store.wrappedReviews.set('fresh', { id: 'fresh', expires_at: future });
        store.beatmapsetCache.set('expired', { id: 'expired', expires_at: past });
        store.beatmapsetCache.set('fresh', { id: 'fresh', expires_at: future });
        store.beatmapOwnersCache.set('expired', { id: 'expired', expires_at: past });
        store.beatmapOwnersCache.set('fresh', { id: 'fresh', expires_at: future });
        store.beatmapAttributesCache.set('expired', { id: 'expired', expires_at: past });
        store.beatmapAttributesCache.set('fresh', { id: 'fresh', expires_at: future });

        // Seed 1 stale (>7d) and 1 fresh (<7d) file in MEDIA_CACHE_DIR
        const staleFile = path.join(cacheDir, 'stale.bin');
        const freshFile = path.join(cacheDir, 'fresh.bin');
        await fs.writeFile(staleFile, Buffer.from([1, 2]));
        await fs.writeFile(freshFile, Buffer.from([3, 4]));
        const eightDaysAgo = new Date(Date.now() - 8 * 24 * 3600 * 1000);
        const oneDayAgo = new Date(Date.now() - 1 * 24 * 3600 * 1000);
        await fs.utimes(staleFile, eightDaysAgo, eightDaysAgo);
        await fs.utimes(freshFile, oneDayAgo, oneDayAgo);

        const processor = new SnapshotsProcessor(
            config,
            store.db,
            cacheRedis.asRedis(),
            osuClient,
            globalService
        );
        const result = await processor.process({ name: SNAPSHOT_JOB_NAMES.CLEANUP_EXPIRED } as Job);
        expect(result).toEqual({
            deletedReviews: 1,
            deletedBeatmapsets: 1,
            deletedOwners: 1,
            deletedAttributes: 1,
            prunedMediaFiles: 1
        });

        expect([...store.wrappedReviews.keys()]).toEqual(['fresh']);
        expect([...store.beatmapsetCache.keys()]).toEqual(['fresh']);
        expect([...store.beatmapOwnersCache.keys()]).toEqual(['fresh']);
        expect([...store.beatmapAttributesCache.keys()]).toEqual(['fresh']);

        const remainingFiles = await fs.readdir(cacheDir);
        expect(remainingFiles).toEqual(['fresh.bin']);
    });

    it('wires GlobalModule and SnapshotsModule into WorkerModule and resolves via NestJS DI', async () => {
        vi.useRealTimers();
        const workerImports = Reflect.getMetadata('imports', WorkerModule) as unknown[];
        expect(workerImports).toContain(GlobalModule);
        expect(workerImports).toContain(SnapshotsModule);
        expect(WRAPPED_SNAPSHOTS_QUEUE).toBe('wrapped-snapshots');

        const { getQueueToken } = await import('@nestjs/bullmq');
        const diQueue = {
            upsertJobScheduler: vi.fn(async () => ({ id: 'ok' })),
            getJob: vi.fn(async () => undefined),
            add: vi.fn(async () => ({ id: 'ok' }))
        };

        @Module({
            imports: [
                EnvModule,
                DrizzleModule,
                RedisModule,
                OsuApiModule,
                AuthModule,
                AdminModule,
                GlobalModule
            ],
            providers: [
                { provide: getQueueToken(WRAPPED_SNAPSHOTS_QUEUE), useValue: diQueue },
                SnapshotsScheduler,
                SnapshotsProcessor
            ]
        })
        class SnapshotsDiTestModule {}

        const diApp = await NestFactory.createApplicationContext(SnapshotsDiTestModule, {
            logger: false
        });
        try {
            expect(diApp.get(GlobalService)).toBeInstanceOf(GlobalService);
            expect(diApp.get(SnapshotsScheduler)).toBeInstanceOf(SnapshotsScheduler);
            expect(diApp.get(SnapshotsProcessor)).toBeInstanceOf(SnapshotsProcessor);
            expect(diQueue.upsertJobScheduler).toHaveBeenCalledTimes(5);
        } finally {
            await diApp.close();
        }
    });
});
