import { describe, expect, it } from 'vitest';
import {
    AdminUsersResponseSchema,
    ClubCommunityStatsSchema,
    DetailLevelSchema,
    GameModeSchema,
    GlobalStatsResponseSchema,
    MappingStatsSchema,
    PublicCountResponseSchema,
    ReleaseStatusSchema,
    SiteSettingsSchema,
    SiteSettingsUpdateSchema,
    WrappedJobRequestSchema,
    WrappedJobSseEventSchema,
    WrappedJobStatusSchema,
    WrappedReviewSchema
} from '../index.js';

function createSampleReview() {
    return {
        year: 2026,
        mode: 'osu' as const,
        generatedAt: '2026-12-01T12:00:00.000Z',
        essentialsOnly: false,
        user: {
            id: 7933825,
            username: 'ronaldonater',
            avatar: 'https://a.ppy.sh/7933825',
            country: 'US',
            pp: 5432.1,
            rank: 12345
        },
        months: Array.from({ length: 12 }, (_, month) => ({
            month,
            count: month === 0 ? 100 : 0,
            available: true
        })),
        playcount: 100,
        replayViews: 42,
        medals: 3,
        accuracy: 98.75,
        combo: 1234,
        comboScoreId: 987654321,
        comboScore: {
            id: 987654321,
            title: 'No title',
            artist: 'Reol',
            creator: 'VINXIS',
            version: "jieusieu's Lemur",
            cover: 'https://assets.ppy.sh/beatmaps/320118/covers/cover@2x.jpg'
        },
        favoriteMod: {
            mods: ['HD', 'DT'],
            count: 12,
            total: 20
        },
        modUsage: [
            {
                mod: 'HD',
                count: 15,
                total: 20,
                percentage: 75,
                rank: 1
            }
        ],
        club: {
            id: 'overdrive',
            baseStrength: 80,
            evidenceCount: 20,
            evidenceWeight: 1,
            strength: 80,
            reason: '12 of 20 selected scores use DT or NC.',
            support: 0.6,
            total: 20,
            provisional: false,
            sampleNote: null,
            secondary: {
                id: 'afterdark',
                baseStrength: 75,
                evidenceCount: 20,
                evidenceWeight: 1,
                strength: 75,
                reason: '15 of 20 selected scores use HD or FL.',
                support: 0.75
            },
            matches: [
                {
                    id: 'overdrive',
                    baseStrength: 80,
                    evidenceCount: 20,
                    evidenceWeight: 1,
                    strength: 80,
                    reason: '12 of 20 selected scores use DT or NC.',
                    support: 0.6
                }
            ],
            badge: null
        },
        clubCommunity: {
            status: 'ready' as const,
            total: 50,
            year: 2026,
            mode: 'osu' as const,
            rulesVersion: '2026-v29',
            updatedAt: '2026-12-01T12:00:00.000Z',
            clubs: [{ id: 'overdrive', count: 10, percentage: 20 }]
        },
        top: [
            {
                id: 987654321,
                bpm: 200,
                replayAvailable: true,
                beatmapId: 714001,
                previewUrl: 'https://b.ppy.sh/preview/320118.mp3',
                title: 'No title',
                artist: 'Reol',
                creator: 'VINXIS',
                version: "jieusieu's Lemur",
                pp: 410.5,
                accuracy: 98.75,
                combo: 1234,
                fullCombo: true,
                rank: 'S',
                date: '2026-06-15T10:00:00.000Z',
                mods: 'HD, DT',
                cover: 'https://assets.ppy.sh/beatmaps/320118/covers/cover@2x.jpg'
            }
        ],
        mappers: [{ name: 'VINXIS', userId: 4452992, count: 5 }],
        artists: [
            {
                name: 'Reol',
                count: 5,
                previewUrl: 'https://b.ppy.sh/preview/320118.mp3',
                cover: 'https://assets.ppy.sh/beatmaps/320118/covers/cover@2x.jpg'
            }
        ],
        uniqueCounts: {
            mappers: 10,
            artists: 12,
            beatmaps: 18,
            mapsets: 17
        },
        skillsets: {
            status: 'ready' as const,
            total: 20,
            checked: 20,
            tagged: 18,
            rows: [
                {
                    tag: 'skillset/jumps',
                    name: 'Jumps',
                    count: 14,
                    maps: [
                        {
                            id: 714001,
                            setId: 320118,
                            title: 'No title',
                            artist: 'Reol',
                            creator: 'VINXIS',
                            version: "jieusieu's Lemur",
                            cover: 'https://assets.ppy.sh/beatmaps/320118/covers/cover@2x.jpg',
                            count: 1
                        }
                    ],
                    percentage: 70
                }
            ]
        },
        beatmapAverages: {
            total: 20,
            mode: 'osu' as const,
            metrics: {
                stars: { base: { value: 6.2, count: 20 }, adjusted: { value: 7.4, count: 20 } },
                ar: { base: { value: 9.3, count: 20 }, adjusted: { value: 10.3, count: 20 } },
                hp: { base: { value: 5.5, count: 20 }, adjusted: { value: 5.5, count: 20 } },
                bpm: { base: { value: 180, count: 20 }, adjusted: { value: 240, count: 20 } },
                od: { base: { value: 8.8, count: 20 }, adjusted: { value: 9.8, count: 20 } },
                length: { base: { value: 140, count: 20 }, adjusted: { value: 105, count: 20 } },
                cs: { base: { value: 4.0, count: 20 }, adjusted: { value: 4.0, count: 20 } }
            }
        },
        favoriteScoreMaps: {
            mappers: [
                [
                    {
                        id: 714001,
                        setId: 320118,
                        title: 'No title',
                        artist: 'Reol',
                        creator: 'VINXIS',
                        version: "jieusieu's Lemur",
                        cover: 'https://assets.ppy.sh/beatmaps/320118/covers/cover@2x.jpg'
                    }
                ]
            ],
            artists: [
                [
                    {
                        id: 714001,
                        setId: 320118,
                        title: 'No title',
                        artist: 'Reol',
                        creator: 'VINXIS',
                        version: "jieusieu's Lemur",
                        cover: 'https://assets.ppy.sh/beatmaps/320118/covers/cover@2x.jpg'
                    }
                ]
            ]
        },
        sampleCount: 20,
        passedCount: 20,
        coverage: 'All score statistics use deduplicated 2026 scores.',
        mapping: {
            status: 'ready' as const,
            genreCount: 2,
            created: 3,
            totalPlays: 1200,
            ranked: 1,
            mostPopular: {
                id: 2479183,
                title: 'Sample Mapset',
                artist: 'Artist',
                status: 'ranked',
                cover: 'https://assets.ppy.sh/beatmaps/2479183/covers/cover.jpg',
                plays: 1000,
                previewUrl: 'https://b.ppy.sh/preview/2479183.mp3'
            },
            updatedAt: '2026-12-01T12:00:00.000Z'
        },
        rarestMedalStatus: 'available' as const,
        rarestMedal: {
            id: 42,
            name: '5-Star Pass',
            description: 'Pass a 5-star beatmap',
            image: 'https://assets.ppy.sh/medals/web/all-secret-5star.png',
            rarityPercent: 12.34,
            url: 'https://osekai.net/medals/?medal=42',
            earnedAt: '2026-04-01T00:00:00.000Z'
        },
        medalRarityUpdatedAt: '2026-12-01T10:00:00.000Z'
    };
}

