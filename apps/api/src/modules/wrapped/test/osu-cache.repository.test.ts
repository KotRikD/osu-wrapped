import { Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { type AppConfig, createDefaultAppConfig } from '../../../common/env/config.js';
import { InMemoryRedis } from '../../osu-api/test/in-memory-redis.js';
import {
    type CachedBeatmapset,
    OsuCacheRepository,
    formatAttributeLookupKey
} from '../cache/osu-cache.repository.js';
import {
    type StoredWrappedReview,
    WrappedReviewRepository
} from '../queue/wrapped-review.repository.js';
import { WRAP_SCHEMA_VERSION } from '../wrapped.constants.js';
import { createInMemoryWrappedDb } from './in-memory-wrapped-db.js';

function createConfig(overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        ...createDefaultAppConfig(),
        wrappedYear: 2026,
        attrCacheVersion: 'v1',
        wrapCacheTtlHours: 24,
        ...overrides
    };
}

function makeReview(userId = 42, essentialsOnly = false): WrappedReview {
    return {
        year: 2026,
        mode: 'osu',
        generatedAt: new Date('2026-12-01T00:00:00.000Z').toISOString(),
        schemaVersion: WRAP_SCHEMA_VERSION,
        essentialsOnly,
        user: { id: userId, username: `User${userId}` },
        months: Array.from({ length: 12 }, (_, month) => ({ month, count: 0, available: false })),
        playcount: 100,
        replayViews: 10,
        medals: 1,
        accuracy: 98.5,
        combo: 500,
        comboScoreId: null,
        comboScore: null,
        favoriteMod: { mods: ['HR'], count: 1, total: 1 },
        modUsage: [],
        club: null,
        top: [],
        mappers: [],
        artists: [],
        uniqueCounts: { mappers: 1, artists: 1, beatmaps: 1, mapsets: 1 },
        skillsets: {
            status: essentialsOnly ? 'skipped' : 'ready',
            total: 1,
            checked: essentialsOnly ? 0 : 1,
            tagged: 0,
            rows: []
        },
        beatmapAverages: {
            total: 1,
            mode: 'osu',
            metrics: {
                stars: { base: { value: 5.5, count: 1 } },
                ar: { base: { value: 9, count: 1 } },
                hp: { base: { value: 5, count: 1 } },
                bpm: { base: { value: 180, count: 1 } },
                od: { base: { value: 8, count: 1 } },
                length: { base: { value: 120, count: 1 } },
                cs: { base: { value: 4, count: 1 } }
            }
        },
        favoriteScoreMaps: { mappers: [], artists: [] },
        sampleCount: 1,
        passedCount: 1,
        coverage: 'test'
    };
}

