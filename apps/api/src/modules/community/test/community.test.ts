import { type NodePgClient, drizzle } from 'drizzle-orm/node-postgres';
import type { Response } from 'express';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameMode, WrappedReview } from '@osu-wrapped/contracts';
import { DEFAULT_SITE_SETTINGS_MESSAGE, type DrizzleDb, schema } from '@osu-wrapped/db';
import {
    CLUBS,
    CLUB_ORDER,
    CLUB_RULES_VERSION,
    MAPPING_CLUBS,
    MAPPING_CLUB_RULES_VERSION
} from '@osu-wrapped/domain';
import { type AppConfig, createDefaultAppConfig } from '../../../common/env/config.js';
import type { SiteSettingsService } from '../../admin/site-settings.service.js';
import { InMemoryRedis } from '../../osu-api/test/in-memory-redis.js';
import { CommunityController } from '../community.controller.js';
import { CommunityService } from '../community.service.js';

const TRACKING_SECRET = 'community-test-tracking-secret-32-chars-min';

interface ClubRow {
    participant_hash: string;
    year: number;
    mode: GameMode;
    club_id: string;
    rules_version: string;
    updated_at: string;
}

interface MappingRow {
    participant_hash: string;
    year: number;
    club_id: string;
    rules_version: string;
    updated_at: string;
}

interface GenEventRow {
    year: number;
    participant_hash: string;
    mode: GameMode;
}

function createInMemoryCommunityDb() {
    const clubRows = new Map<string, ClubRow>();
    const mappingRows = new Map<string, MappingRow>();
    const genEvents = new Map<string, GenEventRow>();
    const queries: Array<{ text: string; params: unknown[] }> = [];
    let shouldFail = false;

    const handleClubQuery = (lower: string, params: unknown[]) => {
        if (lower.startsWith('insert')) {
            const [participantHash, year, mode, clubId, rulesVersion, updatedAt] = params as [
                string,
                number,
                GameMode,
                string,
                string,
                string
            ];
            const pk = `${participantHash}:${year}:${mode}`;
            const existing = clubRows.get(pk);
            const shouldUpdate =
                !existing ||
                (lower.includes('do update') &&
                    (existing.club_id !== clubId ||
                        existing.rules_version !== rulesVersion ||
                        Date.parse(existing.updated_at) < Date.now() - 24 * 60 * 60 * 1000));
            if (shouldUpdate) {
                clubRows.set(pk, {
                    participant_hash: participantHash,
                    year,
                    mode,
                    club_id: clubId,
                    rules_version: rulesVersion,
                    updated_at: updatedAt
                });
            }
            return { rows: [], rowCount: 1 };
        }
        const [year, mode, rulesVersion] = params as [number, GameMode, string];
        const counts = new Map<string, number>();
        for (const row of clubRows.values()) {
            if (row.year === year && row.mode === mode && row.rules_version === rulesVersion) {
                counts.set(row.club_id, (counts.get(row.club_id) ?? 0) + 1);
            }
        }
        return { rows: [...counts.entries()], rowCount: counts.size };
    };

    const handleMappingQuery = (lower: string, params: unknown[]) => {
        if (lower.startsWith('insert')) {
            const [participantHash, year, clubId, rulesVersion, updatedAt] = params as [
                string,
                number,
                string,
                string,
                string
            ];
            const pk = `${participantHash}:${year}`;
            if (!mappingRows.has(pk) || lower.includes('do update')) {
                mappingRows.set(pk, {
                    participant_hash: participantHash,
                    year,
                    club_id: clubId,
                    rules_version: rulesVersion,
                    updated_at: updatedAt
                });
            }
            return { rows: [], rowCount: 1 };
        }
        const [year, rulesVersion] = params as [number, string];
        const counts = new Map<string, number>();
        for (const row of mappingRows.values()) {
            if (row.year === year && row.rules_version === rulesVersion) {
                counts.set(row.club_id, (counts.get(row.club_id) ?? 0) + 1);
            }
        }
        return { rows: [...counts.entries()], rowCount: counts.size };
    };

    const handleGenEventQuery = (lower: string, params: unknown[]) => {
        if (lower.startsWith('insert')) {
            const [year, participantHash, mode] = params as [number, string, GameMode];
            const pk = `${year}:${participantHash}:${mode}`;
            if (!genEvents.has(pk)) {
                genEvents.set(pk, { year, participant_hash: participantHash, mode });
            }
            return { rows: [], rowCount: 1 };
        }
        const [year] = params as [number];
        let count = 0;
        for (const row of genEvents.values()) {
            if (row.year === year) {
                count++;
            }
        }
        return { rows: [[count]], rowCount: 1 };
    };

    const pool = {
        async query(queryConfig: { text: string }, params: unknown[] = []) {
            const sqlText = queryConfig.text;
            queries.push({ text: sqlText, params });
            if (shouldFail) {
                throw new Error('PG connection error with secret=postgres://should-not-leak');
            }
            const lower = sqlText.toLowerCase();
            if (lower.includes('"club_assignments"')) {
                return handleClubQuery(lower, params);
            }
            if (lower.includes('"mapping_club_assignments"')) {
                return handleMappingQuery(lower, params);
            }
            if (lower.includes('"wrapped_generation_events"')) {
                return handleGenEventQuery(lower, params);
            }
            throw new Error(`Unexpected SQL in community test mock: ${sqlText}`);
        }
    } as unknown as NodePgClient;

    const db: DrizzleDb = drizzle(pool, { schema });
    return {
        db,
        clubRows,
        mappingRows,
        genEvents,
        queries,
        setFail: (fail: boolean) => {
            shouldFail = fail;
        }
    };
}