describe('@osu-wrapped/contracts', () => {
    it('accepts only the 4 osu! game modes', () => {
        for (const mode of ['osu', 'taiko', 'fruits', 'mania']) {
            expect(GameModeSchema.parse(mode)).toBe(mode);
        }
        expect(() => GameModeSchema.parse('catch')).toThrow();
        expect(DetailLevelSchema.parse('full')).toBe('full');
        expect(DetailLevelSchema.parse('essential')).toBe('essential');
        expect(() => DetailLevelSchema.parse('minimal')).toThrow();
    });

    it('validates site settings notice length 1..500', () => {
        expect(
            SiteSettingsUpdateSchema.safeParse({
                generationPaused: false,
                maintenance: false,
                noticeEnabled: true,
                message: 'Short notice'
            }).success
        ).toBe(true);
        expect(
            SiteSettingsUpdateSchema.safeParse({
                generationPaused: false,
                maintenance: false,
                noticeEnabled: true,
                message: 'x'.repeat(501)
            }).success
        ).toBe(false);
        expect(
            SiteSettingsUpdateSchema.safeParse({
                generationPaused: false,
                maintenance: false,
                noticeEnabled: true,
                message: '   '
            }).success
        ).toBe(false);
    });

    it('discriminates SSE queue events (queued, progress, complete, error)', () => {
        const review = createSampleReview();

        expect(
            WrappedJobSseEventSchema.parse({
                type: 'queued',
                jobId: 'wrap:2026:123:osu',
                position: 3,
                totalQueued: 10,
                estimatedWaitSec: 18
            }).type
        ).toBe('queued');

        expect(
            WrappedJobSseEventSchema.parse({
                type: 'progress',
                jobId: 'wrap:2026:123:osu',
                stage: 'enrich',
                message: 'Fetching community skillset tags',
                checks: [{ name: 'Community user tags', complete: false, checked: 5, total: 20 }]
            }).type
        ).toBe('progress');

        expect(
            WrappedJobSseEventSchema.parse({
                type: 'complete',
                jobId: 'wrap:2026:123:osu',
                review
            }).type
        ).toBe('complete');

        expect(
            WrappedJobSseEventSchema.parse({
                type: 'error',
                jobId: 'wrap:2026:123:osu',
                message: 'osu! API rate limited',
                statusCode: 429,
                retryAfterSec: 60
            }).type
        ).toBe('error');

        expect(() =>
            WrappedJobSseEventSchema.parse({
                type: 'unknown',
                jobId: 'wrap:2026:123:osu'
            })
        ).toThrow();

        expect(WrappedJobRequestSchema.parse({ mode: 'mania', detail: 'essential' })).toEqual({
            mode: 'mania',
            detail: 'essential'
        });

        expect(
            WrappedJobStatusSchema.parse({
                jobId: 'wrap:2026:123:osu',
                mode: 'osu',
                detail: 'full',
                status: 'queued',
                position: 1,
                totalQueued: 4,
                estimatedWaitSec: 8
            }).status
        ).toBe('queued');
    });

    it('validates review, community, mapping, global stats, and admin response schemas', () => {
        const review = createSampleReview();
        expect(WrappedReviewSchema.parse(review).user.username).toBe('ronaldonater');

        expect(ClubCommunityStatsSchema.parse({ status: 'unavailable' }).status).toBe(
            'unavailable'
        );
        expect(ClubCommunityStatsSchema.parse({ status: 'collecting', minimum: 1 }).status).toBe(
            'collecting'
        );

        expect(MappingStatsSchema.parse({ status: 'pending' }).status).toBe('pending');
        expect(MappingStatsSchema.parse({ status: 'unavailable', checkedPages: 2 }).status).toBe(
            'unavailable'
        );

        expect(
            GlobalStatsResponseSchema.parse({
                year: 2026,
                mode: 'osu',
                top: [
                    {
                        scoreId: 555,
                        bpm: 200,
                        replayAvailable: true,
                        previewUrl: null,
                        userId: 123,
                        username: 'Player',
                        beatmapId: 456,
                        title: 'Song',
                        artist: 'Artist',
                        version: 'Insane',
                        creator: 'Mapper',
                        cover: null,
                        pp: 1400,
                        combo: 1000,
                        fullCombo: true,
                        accuracy: 99.5,
                        mods: 'HDDT',
                        rank: 'SH',
                        date: '2026-08-01T00:00:00.000Z'
                    }
                ],
                popularBeatmapsets: [],
                rankedGenres: {
                    rows: [{ id: 5, count: 100 }],
                    totalSets: 100,
                    updatedAt: '2026-12-01T00:00:00.000Z'
                },
                rankedMappers: {
                    totalSets: 100,
                    totalMappers: 40,
                    top: [{ userId: 1, username: 'Mapper', count: 5, rank: 1 }],
                    updatedAt: '2026-12-01T00:00:00.000Z',
                    coverage: 'Currently ranked 2026 mapsets.'
                },
                source: 'osu!',
                sourceUrl: 'https://osu.ppy.sh/rankings/top-plays/osu',
                updatedAt: '2026-12-01T00:00:00.000Z',
                coverage: '2026 plays within top 1,000 PP rankings.'
            }).mode
        ).toBe('osu');

        expect(
            SiteSettingsSchema.parse({
                generationPaused: false,
                maintenance: false,
                seasonClosed: false,
                noticeEnabled: false,
                message: 'Scheduled maintenance.',
                siteSettingsAt: 1700000000000
            }).seasonClosed
        ).toBe(false);

        expect(
            ReleaseStatusSchema.parse({
                allowed: true,
                authenticated: true,
                admin: true,
                owner: true,
                publicAccess: false,
                countdownEnabled: true,
                scheduledRelease: false,
                maintenance: false,
                seasonClosed: false,
                generationPaused: false,
                siteSettingsAt: 1700000000000,
                notice: '',
                releaseAt: '2026-11-29T00:00:00.000Z',
                serverNow: 1700000000000
            }).owner
        ).toBe(true);

        expect(
            AdminUsersResponseSchema.parse({
                users: [{ id: 7933825, username: 'ronaldonater', owner: true }]
            }).users
        ).toHaveLength(1);

        expect(
            PublicCountResponseSchema.parse({
                count: 42,
                maintenance: false,
                seasonClosed: false,
                generationPaused: false,
                siteSettingsAt: 1700000000000,
                notice: ''
            }).count
        ).toBe(42);
    });

    it('accepts demo user id 0, essentialsOnly, and mapping-only zero-score reviews', () => {
        const base = createSampleReview();
        const mappingOnly = {
            ...base,
            demo: true,
            essentialsOnly: true,
            user: { ...base.user, id: 0, avatar: undefined },
            playcount: null,
            replayViews: null,
            medals: null,
            accuracy: null,
            combo: null,
            comboScoreId: null,
            comboScore: null,
            favoriteMod: null,
            modUsage: [],
            club: null,
            clubCommunity: undefined,
            top: [],
            mappers: [],
            artists: [],
            uniqueCounts: { mappers: 0, artists: 0, beatmaps: 0, mapsets: 0 },
            skillsets: { status: 'skipped' as const, total: 0, checked: 0, tagged: 0, rows: [] },
            beatmapAverages: {
                total: 0,
                mode: 'osu' as const,
                metrics: {
                    stars: { base: { value: null, count: 0 } },
                    ar: { base: { value: null, count: 0 } },
                    hp: { base: { value: null, count: 0 } },
                    bpm: { base: { value: null, count: 0 } },
                    od: { base: { value: null, count: 0 } },
                    length: { base: { value: null, count: 0 } },
                    cs: { base: { value: null, count: 0 } }
                }
            },
            favoriteScoreMaps: { mappers: [], artists: [] },
            sampleCount: 0,
            passedCount: 0
        };

        expect(WrappedReviewSchema.parse(mappingOnly).user.id).toBe(0);
        expect(WrappedJobRequestSchema.parse({})).toEqual({ detail: 'full' });
        expect(() => WrappedJobRequestSchema.parse({ playerLookup: 'bad/user?name' })).toThrow();
    });
});