describe('OsuCacheRepository & WrappedReviewRepository', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('caches beatmapsets in Redis (6h) and PG (7d ok / 6h not_found), backfilling Redis on PG hits', async () => {
        const store = createInMemoryWrappedDb();
        const redis = new InMemoryRedis();
        const repo = new OsuCacheRepository(store.db, redis.asRedis(), createConfig());

        const okEntry: CachedBeatmapset = {
            beatmapsetId: 100,
            status: 'ok',
            rankedDate: '2026-05-01T00:00:00.000Z',
            tagsByDifficulty: { '1001:osu': ['skillset/jumps', 'skillset/streams'] }
        };
        const missingEntry: CachedBeatmapset = {
            beatmapsetId: 200,
            status: 'not_found',
            rankedDate: null,
            tagsByDifficulty: {}
        };

        await repo.putBeatmapset(okEntry);
        await repo.putBeatmapset(missingEntry);

        expect(await redis.get('osu:bms:100')).toBeTruthy();
        expect(await redis.get('osu:bms:200')).toBeTruthy();
        expect(store.beatmapsets.get(100)?.status).toBe('ok');
        expect(store.beatmapsets.get(200)?.status).toBe('not_found');

        // Hit Redis with 0 PG queries
        const beforeSelects = store.queries.length;
        const firstRead = await repo.getBeatmapsets([100, 200, 999]);
        expect(firstRead.get(100)).toEqual(okEntry);
        expect(firstRead.get(200)).toEqual(missingEntry);
        expect(firstRead.has(999)).toBe(false);
        expect(store.queries.filter((q) => q.text.toLowerCase().startsWith('select'))).toHaveLength(
            1
        ); // only 999 queried PG

        // Advance 6h + 1s: Redis expires and not_found PG expires, while ok PG entry remains valid up to 7d and backfills Redis
        await vi.advanceTimersByTimeAsync(6 * 3600 * 1000 + 1000);
        const afterSixHours = await repo.getBeatmapsets([100, 200]);
        expect(afterSixHours.get(100)).toEqual(okEntry);
        expect(afterSixHours.has(200)).toBe(false);
        expect(await redis.get('osu:bms:100')).toBeTruthy();
        expect(store.queries.length).toBeGreaterThan(beforeSelects);

        // Advance past 7 days: ok PG entry also expires
        await vi.advanceTimersByTimeAsync(7 * 24 * 3600 * 1000);
        const afterSevenDays = await repo.getBeatmapsets([100]);
        expect(afterSevenDays.size).toBe(0);
    });

    it('caches beatmapset ranked dates (including explicit null) in Redis without polluting PG osu_beatmapset_cache', async () => {
        const store = createInMemoryWrappedDb();
        const redis = new InMemoryRedis();
        const repo = new OsuCacheRepository(store.db, redis.asRedis(), createConfig());

        await repo.putBeatmapsetRankedDates(
            new Map([
                [301, '2026-03-15T00:00:00.000Z'],
                [302, null]
            ])
        );

        const dates = await repo.getBeatmapsetRankedDates([301, 302, 303]);
        expect(dates.get(301)).toBe('2026-03-15T00:00:00.000Z');
        expect(dates.has(302)).toBe(true);
        expect(dates.get(302)).toBeNull();
        expect(dates.has(303)).toBe(false);
        expect(store.beatmapsets.size).toBe(0);
        expect((await repo.getBeatmapsets([301, 302])).size).toBe(0);

        await vi.advanceTimersByTimeAsync(6 * 3600 * 1000 + 1000);
        expect((await repo.getBeatmapsetRankedDates([301, 302])).size).toBe(0);
    });

    it('batches beatmap owners in Redis (6h) and PG (14d) and supports partial Redis/PG splits', async () => {
        const store = createInMemoryWrappedDb();
        const redis = new InMemoryRedis();
        const repo = new OsuCacheRepository(store.db, redis.asRedis(), createConfig());

        const batch = new Map([
            [11, [{ id: 1, username: 'MapperA' }]],
            [
                12,
                [
                    { id: 2, username: 'MapperB' },
                    { id: 3, username: 'MapperC' }
                ]
            ]
        ]);
        await repo.putBeatmapOwners(batch);

        // Delete 12 from Redis so 11 hits Redis and 12 falls back to PG
        await redis.del('osu:bm_owners:12');
        const result = await repo.getBeatmapOwners([11, 12, 13]);
        expect(result.get(11)).toEqual([{ id: 1, username: 'MapperA' }]);
        expect(result.get(12)).toEqual([
            { id: 2, username: 'MapperB' },
            { id: 3, username: 'MapperC' }
        ]);
        expect(result.has(13)).toBe(false);
        expect(await redis.get('osu:bm_owners:12')).toBeTruthy();

        // Advance 14d + 1s -> PG owners expire
        await vi.advanceTimersByTimeAsync(14 * 24 * 3600 * 1000 + 1000);
        expect((await repo.getBeatmapOwners([11, 12])).size).toBe(0);
    });

    it('stores attributes versioned by attrCacheVersion (12h Redis / 30d PG) including unsupported entries', async () => {
        const store = createInMemoryWrappedDb();
        const redis = new InMemoryRedis();
        const repoV1 = new OsuCacheRepository(
            store.db,
            redis.asRedis(),
            createConfig({ attrCacheVersion: 'v1' })
        );
        const repoV2 = new OsuCacheRepository(
            store.db,
            redis.asRedis(),
            createConfig({ attrCacheVersion: 'v2' })
        );

        const keyOk = { beatmapId: 501, mode: 'osu' as const, modsKey: '[{"acronym":"HR"}]' };
        const keyUnsupported = {
            beatmapId: 502,
            mode: 'osu' as const,
            modsKey: '[{"acronym":"DA"}]'
        };

        await repoV1.putAttribute(keyOk, {
            unsupported: false,
            attributes: { star_rating: 6.75, approach_rate: 10, overall_difficulty: 9.8 }
        });
        await repoV1.putAttribute(keyUnsupported, { unsupported: true, attributes: null });

        expect(await redis.get(`osu:bm_attr:v1:501:osu:${keyOk.modsKey}`)).toBeTruthy();

        const v1Read = await repoV1.getAttributes([keyOk, keyUnsupported]);
        expect(v1Read.get(formatAttributeLookupKey(keyOk))).toEqual({
            unsupported: false,
            attributes: { star_rating: 6.75, approach_rate: 10, overall_difficulty: 9.8 }
        });
        expect(v1Read.get(formatAttributeLookupKey(keyUnsupported))).toEqual({
            unsupported: true,
            attributes: null
        });

        // Different ATTR_CACHE_VERSION does not collide
        expect((await repoV2.getAttributes([keyOk])).size).toBe(0);

        // Advance 12h+1s -> Redis expires, PG still serves up to 30d
        await vi.advanceTimersByTimeAsync(12 * 3600 * 1000 + 1000);
        const pgFallback = await repoV1.getAttributes([keyOk]);
        expect(pgFallback.get(formatAttributeLookupKey(keyOk))?.attributes?.star_rating).toBe(6.75);

        // Advance 30d -> PG expires
        await vi.advanceTimersByTimeAsync(30 * 24 * 3600 * 1000);
        expect((await repoV1.getAttributes([keyOk])).size).toBe(0);
    });

    it('caches short-lived user core (5m) and mapping catalogue (15m) in Redis only', async () => {
        const store = createInMemoryWrappedDb();
        const redis = new InMemoryRedis();
        const repo = new OsuCacheRepository(store.db, redis.asRedis(), createConfig());

        await repo.putUserCore(77, 'osu', {
            user: { id: 77, username: 'Tester' },
            best: []
        });
        await repo.putUserMapping(77, {
            status: 'ready',
            genreCount: 2,
            created: 4,
            totalPlays: 5000,
            ranked: 1,
            mostPopular: null
        });

        expect((await repo.getUserCore(77, 'osu'))?.user.username).toBe('Tester');
        expect((await repo.getUserMapping(77))?.status).toBe('ready');

        await vi.advanceTimersByTimeAsync(5 * 60 * 1000 + 1);
        expect(await repo.getUserCore(77, 'osu')).toBeNull();
        expect((await repo.getUserMapping(77))?.status).toBe('ready');

        await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
        expect(await repo.getUserMapping(77)).toBeNull();
        expect(store.queries).toHaveLength(0);
    });

    it('WrappedReviewRepository caches 1h in Redis, falls back to PG, strips upgradeScores from payload, and invalidates both tiers', async () => {
        const store = createInMemoryWrappedDb();
        const redis = new InMemoryRedis();
        const repo = new WrappedReviewRepository(store.db, redis.asRedis(), createConfig());

        const now = new Date();
        const row: StoredWrappedReview = {
            year: 2026,
            userId: 42,
            mode: 'osu',
            schemaVersion: WRAP_SCHEMA_VERSION,
            essentialsOnly: true,
            payload: makeReview(42, true),
            upgradeScores: [{ id: 1001, mods: ['HR'], beatmap_id: 99 }],
            generatedAt: now,
            expiresAt: new Date(now.getTime() + 24 * 3600 * 1000),
            updatedAt: now
        };
        await repo.save(row);

        const cachedJson = await redis.get('wrap:result:2026:42:osu');
        expect(cachedJson).toBeTruthy();
        expect('upgradeScores' in JSON.parse(cachedJson!).payload).toBe(false);

        // Redis hit skips PG
        const queriesBefore = store.queries.length;
        const fromRedis = await repo.find(2026, 42, 'osu');
        expect(fromRedis?.essentialsOnly).toBe(true);
        expect(fromRedis?.upgradeScores).toEqual([{ id: 1001, mods: ['HR'], beatmap_id: 99 }]);
        expect(store.queries.length).toBe(queriesBefore);

        // Redis miss falls back to PG and repopulates Redis
        await redis.del('wrap:result:2026:42:osu');
        const fromPg = await repo.find(2026, 42, 'osu');
        expect(fromPg?.userId).toBe(42);
        expect(await redis.get('wrap:result:2026:42:osu')).toBeTruthy();

        // Invalidate deletes from both PG and Redis
        await repo.invalidate(2026, 42, 'osu');
        expect(await redis.get('wrap:result:2026:42:osu')).toBeNull();
        expect(await repo.find(2026, 42, 'osu')).toBeNull();
    });

    it('Review Focus #5: fast-skips disconnected Redis and falls back cleanly to PG without throwing when REDIS_CACHE_CLIENT fails', async () => {
        const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
        const store = createInMemoryWrappedDb();
        const brokenRedis = {
            status: 'ready',
            connect: vi.fn(async () => {
                throw new Error('ECONNREFUSED');
            }),
            get: vi.fn(async () => {
                throw new Error('Redis read failed');
            }),
            set: vi.fn(async () => {
                throw new Error('Redis write failed');
            }),
            del: vi.fn(async () => {
                throw new Error('Redis del failed');
            })
        } as unknown as Redis;

        const cacheRepo = new OsuCacheRepository(store.db, brokenRedis, createConfig());
        const reviewRepo = new WrappedReviewRepository(store.db, brokenRedis, createConfig());

        await cacheRepo.putBeatmapset({
            beatmapsetId: 333,
            status: 'ok',
            rankedDate: '2026-02-01T00:00:00.000Z',
            tagsByDifficulty: { '3331:osu': ['skillset/aim'] }
        });
        await cacheRepo.putBeatmapOwners(new Map([[3331, [{ id: 8, username: 'Mapper8' }]]]));
        await cacheRepo.putAttribute(
            { beatmapId: 3331, mode: 'osu', modsKey: '[{"acronym":"DT"}]' },
            { unsupported: false, attributes: { star_rating: 7.1 } }
        );
        await cacheRepo.putUserCore(42, 'osu', { user: { id: 42, username: 'U42' }, best: [] });
        await cacheRepo.putUserMapping(42, {
            status: 'ready',
            genreCount: 1,
            created: 1,
            totalPlays: 100,
            ranked: 1,
            mostPopular: null
        });

        expect((await cacheRepo.getBeatmapsets([333])).get(333)?.status).toBe('ok');
        expect((await cacheRepo.getBeatmapOwners([3331])).get(3331)?.[0]?.username).toBe('Mapper8');
        expect(
            (
                await cacheRepo.getAttributes([
                    { beatmapId: 3331, mode: 'osu', modsKey: '[{"acronym":"DT"}]' }
                ])
            ).size
        ).toBe(1);
        expect(await cacheRepo.getUserCore(42, 'osu')).toBeNull();
        expect(await cacheRepo.getUserMapping(42)).toBeNull();

        const now = new Date();
        await reviewRepo.save({
            year: 2026,
            userId: 44,
            mode: 'osu',
            schemaVersion: WRAP_SCHEMA_VERSION,
            essentialsOnly: false,
            payload: makeReview(44, false),
            upgradeScores: null,
            generatedAt: now,
            expiresAt: new Date(now.getTime() + 3600 * 1000),
            updatedAt: now
        });
        expect((await reviewRepo.find(2026, 44, 'osu'))?.userId).toBe(44);
        await reviewRepo.invalidate(2026, 44, 'osu');
        expect(await reviewRepo.find(2026, 44, 'osu')).toBeNull();

        // Disconnected status ('end') fast-skips without even invoking get/set/del
        const disconnectedRedis = {
            status: 'end',
            connect: vi.fn(),
            get: vi.fn(),
            set: vi.fn(),
            del: vi.fn()
        } as unknown as Redis;
        const disconnectedReviewRepo = new WrappedReviewRepository(
            store.db,
            disconnectedRedis,
            createConfig()
        );
        await disconnectedReviewRepo.save({
            year: 2026,
            userId: 55,
            mode: 'osu',
            schemaVersion: WRAP_SCHEMA_VERSION,
            essentialsOnly: false,
            payload: makeReview(55, false),
            upgradeScores: null,
            generatedAt: now,
            expiresAt: new Date(now.getTime() + 3600 * 1000),
            updatedAt: now
        });
        expect((await disconnectedReviewRepo.find(2026, 55, 'osu'))?.userId).toBe(55);
        await disconnectedReviewRepo.invalidate(2026, 55, 'osu');
        expect(await disconnectedReviewRepo.find(2026, 55, 'osu')).toBeNull();
        expect(disconnectedRedis.get as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
        expect(disconnectedRedis.set as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
        expect(disconnectedRedis.del as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();

        // Outage warnings were logged quietly (once per repository outage, not per item)
        expect(warnSpy.mock.calls.length).toBeLessThanOrEqual(2);
    });
});