function createConfig(overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        ...createDefaultAppConfig(),
        wrappedYear: 2026,
        clubTrackingSecret: TRACKING_SECRET,
        ...overrides
    };
}

function makeReview(overrides: Partial<WrappedReview> = {}): WrappedReview {
    return {
        year: 2026,
        mode: 'osu',
        generatedAt: '2026-12-01T00:00:00.000Z',
        user: { id: 987654, username: 'Player' },
        months: [],
        playcount: 100,
        replayViews: 0,
        medals: 0,
        accuracy: 98,
        combo: 500,
        comboScoreId: null,
        comboScore: null,
        favoriteMod: null,
        modUsage: [],
        club: {
            id: 'hardmode',
            baseStrength: 80,
            evidenceCount: 20,
            evidenceWeight: 1,
            strength: 80,
            reason: 'HR plays',
            support: 1,
            total: 20,
            provisional: false,
            sampleNote: null,
            secondary: null,
            matches: []
        },
        top: [],
        mappers: [],
        artists: [],
        uniqueCounts: { mappers: 1, artists: 1, beatmaps: 1, mapsets: 1 },
        skillsets: { status: 'ready', total: 1, checked: 1, tagged: 1, rows: [] },
        beatmapAverages: {
            total: 1,
            mode: 'osu',
            metrics: {
                stars: { base: { value: 5, count: 1 } },
                ar: { base: { value: 9, count: 1 } },
                hp: { base: { value: 5, count: 1 } },
                bpm: { base: { value: 180, count: 1 } },
                od: { base: { value: 8, count: 1 } },
                length: { base: { value: 120, count: 1 } },
                cs: { base: { value: 4, count: 1 } }
            }
        },
        favoriteScoreMaps: { mappers: [], artists: [] },
        sampleCount: 20,
        passedCount: 20,
        coverage: '100%',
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

describe('CommunityModule', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('CommunityService playstyle & mapping clubs', () => {
        it('stores only HMAC-SHA256 pseudonymous keys (never raw userId), skips demos/invalid reviews, and covers all 27 clubs', async () => {
            const store = createInMemoryCommunityDb();
            const redis = new InMemoryRedis();
            const service = new CommunityService(store.db, redis.asRedis(), createConfig());

            // Skips demo reviews, missing club, invalid userId, non-wrappedYear
            expect(await service.recordPlaystyleClub(makeReview({ demo: true }))).toBeNull();
            expect(await service.recordPlaystyleClub(makeReview({ club: null }))).toBeNull();
            expect(
                await service.recordPlaystyleClub(makeReview({ user: { id: 0, username: 'Bad' } }))
            ).toBeNull();
            expect(await service.recordPlaystyleClub(makeReview({ year: 2025 }))).toBeNull();
            expect(store.queries).toHaveLength(0);

            // Weak/missing CLUB_TRACKING_SECRET returns null without querying DB
            const weakService = new CommunityService(
                store.db,
                redis.asRedis(),
                createConfig({ clubTrackingSecret: 'short' })
            );
            expect(await weakService.recordPlaystyleClub(makeReview())).toBeNull();
            expect(store.queries).toHaveLength(0);

            // Records all 27 clubs cleanly under 64-char hex HMAC hash (never raw userId)
            expect(CLUB_ORDER).toHaveLength(27);
            let idx = 1000;
            for (const clubId of CLUB_ORDER) {
                idx++;
                const stats = await service.recordPlaystyleClub(
                    makeReview({
                        user: { id: idx, username: `User${idx}` },
                        club: { ...makeReview().club!, id: clubId }
                    })
                );
                expect(stats?.status).toBe('ready');
            }
            expect(store.clubRows.size).toBe(27);
            for (const row of store.clubRows.values()) {
                expect(row.participant_hash).toMatch(/^[a-f0-9]{64}$/);
                expect(row.rules_version).toBe(CLUB_RULES_VERSION);
                expect(Object.hasOwn(CLUBS, row.club_id)).toBe(true);
            }
            const serializedWrites = JSON.stringify(store.queries);
            expect(serializedWrites).not.toContain('1001');
            expect(serializedWrites).not.toContain(TRACKING_SECRET);
        });

        it('caches playstyle and mapping counts in REDIS_CACHE_CLIENT for 60s and falls back to PG when cache Redis throws', async () => {
            const store = createInMemoryCommunityDb();
            const redis = new InMemoryRedis();
            const service = new CommunityService(store.db, redis.asRedis(), createConfig());

            const empty = await service.readPlaystyleCounts(2026, 'osu');
            expect(empty).toEqual({ status: 'collecting', minimum: 1 });

            // Advance 61s so collecting cache expires
            vi.advanceTimersByTime(61_000);

            await service.recordPlaystyleClub(makeReview({ user: { id: 10, username: 'U10' } }));
            const selectQueriesAfterFirst = store.queries.filter((q) =>
                q.text.toLowerCase().startsWith('select')
            ).length;

            // Second read within 60s hits Redis cache -> no extra PG SELECT
            const second = await service.readPlaystyleCounts(2026, 'osu');
            expect(second.status).toBe('ready');
            if (second.status === 'ready') {
                expect(second.total).toBe(1);
                expect(second.clubs).toHaveLength(27);
                expect(second.clubs.find((c) => c.id === 'hardmode')?.percentage).toBe(100);
            }
            expect(
                store.queries.filter((q) => q.text.toLowerCase().startsWith('select')).length
            ).toBe(selectQueriesAfterFirst);

            // Cache expires after 60s -> re-queries PG
            vi.advanceTimersByTime(60_001);
            await service.readPlaystyleCounts(2026, 'osu');
            expect(
                store.queries.filter((q) => q.text.toLowerCase().startsWith('select')).length
            ).toBe(selectQueriesAfterFirst + 1);

            // Graceful fallback to PG when cache Redis throws on connect/get/set
            const brokenRedis = {
                status: 'wait',
                connect: vi.fn(async () => {
                    throw new Error('Redis cache offline');
                }),
                get: vi.fn(async () => {
                    throw new Error('Redis get failed');
                }),
                set: vi.fn(async () => {
                    throw new Error('Redis set failed');
                })
            } as unknown as Redis;
            const fallbackService = new CommunityService(store.db, brokenRedis, createConfig());
            const pgResult = await fallbackService.readPlaystyleCounts(2026, 'osu');
            expect(pgResult.status).toBe('ready');

            // PG error returns { status: 'unavailable' } without throwing
            store.setFail(true);
            await expect(fallbackService.readPlaystyleCounts(2026, 'osu')).resolves.toEqual({
                status: 'unavailable'
            });
        });

        it('records and reads mapping club assignments (6 clubs, mapping-2026-v1) and skips demos/zero-created', async () => {
            const store = createInMemoryCommunityDb();
            const redis = new InMemoryRedis();
            const service = new CommunityService(store.db, redis.asRedis(), createConfig());

            expect(
                await service.recordMappingClub(
                    makeReview({
                        demo: true,
                        mapping: {
                            status: 'ready',
                            genreCount: 1,
                            created: 2,
                            totalPlays: 50,
                            ranked: 0,
                            mostPopular: null
                        }
                    })
                )
            ).toBeNull();
            expect(
                await service.recordMappingClub(
                    makeReview({
                        mapping: {
                            status: 'ready',
                            genreCount: 0,
                            created: 0,
                            totalPlays: 0,
                            ranked: 0,
                            mostPopular: null
                        }
                    })
                )
            ).toBeNull();

            const stats = await service.recordMappingClub(
                makeReview({
                    user: { id: 555, username: 'Mapper' },
                    mapping: {
                        status: 'ready',
                        genreCount: 2,
                        created: 12,
                        totalPlays: 200_000,
                        ranked: 3,
                        mostPopular: null
                    }
                })
            );
            expect(stats?.status).toBe('ready');
            if (stats?.status === 'ready') {
                expect(stats.mode).toBe('all');
                expect(stats.rulesVersion).toBe(MAPPING_CLUB_RULES_VERSION);
                expect(stats.clubs).toHaveLength(MAPPING_CLUBS.length);
                expect(stats.clubs).toHaveLength(6);
                expect(stats.clubs.find((c) => c.id === 'soundtrack')?.count).toBe(1);
            }
            const storedRow = [...store.mappingRows.values()][0]!;
            expect(storedRow.participant_hash).toMatch(/^[a-f0-9]{64}$/);
            expect(JSON.stringify(store.queries)).not.toContain('555');
        });
    });

    describe('Generation events & GET /wrapped/count', () => {
        it('records generation events idempotently with ON CONFLICT DO NOTHING so refresh never double-counts', async () => {
            const store = createInMemoryCommunityDb();
            const redis = new InMemoryRedis();
            const service = new CommunityService(store.db, redis.asRedis(), createConfig());

            await service.recordGenerationEvent(2026, 77777, 'osu');
            await service.recordGenerationEvent(2026, 77777, 'osu');
            expect(await service.getGeneratedCount(2026)).toBe(1);

            const insertQuery = store.queries.find(
                (q) =>
                    q.text.toLowerCase().includes('"wrapped_generation_events"') &&
                    q.text.toLowerCase().startsWith('insert')
            );
            expect(insertQuery?.text.toLowerCase()).toContain('on conflict');
            expect(insertQuery?.text.toLowerCase()).toContain('do nothing');
            expect(JSON.stringify(insertQuery?.params)).not.toContain('77777');

            // Different mode for same user increments count separately
            await service.recordGenerationEvent(2026, 77777, 'mania');
            expect(await service.getGeneratedCount(2026)).toBe(2);
        });

        it('GET /wrapped/count returns PublicCountResponse with cache headers and falls back to count: null on DB error', async () => {
            const store = createInMemoryCommunityDb();
            const redis = new InMemoryRedis();
            const service = new CommunityService(store.db, redis.asRedis(), createConfig());

            await service.recordGenerationEvent(2026, 100, 'osu');

            const siteSettingsService = {
                getStatus: vi.fn(async () => ({
                    generationPaused: false,
                    maintenance: false,
                    seasonClosed: false,
                    noticeEnabled: true,
                    message: 'Welcome!',
                    siteSettingsAt: 123456
                })),
                publicProjection: vi.fn((s) => ({
                    maintenance: s.maintenance,
                    seasonClosed: s.seasonClosed,
                    generationPaused: s.generationPaused,
                    siteSettingsAt: s.siteSettingsAt,
                    notice: s.noticeEnabled ? s.message : ''
                }))
            } as unknown as SiteSettingsService;

            const controller = new CommunityController(service, siteSettingsService);

            const okRes = createMockResponse();
            const okBody = await controller.getCount(okRes.res);
            expect(okBody).toEqual({
                count: 1,
                maintenance: false,
                seasonClosed: false,
                generationPaused: false,
                siteSettingsAt: 123456,
                notice: 'Welcome!'
            });
            expect(okRes.headers['Cache-Control']).toBe(
                'public, max-age=30, stale-while-revalidate=30'
            );

            store.setFail(true);
            const failRes = createMockResponse();
            const failBody = await controller.getCount(failRes.res);
            expect(failBody).toEqual({
                count: null,
                maintenance: false,
                seasonClosed: false,
                generationPaused: false,
                siteSettingsAt: 123456,
                notice: 'Welcome!'
            });
            expect(failRes.headers['Cache-Control']).toBe('no-store');
            expect(DEFAULT_SITE_SETTINGS_MESSAGE).toBeTruthy();
        });
    });
});
