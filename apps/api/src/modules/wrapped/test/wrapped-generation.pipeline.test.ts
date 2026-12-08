import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { Job } from 'bullmq';
import type { Redis } from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    type OsuScore,
    type OsuUserProfile,
    type WrappedJobPayload,
    type WrappedJobSseEvent,
    WrappedReviewSchema
} from '@osu-wrapped/contracts';
import { type AppConfig, createDefaultAppConfig } from '../../../common/env/config.js';
import { WorkerModule } from '../../../worker.module.js';
import { SessionCrypto } from '../../auth/session-crypto.js';
import { CommunityModule } from '../../community/community.module.js';
import { CommunityService } from '../../community/community.service.js';
import type {
    OsuClientService,
    OsuJsonFetchOptions,
    OsuJsonResponse
} from '../../osu-api/osu-client.service.js';
import { InMemoryRedis } from '../../osu-api/test/in-memory-redis.js';
import { OsuCacheRepository } from '../cache/osu-cache.repository.js';
import { WrappedGenerationPipeline } from '../pipeline/wrapped-generation.pipeline.js';
import { WrappedGenerationProcessor } from '../pipeline/wrapped-generation.processor.js';
import { WrappedReviewRepository } from '../queue/wrapped-review.repository.js';
import {
    WRAPPED_GENERATION_QUEUE,
    WRAP_SCHEMA_VERSION,
    wrapDowngradeKey,
    wrapEventsChannel,
    wrapJobId,
    wrapProgressKey
} from '../wrapped.constants.js';
import { WrappedModule } from '../wrapped.module.js';
import { createInMemoryWrappedDb } from './in-memory-wrapped-db.js';

const TEST_SECRET = 'wrapped-test-secret-at-least-32-characters-long';

class TestQueueRedis extends InMemoryRedis {
    readonly published: Array<{ channel: string; message: string }> = [];

    async publish(channel: string, message: string): Promise<number> {
        this.published.push({ channel, message });
        return 1;
    }
}

function createConfig(overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        ...createDefaultAppConfig(),
        wrappedYear: 2026,
        sessionSecret: TEST_SECRET,
        clubTrackingSecret: TEST_SECRET,
        attrCacheVersion: 'v1',
        wrapCacheTtlHours: 24,
        wrapWorkerConcurrency: 3,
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

function makeScore(id: number, overrides: Partial<OsuScore> = {}): OsuScore {
    return {
        id,
        user_id: 7933825,
        beatmap_id: 10_000 + id,
        pp: 400 - id,
        accuracy: 0.985,
        max_combo: 500,
        rank: 'S',
        passed: true,
        ended_at: '2026-06-15T12:00:00.000Z',
        mods: [{ acronym: 'HR' }, { acronym: 'CL' }],
        beatmap: {
            id: 10_000 + id,
            beatmapset_id: 20_000 + id,
            mode: 'osu',
            version: 'Extra',
            difficulty_rating: 6.1,
            ar: 9.2,
            drain: 5.5,
            bpm: 185,
            accuracy: 8.5,
            total_length: 140,
            cs: 4
        },
        beatmapset: {
            id: 20_000 + id,
            title: `Song ${id}`,
            artist: `Artist ${id}`,
            creator: `Mapper ${id}`,
            covers: {
                'cover@2x': `https://assets.ppy.sh/beatmaps/${20_000 + id}/covers/cover@2x.jpg`
            }
        },
        ...overrides
    };
}

function makeUser(id = 7933825, overrides: Partial<OsuUserProfile> = {}): OsuUserProfile {
    return {
        id,
        username: `Player${id}`,
        avatar_url: `https://a.ppy.sh/${id}`,
        country_code: 'US',
        playmode: 'osu',
        statistics: { pp: 9500, global_rank: 1200 },
        monthly_playcounts: [{ start_date: '2026-06-01', count: 250 }],
        replays_watched_counts: [{ start_date: '2026-06-01', count: 12 }],
        user_achievements: [{ achievement_id: 50, achieved_at: '2026-07-01T00:00:00.000Z' }],
        ...overrides
    };
}

function buildHarness(
    options: {
        config?: AppConfig;
        cacheRedis?: Redis;
        queueRedis?: TestQueueRedis;
        fetchJsonImpl?: (
            path: string,
            opts: OsuJsonFetchOptions
        ) => Promise<OsuJsonResponse<unknown>>;
    } = {}
) {
    const config = options.config ?? createConfig();
    const store = createInMemoryWrappedDb();
    const cacheRedis = options.cacheRedis ?? new InMemoryRedis().asRedis();
    const queueRedis = options.queueRedis ?? new TestQueueRedis();
    const cacheRepo = new OsuCacheRepository(store.db, cacheRedis, config);
    const reviewRepo = new WrappedReviewRepository(store.db, cacheRedis, config);
    const communityService = new CommunityService(store.db, cacheRedis, config);
    const sessionCrypto = new SessionCrypto(config);

    const apiCalls: Array<{ path: string; opts: OsuJsonFetchOptions }> = [];
    const osuClient = {
        fetchJson: vi.fn(async <T>(path: string, opts: OsuJsonFetchOptions) => {
            apiCalls.push({ path, opts });
            if (options.fetchJsonImpl) {
                return (await options.fetchJsonImpl(path, opts)) as OsuJsonResponse<T>;
            }
            return jsonRes<T>(null as T, 404);
        })
    } as unknown as OsuClientService;

    const pipeline = new WrappedGenerationPipeline(
        config,
        store.db,
        queueRedis.asRedis(),
        osuClient,
        cacheRepo,
        reviewRepo,
        communityService,
        sessionCrypto
    );
    const processor = new WrappedGenerationProcessor(pipeline, queueRedis.asRedis(), config);

    return {
        config,
        store,
        cacheRedis,
        queueRedis,
        cacheRepo,
        reviewRepo,
        communityService,
        sessionCrypto,
        osuClient,
        apiCalls,
        pipeline,
        processor
    };
}

describe('WrappedGenerationPipeline & WrappedGenerationProcessor', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('fetches each beatmapset once to populate BOTH ranked_date and native-mode skillset tags in PG + Redis', async () => {
        const scores = [
            makeScore(1, {
                beatmap: { id: 101, beatmapset_id: 500, mode: 'osu' },
                beatmapset: { id: 500, title: 'S1', artist: 'A1', creator: 'M1' },
                mods: []
            }),
            makeScore(2, {
                beatmap: { id: 102, beatmapset_id: 500, mode: 'osu' },
                beatmapset: { id: 500, title: 'S1', artist: 'A1', creator: 'M1' },
                mods: []
            }),
            makeScore(3, {
                beatmap: { id: 103, beatmapset_id: 501, mode: 'osu' },
                beatmapset: { id: 501, title: 'S2', artist: 'A2', creator: 'M2' },
                mods: []
            })
        ];

        const beatmapsetCalls: number[] = [];
        const h = buildHarness({
            fetchJsonImpl: async (path, opts) => {
                if (path === '/users/7933825/osu' || path === '/users/7933825/mania') {
                    return jsonRes(makeUser(7933825, { user_achievements: [] }));
                }
                if (path.includes('/scores/best'))
                    return jsonRes(path.includes('offset=0') ? scores : []);
                if (path.startsWith('/beatmaps?')) {
                    return jsonRes({
                        beatmaps: [
                            { id: 101, owners: [{ id: 10, username: 'Owner1' }] },
                            { id: 102, owners: [{ id: 10, username: 'Owner1' }] },
                            { id: 103, owners: [{ id: 11, username: 'Owner2' }] }
                        ]
                    });
                }
                if (path === '/beatmapsets/500') {
                    beatmapsetCalls.push(500);
                    expect(opts.apiVersion).toBe('20220705');
                    expect(opts.token).toBeUndefined();
                    return jsonRes({
                        id: 500,
                        ranked_date: '2026-04-10T00:00:00Z',
                        related_tags: [
                            { id: 1, name: 'skillset/jumps', ruleset_id: 0 },
                            { id: 2, name: 'skillset/streams', ruleset_id: null },
                            { id: 3, name: 'skillset/tech', ruleset_id: 3 },
                            { id: 4, name: 'theme/anime', ruleset_id: null }
                        ],
                        beatmaps: [
                            {
                                id: 101,
                                mode: 'osu',
                                top_tag_ids: [
                                    { tag_id: 1, count: 4 },
                                    { tag_id: 2, count: 3 },
                                    { tag_id: 3, count: 5 },
                                    { tag_id: 4, count: 8 }
                                ]
                            },
                            { id: 102, mode: 'osu', top_tag_ids: [{ tag_id: 1, count: 0 }] }
                        ]
                    });
                }
                if (path === '/beatmapsets/501') {
                    beatmapsetCalls.push(501);
                    return jsonRes(null, 404);
                }
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });

        const review = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full'
        });

        WrappedReviewSchema.parse(review);
        expect(beatmapsetCalls).toEqual([500, 501]);
        expect(h.store.beatmapsets.get(500)?.ranked_date).toBe('2026-04-10T00:00:00.000Z');
        expect(h.store.beatmapsets.get(501)?.status).toBe('not_found');
        expect(review.skillsets.checked).toBe(3); // 101 (tagged), 102 (0-vote empty), 103 (404 confirmed empty)
        expect(review.skillsets.tagged).toBe(1);
        expect(review.skillsets.rows.map((r) => r.tag)).toEqual([
            'skillset/jumps',
            'skillset/streams'
        ]);

        // Native osu! tags must NOT be reinterpreted as skillsets for converted mania play on difficulty 101
        const maniaReview = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'mania',
            detail: 'full'
        });
        expect(maniaReview.skillsets.unavailable).toBeGreaterThanOrEqual(1);
        expect(maniaReview.skillsets.rows).toEqual([]);
        expect(beatmapsetCalls).toEqual([500, 501]); // 0 extra beatmapset calls on second run!
    });

    it('batches 75 missing beatmap owner IDs into exactly 2 requests (50 + 25) and caches immediately per batch', async () => {
        const scores = Array.from({ length: 75 }, (_, i) =>
            makeScore(i + 1, {
                mods: [],
                beatmap: { id: 1000 + i, beatmapset_id: 9000, mode: 'osu', difficulty_rating: 5 },
                beatmapset: {
                    id: 9000,
                    title: 'Pack',
                    artist: 'Art',
                    creator: 'Host',
                    ranked_date: '2026-01-10T00:00:00Z'
                }
            })
        );
        const ownerBatches: number[][] = [];
        const h = buildHarness({
            fetchJsonImpl: async (path) => {
                if (path === '/users/7933825/osu')
                    return jsonRes(makeUser(7933825, { user_achievements: [] }));
                if (path.includes('/scores/best'))
                    return jsonRes(path.includes('offset=0') ? scores : []);
                if (path.startsWith('/beatmaps?')) {
                    const url = new URL(path, 'https://osu.ppy.sh/api/v2');
                    const ids = url.searchParams.getAll('ids[]').map(Number);
                    ownerBatches.push(ids);
                    return jsonRes({
                        beatmaps: ids.map((id) => ({
                            id,
                            owners: [{ id: 50, username: 'SharedMapper' }]
                        }))
                    });
                }
                if (path === '/beatmapsets/9000') {
                    return jsonRes({
                        id: 9000,
                        ranked_date: '2026-01-10T00:00:00Z',
                        related_tags: [],
                        beatmaps: scores.map((s) => ({
                            id: s.beatmap!.id!,
                            mode: 'osu',
                            top_tag_ids: []
                        }))
                    });
                }
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });

        const review = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full'
        });
        expect(ownerBatches.map((b) => b.length)).toEqual([50, 25]);
        expect(h.store.owners.size).toBe(75);
        expect(review.mappers[0]).toEqual({ name: 'SharedMapper', userId: 50, count: 75 });
    });

    it('normalizes mods, fetches mod-adjusted attributes, and caches 400/404 as unsupported', async () => {
        const scores = [
            makeScore(1, {
                mods: [{ acronym: 'HR' }, { acronym: 'CL' }, { acronym: 'HD' }],
                beatmap: {
                    id: 101,
                    beatmapset_id: 500,
                    mode: 'osu',
                    difficulty_rating: 5,
                    ar: 9,
                    accuracy: 8
                },
                beatmapset: {
                    id: 500,
                    ranked_date: '2026-03-01T00:00:00Z',
                    title: 'S1',
                    artist: 'A1',
                    creator: 'M1'
                }
            }),
            makeScore(2, {
                mods: [{ acronym: 'DA', settings: { approach_rate: 10 } }],
                beatmap: {
                    id: 102,
                    beatmapset_id: 500,
                    mode: 'osu',
                    difficulty_rating: 5,
                    ar: 9,
                    accuracy: 8
                },
                beatmapset: {
                    id: 500,
                    ranked_date: '2026-03-01T00:00:00Z',
                    title: 'S1',
                    artist: 'A1',
                    creator: 'M1'
                }
            })
        ];
        const attrBodies: Array<{ path: string; body: unknown }> = [];
        const h = buildHarness({
            fetchJsonImpl: async (path, opts) => {
                if (path === '/users/7933825/osu')
                    return jsonRes(makeUser(7933825, { user_achievements: [] }));
                if (path.includes('/scores/best'))
                    return jsonRes(path.includes('offset=0') ? scores : []);
                if (path.startsWith('/beatmaps?')) return jsonRes({ beatmaps: [] });
                if (path === '/beatmapsets/500')
                    return jsonRes({
                        id: 500,
                        ranked_date: '2026-03-01T00:00:00Z',
                        related_tags: [],
                        beatmaps: []
                    });
                if (path.endsWith('/attributes')) {
                    attrBodies.push({ path, body: opts.body });
                    if (path === '/beatmaps/101/attributes') {
                        return jsonRes({
                            attributes: {
                                star_rating: 6.9,
                                approach_rate: 10,
                                overall_difficulty: 10
                            }
                        });
                    }
                    return jsonRes(null, 400);
                }
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });

        const review = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full'
        });
        expect(attrBodies).toEqual([
            {
                path: '/beatmaps/101/attributes',
                body: { mods: [{ acronym: 'HR' }], ruleset: 'osu' }
            },
            {
                path: '/beatmaps/102/attributes',
                body: { mods: [{ acronym: 'DA', settings: { approach_rate: 10 } }], ruleset: 'osu' }
            }
        ]);
        expect(review.beatmapAverages.metrics.stars.adjusted?.value).toBe(6.9);
        expect(review.beatmapAverages.metrics.stars.adjusted?.count).toBe(1);
        expect([...h.store.attributes.values()].some((a) => a.unsupported)).toBe(true);
    });

    it('reads popular_mapsets and osekai_medals from global_snapshots and falls back to Osekai HTTP fetch with 2 MiB cap', async () => {
        const scores = [
            makeScore(1, {
                mods: [],
                beatmap: { id: 101, beatmapset_id: 500, mode: 'osu' },
                beatmapset: {
                    id: 500,
                    ranked_date: '2022-05-01T00:00:00Z',
                    title: 'S1',
                    artist: 'A1',
                    creator: 'M1'
                }
            }),
            makeScore(2, {
                mods: [],
                beatmap: { id: 102, beatmapset_id: 501, mode: 'osu' },
                beatmapset: {
                    id: 501,
                    ranked_date: '2026-05-01T00:00:00Z',
                    title: 'S2',
                    artist: 'A2',
                    creator: 'M2'
                }
            })
        ];

        const h = buildHarness({
            fetchJsonImpl: async (path) => {
                if (path === '/users/7933825/osu') return jsonRes(makeUser(7933825));
                if (path.includes('/scores/best'))
                    return jsonRes(path.includes('offset=0') ? scores : []);
                if (path.startsWith('/beatmaps?')) return jsonRes({ beatmaps: [] });
                if (path.startsWith('/beatmapsets/')) {
                    const id = Number(path.split('/').pop());
                    return jsonRes({
                        id,
                        ranked_date: '2026-05-01T00:00:00Z',
                        related_tags: [],
                        beatmaps: []
                    });
                }
                if (path === '/users/7933825/beatmapsets/ranked?limit=100&offset=0') {
                    return jsonRes([
                        {
                            id: 700,
                            user_id: 7933825,
                            status: 'ranked',
                            submitted_date: '2026-04-01T00:00:00Z',
                            play_count: 1500,
                            genre_id: 3,
                            title: 'My Map'
                        }
                    ]);
                }
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });

        h.store.setSnapshot({
            kind: 'popular_mapsets',
            year: 2026,
            mode: 'osu',
            payload: [{ id: 500 }, { id: 501 }],
            updated_at: '2026-12-01T00:00:00.000Z'
        });

        // 1. No osekai_medals snapshot -> falls back to direct osekai.net fetch
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL, init?: RequestInit) => {
                expect(String(input)).toBe('https://osekai.net/medals/api/medals.php');
                expect(init?.redirect).toBe('error');
                return new Response(
                    JSON.stringify([
                        {
                            MedalID: 50,
                            Name: 'Rare Medal',
                            Description: 'Hard',
                            Rarity: '0.42',
                            Link: 'https://assets.ppy.sh/medals/web/all-secret-rare@2x.png'
                        }
                    ]),
                    { status: 200, headers: { 'content-type': 'application/json' } }
                );
            })
        );

        const review1 = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full'
        });
        expect(review1.club?.id).toBe('crowdfavorites');
        expect(review1.rarestMedal?.name).toBe('Rare Medal');
        expect(review1.rarestMedalStatus).toBe('available');
        expect(review1.mapping?.status).toBe('ready');
        if (review1.mapping?.status === 'ready') {
            expect(review1.mapping.created).toBe(1);
            expect(review1.mapping.ranked).toBe(1);
        }

        // 2. Osekai response > 2 MiB is rejected safely -> unavailable without throwing
        await h.cacheRedis.del('ext:osekai:medals');
        await h.cacheRedis.del('osu:core:7933825:osu');
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response(new Uint8Array(2 * 1024 * 1024 + 1), { status: 200 }))
        );
        const review2 = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full',
            fresh: true
        });
        expect(review2.rarestMedalStatus).toBe('unavailable');

        // 3. Snapshot populated -> reads global_snapshots without external fetch
        h.store.setSnapshot({
            kind: 'osekai_medals',
            year: 2026,
            mode: 'all',
            payload: [
                {
                    MedalID: 50,
                    Name: 'Snapshot Medal',
                    Description: 'From PG',
                    Rarity: '0.11',
                    Link: 'https://assets.ppy.sh/medals/web/snapshot@2x.png'
                }
            ],
            updated_at: '2026-12-01T00:00:00.000Z'
        });
        const externalFetch = vi.fn();
        vi.stubGlobal('fetch', externalFetch);
        const review3 = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full',
            fresh: true
        });
        expect(review3.rarestMedal?.name).toBe('Snapshot Medal');
        expect(externalFetch).not.toHaveBeenCalled();

        // 4. Repeated mapping page deduplication marks mapping unavailable without crashing pipeline
        const repeatedPageHarness = buildHarness({
            fetchJsonImpl: async (path) => {
                if (path === '/users/7933825/osu')
                    return jsonRes(makeUser(7933825, { user_achievements: [] }));
                if (path.includes('/scores/best'))
                    return jsonRes(path.includes('offset=0') ? scores : []);
                if (path.startsWith('/beatmaps?')) return jsonRes({ beatmaps: [] });
                if (path.startsWith('/beatmapsets/'))
                    return jsonRes({
                        id: Number(path.split('/').pop()),
                        ranked_date: '2026-05-01T00:00:00Z',
                        related_tags: [],
                        beatmaps: []
                    });
                if (path.startsWith('/users/7933825/beatmapsets/ranked')) {
                    return jsonRes(
                        Array.from({ length: 100 }, (_, i) => ({
                            id: 800 + i,
                            user_id: 7933825,
                            submitted_date: '2026-01-01T00:00:00Z'
                        }))
                    );
                }
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });
        const repeatedReview = await repeatedPageHarness.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'essential'
        });
        expect(repeatedReview.mapping?.status).toBe('unavailable');
    });

    it('Review Focus #2: essential mode persists compact upgradeScores; upgrade=true reuses them with 0 /scores/best calls and idempotent count', async () => {
        const scores = [
            makeScore(1, {
                mods: [{ acronym: 'HR' }],
                beatmap: {
                    id: 101,
                    beatmapset_id: 500,
                    mode: 'osu',
                    difficulty_rating: 5,
                    ar: 9,
                    accuracy: 8
                },
                beatmapset: { id: 500, title: 'S1', artist: 'A1', creator: 'M1' } // omits ranked_date -> fetched in essential & cached for upgrade
            }),
            makeScore(2, {
                mods: [{ acronym: 'DT' }],
                beatmap: {
                    id: 102,
                    beatmapset_id: 501,
                    mode: 'osu',
                    difficulty_rating: 5.5,
                    ar: 9,
                    accuracy: 8
                },
                beatmapset: {
                    id: 501,
                    ranked_date: '2026-05-01T00:00:00Z',
                    title: 'S2',
                    artist: 'A2',
                    creator: 'M2'
                }
            })
        ];
        const beatmapsetFetches: number[] = [];
        const h = buildHarness({
            fetchJsonImpl: async (path) => {
                if (path === '/users/7933825/osu')
                    return jsonRes(makeUser(7933825, { user_achievements: [] }));
                if (path.includes('/scores/best'))
                    return jsonRes(path.includes('offset=0') ? scores : []);
                if (path.startsWith('/beatmaps?')) {
                    return jsonRes({
                        beatmaps: [
                            { id: 101, owners: [{ id: 9, username: 'M9' }] },
                            { id: 102, owners: [{ id: 9, username: 'M9' }] }
                        ]
                    });
                }
                if (path === '/beatmapsets/500' || path === '/beatmapsets/501') {
                    const id = Number(path.split('/').pop());
                    beatmapsetFetches.push(id);
                    return jsonRes({
                        id,
                        ranked_date: '2026-05-01T00:00:00Z',
                        related_tags: [{ id: 1, name: 'skillset/aim', ruleset_id: 0 }],
                        beatmaps: [
                            {
                                id: id === 500 ? 101 : 102,
                                mode: 'osu',
                                top_tag_ids: [{ tag_id: 1, count: 5 }]
                            }
                        ]
                    });
                }
                if (path === '/beatmaps/101/attributes') {
                    return jsonRes({
                        attributes: { star_rating: 6.4, approach_rate: 10, overall_difficulty: 10 }
                    });
                }
                if (path === '/beatmaps/102/attributes') {
                    return jsonRes({
                        attributes: {
                            star_rating: 7.2,
                            approach_rate: 10.3,
                            overall_difficulty: 9.6
                        }
                    });
                }
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });

        const essentialReview = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'essential'
        });

        expect(essentialReview.essentialsOnly).toBe(true);
        expect(essentialReview.skillsets.status).toBe('skipped');
        expect(essentialReview.beatmapAverages.metrics.stars.adjusted).toBeUndefined();
        expect('upgradeScores' in essentialReview).toBe(false);
        expect(beatmapsetFetches).toEqual([500]);

        const storedEssential = h.store.reviews.get('2026:7933825:osu');
        expect(storedEssential?.essentials_only).toBe(true);
        expect(storedEssential?.upgrade_scores).toHaveLength(2);
        expect(await h.communityService.getGeneratedCount(2026)).toBe(1);

        // Upgrade run: zero /scores/best calls, zero /users/{id}/osu calls, zero duplicate fetch for 500
        h.apiCalls.length = 0;
        beatmapsetFetches.length = 0;
        const upgradedReview = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full',
            upgrade: true
        });

        expect(h.apiCalls.some((c) => c.path.includes('/scores/best'))).toBe(false);
        expect(h.apiCalls.some((c) => c.path.startsWith('/users/'))).toBe(false);
        expect(beatmapsetFetches).toEqual([501]);
        expect(upgradedReview.essentialsOnly).toBe(false);
        expect(upgradedReview.schemaVersion).toBe(WRAP_SCHEMA_VERSION);
        expect(upgradedReview.skillsets.status).toBe('ready');
        expect(upgradedReview.skillsets.rows[0]?.tag).toBe('skillset/aim');
        expect(upgradedReview.beatmapAverages.metrics.stars.adjusted?.value).toBeCloseTo(6.8, 5);

        const storedFull = h.store.reviews.get('2026:7933825:osu');
        expect(storedFull?.essentials_only).toBe(false);
        expect(storedFull?.upgrade_scores).toBeNull();
        expect(await h.communityService.getGeneratedCount(2026)).toBe(1);

        // If upgrade=true is called on an obsolete schemaVersion row even WITH non-null upgrade_scores,
        // it must fall back to full regeneration (/users/{id}/{mode} + /scores/best) and persist WRAP_SCHEMA_VERSION
        await vi.advanceTimersByTimeAsync(5 * 60 * 1000 + 1);
        await h.cacheRedis.del('wrap:result:2026:7933825:osu');
        h.store.reviews.set('2026:7933825:osu', {
            ...storedEssential!,
            schema_version: '2026-v1',
            essentials_only: true,
            upgrade_scores: storedEssential!.upgrade_scores
        });
        h.apiCalls.length = 0;
        const staleRegenerated = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full',
            upgrade: true
        });
        expect(staleRegenerated.schemaVersion).toBe(WRAP_SCHEMA_VERSION);
        expect(staleRegenerated.essentialsOnly).toBe(false);
        expect(h.apiCalls.some((c) => c.path === '/users/7933825/osu')).toBe(true);
        expect(h.apiCalls.some((c) => c.path.includes('/scores/best'))).toBe(true);
        expect(h.store.reviews.get('2026:7933825:osu')?.schema_version).toBe(WRAP_SCHEMA_VERSION);
        expect(h.store.reviews.get('2026:7933825:osu')?.upgrade_scores).toBeNull();

        // Also falls back to full generation if upgrade_scores is null
        await vi.advanceTimersByTimeAsync(5 * 60 * 1000 + 1);
        await h.cacheRedis.del('wrap:result:2026:7933825:osu');
        h.store.reviews.set('2026:7933825:osu', {
            ...storedFull!,
            schema_version: WRAP_SCHEMA_VERSION,
            essentials_only: true,
            upgrade_scores: null
        });
        h.apiCalls.length = 0;
        const regenerated = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full',
            upgrade: true
        });
        expect(regenerated.schemaVersion).toBe(WRAP_SCHEMA_VERSION);
        expect(regenerated.essentialsOnly).toBe(false);
        expect(h.apiCalls.some((c) => c.path.includes('/scores/best'))).toBe(true);
    });

    it('Review Focus #5 & crash/retry checkpointing: completes during redis-cache outage and retries with zero duplicate osu! calls', async () => {
        const brokenCacheRedis = {
            status: 'end',
            connect: vi.fn(),
            get: vi.fn(async () => {
                throw new Error('Redis cache offline');
            }),
            set: vi.fn(async () => {
                throw new Error('Redis cache offline');
            }),
            del: vi.fn(async () => {
                throw new Error('Redis cache offline');
            })
        } as unknown as Redis;

        const scores = [
            makeScore(1, {
                mods: [{ acronym: 'DT' }],
                beatmap: {
                    id: 101,
                    beatmapset_id: 500,
                    mode: 'osu',
                    difficulty_rating: 5,
                    bpm: 180,
                    total_length: 120
                },
                beatmapset: { id: 500, title: 'S1', artist: 'A1', creator: 'M1' }
            }),
            makeScore(2, {
                mods: [{ acronym: 'DT' }],
                beatmap: {
                    id: 102,
                    beatmapset_id: 501,
                    mode: 'osu',
                    difficulty_rating: 5,
                    bpm: 180,
                    total_length: 120
                },
                beatmapset: { id: 501, title: 'S2', artist: 'A2', creator: 'M2' }
            })
        ];

        let failOn501 = true;
        const beatmapsetFetchCounts = new Map<number, number>();
        const ownerFetchCounts = new Map<number, number>();
        const attrFetchCounts = new Map<number, number>();

        const h = buildHarness({
            cacheRedis: brokenCacheRedis,
            fetchJsonImpl: async (path) => {
                if (path === '/users/7933825/osu')
                    return jsonRes(makeUser(7933825, { user_achievements: [] }));
                if (path.includes('/scores/best'))
                    return jsonRes(path.includes('offset=0') ? scores : []);
                if (path.startsWith('/beatmaps?')) {
                    const url = new URL(path, 'https://osu.ppy.sh/api/v2');
                    const ids = url.searchParams.getAll('ids[]').map(Number);
                    for (const id of ids)
                        ownerFetchCounts.set(id, (ownerFetchCounts.get(id) ?? 0) + 1);
                    return jsonRes({
                        beatmaps: ids.map((id) => ({ id, owners: [{ id: 1, username: 'M' }] }))
                    });
                }
                if (path === '/beatmapsets/500' || path === '/beatmapsets/501') {
                    const setId = Number(path.split('/').pop());
                    beatmapsetFetchCounts.set(setId, (beatmapsetFetchCounts.get(setId) ?? 0) + 1);
                    if (setId === 501 && failOn501) {
                        return jsonRes(null, 503);
                    }
                    return jsonRes({
                        id: setId,
                        ranked_date: '2026-06-01T00:00:00Z',
                        related_tags: [],
                        beatmaps: []
                    });
                }
                if (path.endsWith('/attributes')) {
                    const bmId = Number(path.split('/')[2]);
                    attrFetchCounts.set(bmId, (attrFetchCounts.get(bmId) ?? 0) + 1);
                    return jsonRes({ attributes: { star_rating: 7.2 } });
                }
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });

        // Attempt 1 crashes on beatmapset 501 after persisting owners + beatmapset 500 to PG
        await expect(
            h.pipeline.execute({ year: 2026, userId: 7933825, mode: 'osu', detail: 'full' })
        ).rejects.toThrow();
        expect(h.store.beatmapsets.has(500)).toBe(true);
        expect(h.store.owners.has(101)).toBe(true);
        expect(h.store.owners.has(102)).toBe(true);

        // Retry succeeds with 0 duplicate calls for 500 or owners
        failOn501 = false;
        const review = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full'
        });
        WrappedReviewSchema.parse(review);
        expect(beatmapsetFetchCounts.get(500)).toBe(1);
        expect(ownerFetchCounts.get(101)).toBe(1);
        expect(ownerFetchCounts.get(102)).toBe(1);
        expect(attrFetchCounts.get(101)).toBe(1);
        expect(attrFetchCounts.get(102)).toBe(1);
    });

    it('unseals optional ephemeralTokenKey for core user fetch only, DELs it in finally, and publishes processor SSE/progress events', async () => {
        const scores = [
            makeScore(1, {
                mods: [],
                beatmap: { id: 101, beatmapset_id: 500, mode: 'osu' },
                beatmapset: {
                    id: 500,
                    ranked_date: '2026-06-01T00:00:00Z',
                    title: 'S1',
                    artist: 'A1',
                    creator: 'M1'
                }
            })
        ];
        const tokenObservations: Array<{ path: string; token?: string }> = [];
        const h = buildHarness({
            fetchJsonImpl: async (path, opts) => {
                tokenObservations.push({ path, token: opts.token });
                if (path === '/users/7933825/osu')
                    return jsonRes(makeUser(7933825, { user_achievements: [] }));
                if (path.includes('/scores/best'))
                    return jsonRes(path.includes('offset=0') ? scores : []);
                if (path.startsWith('/beatmaps?'))
                    return jsonRes({ beatmaps: [{ id: 101, owners: [] }] });
                if (path === '/beatmapsets/500')
                    return jsonRes({
                        id: 500,
                        ranked_date: '2026-06-01T00:00:00Z',
                        related_tags: [],
                        beatmaps: []
                    });
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });

        const ephKey = 'wrap:ephemeral:7933825';
        const sealed = h.sessionCrypto.seal({
            token: 'ephemeral-user-oauth',
            exp: Date.now() + 600_000
        });
        await h.queueRedis.set(ephKey, sealed, 'EX', 600);

        const jobId = wrapJobId(2026, 7933825, 'osu');
        const payload: WrappedJobPayload = {
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full',
            ephemeralTokenKey: ephKey
        };
        const mockJob = {
            id: jobId,
            data: payload,
            opts: { attempts: 1 },
            attemptsMade: 0,
            updateProgress: vi.fn(async () => undefined)
        } as unknown as Job<WrappedJobPayload>;

        const review = await h.processor.process(mockJob);
        expect(review.user.id).toBe(7933825);
        expect(await h.queueRedis.get(ephKey)).toBeNull();
        expect(tokenObservations.find((c) => c.path === '/users/7933825/osu')?.token).toBe(
            'ephemeral-user-oauth'
        );
        expect(
            tokenObservations
                .filter((c) => c.path !== '/users/7933825/osu')
                .every((c) => c.token === undefined)
        ).toBe(true);

        const events = h.queueRedis.published
            .filter((p) => p.channel === wrapEventsChannel(jobId))
            .map((p) => JSON.parse(p.message) as WrappedJobSseEvent);
        const progressEvents = events.filter(
            (e): e is Extract<WrappedJobSseEvent, { type: 'progress' }> => e.type === 'progress'
        );
        const stages = progressEvents.map((e) => e.stage);
        expect(stages).toContain('core');
        expect(stages).toContain('enrich');
        expect(stages).toContain('compute');
        expect(stages).toContain('persist');
        expect(progressEvents.every((e) => e.position === 0)).toBe(true);
        expect(events.at(-1)?.type).toBe('complete');
        expect(await h.queueRedis.get(wrapProgressKey(jobId))).toBeTruthy();

        // Verify WorkerModule wires CommunityModule + WrappedModule.forWorker() and all @Inject tokens resolve in Nest DI
        const workerImports = Reflect.getMetadata('imports', WorkerModule) as unknown[];
        expect(workerImports).toContain(CommunityModule);
        expect(
            workerImports.some(
                (imp) =>
                    typeof imp === 'object' &&
                    imp !== null &&
                    (imp as { module?: unknown }).module === WrappedModule
            )
        ).toBe(true);
        expect(WRAPPED_GENERATION_QUEUE).toBe('wrapped-generation');

        const { EnvModule } = await import('../../../common/env/env.module.js');
        const { DrizzleModule } = await import('../../../common/drizzle/drizzle.module.js');
        const { RedisModule } = await import('../../../common/redis/redis.module.js');
        const { OsuApiModule } = await import('../../osu-api/osu-api.module.js');
        const { AuthModule } = await import('../../auth/auth.module.js');

        @Module({
            imports: [
                EnvModule,
                DrizzleModule,
                RedisModule,
                OsuApiModule,
                AuthModule,
                CommunityModule
            ],
            providers: [
                OsuCacheRepository,
                WrappedReviewRepository,
                WrappedGenerationPipeline,
                WrappedGenerationProcessor
            ]
        })
        class WrappedDiTestModule {}

        const diApp = await NestFactory.createApplicationContext(WrappedDiTestModule, {
            logger: false
        });
        try {
            expect(diApp.get(OsuCacheRepository)).toBeInstanceOf(OsuCacheRepository);
            expect(diApp.get(WrappedReviewRepository)).toBeInstanceOf(WrappedReviewRepository);
            expect(diApp.get(WrappedGenerationPipeline)).toBeInstanceOf(WrappedGenerationPipeline);
            expect(diApp.get(WrappedGenerationProcessor)).toBeInstanceOf(
                WrappedGenerationProcessor
            );
        } finally {
            await diApp.close();
        }

        // Verify ephemeral token DELs in finally even when core fails + processor handles retryable vs unrecoverable errors
        const errHarness = buildHarness({
            fetchJsonImpl: async (path) => {
                if (path === '/users/999/osu') return jsonRes(null, 404);
                return jsonRes(null, 503);
            }
        });
        const failEphKey = 'wrap:ephemeral:999';
        await errHarness.queueRedis.set(
            failEphKey,
            errHarness.sessionCrypto.seal({ token: 'fail-tok', exp: Date.now() + 60_000 })
        );
        const failJob = {
            id: wrapJobId(2026, 999, 'osu'),
            data: {
                year: 2026,
                userId: 999,
                mode: 'osu',
                detail: 'full',
                ephemeralTokenKey: failEphKey
            },
            opts: { attempts: 3 },
            attemptsMade: 0,
            updateProgress: vi.fn(async () => undefined)
        } as unknown as Job<WrappedJobPayload>;

        await expect(errHarness.processor.process(failJob)).rejects.toThrow(
            'player could not be found'
        );
        expect(await errHarness.queueRedis.get(failEphKey)).toBeNull();
        const errEvents = errHarness.queueRedis.published.map(
            (p) => JSON.parse(p.message) as WrappedJobSseEvent
        );
        expect(errEvents.some((e) => e.type === 'error' && e.statusCode === 404)).toBe(true);

        // Retryable 503 on non-final attempt does NOT publish terminal error event
        const retryHarness = buildHarness({
            fetchJsonImpl: async () => jsonRes(null, 503)
        });
        const retryJob = {
            id: wrapJobId(2026, 888, 'osu'),
            data: { year: 2026, userId: 888, mode: 'osu', detail: 'full' },
            opts: { attempts: 3 },
            attemptsMade: 0,
            updateProgress: vi.fn(async () => undefined)
        } as unknown as Job<WrappedJobPayload>;
        await expect(retryHarness.processor.process(retryJob)).rejects.toThrow();
        expect(
            retryHarness.queueRedis.published.some((p) => JSON.parse(p.message).type === 'error')
        ).toBe(false);
    });

    it('Final Fix Wave #1: honors wrap:downgrade:${jobId} on an active full job, skips remaining attribute/skillset enrichment, persists essentialsOnly + upgradeScores, and deletes the flag', async () => {
        const scores = [
            makeScore(1, {
                mods: [{ acronym: 'HR' }],
                beatmap: { id: 101, beatmapset_id: 500, mode: 'osu', difficulty_rating: 5 },
                beatmapset: {
                    id: 500,
                    ranked_date: '2026-04-01T00:00:00Z',
                    title: 'S1',
                    artist: 'A1',
                    creator: 'M1'
                }
            }),
            makeScore(2, {
                mods: [{ acronym: 'DT' }],
                beatmap: { id: 102, beatmapset_id: 501, mode: 'osu', difficulty_rating: 5.5 },
                beatmapset: {
                    id: 501,
                    ranked_date: '2026-05-01T00:00:00Z',
                    title: 'S2',
                    artist: 'A2',
                    creator: 'M2'
                }
            })
        ];
        const jobId = wrapJobId(2026, 7933825, 'osu');
        const beatmapsetCalls: number[] = [];
        const attrCalls: number[] = [];

        const h = buildHarness({
            fetchJsonImpl: async (path) => {
                if (path === '/users/7933825/osu') {
                    return jsonRes(makeUser(7933825, { user_achievements: [] }));
                }
                if (path.includes('/scores/best')) {
                    return jsonRes(path.includes('offset=0') ? scores : []);
                }
                if (path.startsWith('/beatmaps?')) {
                    // Simulate user clicking "Switch to Essential" while the job is already active
                    await h.queueRedis.set(wrapDowngradeKey(jobId), '1', 'EX', 3600);
                    return jsonRes({
                        beatmaps: [
                            { id: 101, owners: [{ id: 10, username: 'Owner1' }] },
                            { id: 102, owners: [{ id: 11, username: 'Owner2' }] }
                        ]
                    });
                }
                if (path.startsWith('/beatmapsets/5')) {
                    beatmapsetCalls.push(Number(path.split('/').pop()));
                    return jsonRes(null, 404);
                }
                if (path.endsWith('/attributes')) {
                    attrCalls.push(Number(path.split('/')[2]));
                    return jsonRes({ attributes: { star_rating: 7.1 } });
                }
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });

        const review = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full'
        });

        expect(beatmapsetCalls).toEqual([]);
        expect(attrCalls).toEqual([]);
        expect(review.essentialsOnly).toBe(true);
        expect(review.skillsets.status).toBe('skipped');
        expect(review.beatmapAverages.metrics.stars.adjusted).toBeUndefined();
        const stored = h.store.reviews.get('2026:7933825:osu');
        expect(stored?.essentials_only).toBe(true);
        expect(stored?.upgrade_scores).toHaveLength(2);
        expect(await h.queueRedis.get(wrapDowngradeKey(jobId))).toBeNull();
    });

    it('Final Fix Wave #1: aborts remaining mod-adjusted attribute fetches if wrap:downgrade:${jobId} arrives mid-attribute enrichment', async () => {
        const scores = Array.from({ length: 6 }, (_, idx) =>
            makeScore(idx + 1, {
                mods: [{ acronym: 'DT' }],
                beatmap: {
                    id: 200 + idx,
                    beatmapset_id: 600 + idx,
                    mode: 'osu',
                    difficulty_rating: 5
                },
                beatmapset: {
                    id: 600 + idx,
                    ranked_date: '2026-04-01T00:00:00Z',
                    title: `S${idx}`,
                    artist: `A${idx}`,
                    creator: `M${idx}`
                }
            })
        );
        const jobId = wrapJobId(2026, 7933825, 'osu');
        const attrCalls: number[] = [];

        const h = buildHarness({
            fetchJsonImpl: async (path) => {
                if (path === '/users/7933825/osu') {
                    return jsonRes(makeUser(7933825, { user_achievements: [] }));
                }
                if (path.includes('/scores/best')) {
                    return jsonRes(path.includes('offset=0') ? scores : []);
                }
                if (path.startsWith('/beatmaps?')) {
                    return jsonRes({
                        beatmaps: scores.map((s) => ({
                            id: s.beatmap!.id,
                            owners: [{ id: 1, username: 'M1' }]
                        }))
                    });
                }
                if (path.startsWith('/beatmapsets/6')) {
                    const id = Number(path.split('/').pop());
                    return jsonRes({
                        id,
                        ranked_date: '2026-04-01T00:00:00Z',
                        related_tags: [],
                        beatmaps: []
                    });
                }
                if (path.endsWith('/attributes')) {
                    const bmId = Number(path.split('/')[2]);
                    attrCalls.push(bmId);
                    await h.queueRedis.set(wrapDowngradeKey(jobId), '1', 'EX', 3600);
                    return jsonRes({ attributes: { star_rating: 6.8 } });
                }
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });

        const review = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full'
        });

        expect(attrCalls.length).toBeLessThan(scores.length);
        expect(review.essentialsOnly).toBe(true);
        expect(review.skillsets.status).toBe('skipped');
        expect(review.beatmapAverages.metrics.stars.adjusted).toBeUndefined();
        const stored = h.store.reviews.get('2026:7933825:osu');
        expect(stored?.essentials_only).toBe(true);
        expect(stored?.upgrade_scores).toHaveLength(6);
        expect(await h.queueRedis.get(wrapDowngradeKey(jobId))).toBeNull();
    });

    it('reuses beatmapset.ranked_date from /beatmaps?ids[] batches in essential mode with 0 /beatmapsets/{id} calls and without poisoning full upgrade', async () => {
        const scores = [
            makeScore(1, {
                mods: [{ acronym: 'HR' }],
                beatmap: { id: 101, beatmapset_id: 500, mode: 'osu', difficulty_rating: 5 },
                beatmapset: { id: 500, title: 'S1', artist: 'A1', creator: 'M1' }
            }),
            makeScore(2, {
                mods: [{ acronym: 'DT' }],
                beatmap: { id: 102, beatmapset_id: 501, mode: 'osu', difficulty_rating: 5.5 },
                beatmapset: { id: 501, title: 'S2', artist: 'A2', creator: 'M2' }
            })
        ];
        const beatmapsetCalls: number[] = [];
        const batchCalls: number[][] = [];
        const progressEvents: WrappedJobSseEvent[] = [];

        const h = buildHarness({
            fetchJsonImpl: async (path) => {
                if (path === '/users/7933825/osu' || path === '/users/7933826/osu') {
                    const uid = Number(path.split('/')[2]);
                    return jsonRes(makeUser(uid, { user_achievements: [] }));
                }
                if (path.includes('/scores/best')) {
                    return jsonRes(path.includes('offset=0') ? scores : []);
                }
                if (path.startsWith('/beatmaps?')) {
                    const url = new URL(path, 'https://osu.ppy.sh/api/v2');
                    const ids = url.searchParams.getAll('ids[]').map(Number);
                    batchCalls.push(ids);
                    return jsonRes({
                        beatmaps: ids.map((id) => ({
                            id,
                            beatmapset_id: id === 101 ? 500 : 501,
                            owners: [{ id: 10, username: 'BatchMapper' }],
                            beatmapset: {
                                id: id === 101 ? 500 : 501,
                                ranked_date: id === 101 ? '2026-04-10T00:00:00Z' : null
                            }
                        }))
                    });
                }
                if (path === '/beatmapsets/500' || path === '/beatmapsets/501') {
                    const setId = Number(path.split('/').pop());
                    beatmapsetCalls.push(setId);
                    return jsonRes({
                        id: setId,
                        ranked_date: setId === 500 ? '2026-04-10T00:00:00Z' : null,
                        related_tags: [{ id: 1, name: 'skillset/streams', ruleset_id: 0 }],
                        beatmaps: [
                            {
                                id: setId === 500 ? 101 : 102,
                                mode: 'osu',
                                top_tag_ids: [{ tag_id: 1, count: 6 }]
                            }
                        ]
                    });
                }
                if (path.endsWith('/attributes')) {
                    return jsonRes({ attributes: { star_rating: 6.5 } });
                }
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });

        // 1) Cold essential run: 1 batch /beatmaps?ids[], 0 individual /beatmapsets/{id} calls
        const essential = await h.pipeline.execute(
            { year: 2026, userId: 7933825, mode: 'osu', detail: 'essential' },
            {
                onProgress: async (e) => {
                    progressEvents.push(e);
                }
            }
        );
        expect(essential.essentialsOnly).toBe(true);
        expect(batchCalls).toEqual([[101, 102]]);
        expect(beatmapsetCalls).toEqual([]);
        expect(h.store.beatmapsets.size).toBe(0); // Not poisoned with partial tag-less entries
        const computeEvent = progressEvents.find(
            (e): e is Extract<WrappedJobSseEvent, { type: 'progress' }> =>
                e.type === 'progress' && e.stage === 'compute'
        );
        expect(computeEvent?.checks?.find((c) => c.name === 'Ranked dates')).toEqual({
            name: 'Ranked dates',
            complete: true,
            checked: 2,
            total: 2
        });

        // 2) Second user essential run on the same maps: 0 /beatmaps? AND 0 /beatmapsets/{id} (Redis osu:bms_date hit)
        batchCalls.length = 0;
        const secondEssential = await h.pipeline.execute({
            year: 2026,
            userId: 7933826,
            mode: 'osu',
            detail: 'essential'
        });
        expect(secondEssential.essentialsOnly).toBe(true);
        expect(batchCalls).toEqual([]);
        expect(beatmapsetCalls).toEqual([]);

        // 3) Upgrade run still fetches /beatmapsets/{id} cleanly to populate skillsets
        const upgraded = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full',
            upgrade: true
        });
        expect(beatmapsetCalls.sort((a, b) => a - b)).toEqual([500, 501]);
        expect(upgraded.skillsets.status).toBe('ready');
        expect(upgraded.skillsets.rows[0]?.tag).toBe('skillset/streams');
    });

    it('batches missing ranked_date via /beatmaps?ids[] (1 rep beatmap per set, 50/batch) when owners are already cached in PG and Redis dates are cold', async () => {
        // 61 scores across 60 unique beatmapsets (first two scores share set 5000)
        const scores = Array.from({ length: 61 }, (_, i) => {
            const setId = i < 2 ? 5000 : 5000 + i - 1;
            return makeScore(i + 1, {
                mods: [],
                beatmap: { id: 8000 + i, beatmapset_id: setId, mode: 'osu', difficulty_rating: 5 },
                beatmapset: { id: setId, title: `S${setId}`, artist: 'A', creator: 'M' }
            });
        });
        const batchCalls: number[][] = [];
        const beatmapsetCalls: number[] = [];

        const h = buildHarness({
            fetchJsonImpl: async (path) => {
                if (path === '/users/7933825/osu') {
                    return jsonRes(makeUser(7933825, { user_achievements: [] }));
                }
                if (path.includes('/scores/best')) {
                    return jsonRes(path.includes('offset=0') ? scores : []);
                }
                if (path.startsWith('/beatmaps?')) {
                    const url = new URL(path, 'https://osu.ppy.sh/api/v2');
                    const ids = url.searchParams.getAll('ids[]').map(Number);
                    batchCalls.push(ids);
                    return jsonRes({
                        beatmaps: ids.map((id) => {
                            const idx = id - 8000;
                            const setId = idx < 2 ? 5000 : 5000 + idx - 1;
                            return {
                                id,
                                beatmapset_id: setId,
                                owners: [{ id: 1, username: 'CachedOwner' }],
                                beatmapset: { id: setId, ranked_date: '2026-02-01T00:00:00Z' }
                            };
                        })
                    });
                }
                if (path.startsWith('/beatmapsets/5')) {
                    beatmapsetCalls.push(Number(path.split('/').pop()));
                    return jsonRes(null, 404);
                }
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });

        // Pre-warm owners cache only (simulating PG owners hit after Redis expiry)
        await h.cacheRepo.putBeatmapOwners(
            new Map(scores.map((s) => [s.beatmap!.id!, [{ id: 1, username: 'CachedOwner' }]]))
        );

        const review = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'essential'
        });

        expect(review.essentialsOnly).toBe(true);
        expect(beatmapsetCalls).toEqual([]);
        expect(batchCalls.map((b) => b.length)).toEqual([50, 10]);
    });

    it('immediately aborts remaining /beatmapsets/{id} calls on mid-flight downgrade when ranked_date came from /beatmaps?ids[]', async () => {
        const scores = Array.from({ length: 6 }, (_, idx) =>
            makeScore(idx + 1, {
                mods: [],
                beatmap: {
                    id: 300 + idx,
                    beatmapset_id: 700 + idx,
                    mode: 'osu',
                    difficulty_rating: 5
                },
                // Deliberately omit ranked_date just like real osu! /scores/best responses
                beatmapset: {
                    id: 700 + idx,
                    title: `S${idx}`,
                    artist: `A${idx}`,
                    creator: `M${idx}`
                }
            })
        );
        const jobId = wrapJobId(2026, 7933825, 'osu');
        const beatmapsetCalls: number[] = [];

        const h = buildHarness({
            fetchJsonImpl: async (path) => {
                if (path === '/users/7933825/osu') {
                    return jsonRes(makeUser(7933825, { user_achievements: [] }));
                }
                if (path.includes('/scores/best')) {
                    return jsonRes(path.includes('offset=0') ? scores : []);
                }
                if (path.startsWith('/beatmaps?')) {
                    return jsonRes({
                        beatmaps: scores.map((s) => ({
                            id: s.beatmap!.id,
                            beatmapset_id: s.beatmap!.beatmapset_id,
                            owners: [{ id: 1, username: 'M1' }],
                            beatmapset: {
                                id: s.beatmap!.beatmapset_id,
                                ranked_date: '2026-04-01T00:00:00Z'
                            }
                        }))
                    });
                }
                if (path.startsWith('/beatmapsets/7')) {
                    const id = Number(path.split('/').pop());
                    beatmapsetCalls.push(id);
                    await h.queueRedis.set(wrapDowngradeKey(jobId), '1', 'EX', 3600);
                    return jsonRes({
                        id,
                        ranked_date: '2026-04-01T00:00:00Z',
                        related_tags: [],
                        beatmaps: []
                    });
                }
                if (path.includes('/beatmapsets/')) return jsonRes([]);
                return jsonRes(null, 404);
            }
        });

        const review = await h.pipeline.execute({
            year: 2026,
            userId: 7933825,
            mode: 'osu',
            detail: 'full'
        });

        expect(beatmapsetCalls.length).toBeLessThan(scores.length);
        expect(review.essentialsOnly).toBe(true);
        expect(review.skillsets.status).toBe('skipped');
    });
});
