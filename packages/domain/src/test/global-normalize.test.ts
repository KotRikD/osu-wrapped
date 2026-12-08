import { describe, expect, it } from 'vitest';
import {
    globalModUsage,
    globalPlayerLeaders,
    normalizeGlobalScores,
    normalizePopularBeatmapsets,
    parseOfficialScores,
    popularBeatmapUrl,
    popularGenreRankings,
    popularMapperLeaders
} from '../index.js';

const row = (pp: number, id = pp) => ({
    id: 7000000000 + id,
    user_id: 1,
    beatmap_id: id,
    ruleset_id: 0,
    pp,
    accuracy: 0.974831,
    ended_at: '2026-06-01T00:00:00Z',
    rank: 'S',
    mods: [{ acronym: 'HR' }, { acronym: 'CL' }],
    user: { username: 'Player' },
    beatmap: { version: 'Expert' },
    beatmapset: {
        title: 'Song',
        artist: 'Artist',
        covers: { cover: 'https://assets.ppy.sh/beatmaps/1/covers/cover.jpg' }
    }
});

const page = (rows: unknown[]) =>
    '<div data-props="' +
    JSON.stringify({ scores: rows }).replace(/&/g, '&amp;').replace(/"/g, '&quot;') +
    '"></div>';

describe('global-normalize', () => {
    it('parses escaped official data-props HTML and rejects changed markup', () => {
        expect(parseOfficialScores(page([row(100)]))).toEqual([row(100)]);
        expect(() => parseOfficialScores('<html>unavailable</html>')).toThrow();
        expect(parseOfficialScores(page([]))).toEqual([]);
    });

    it('filters year and ruleset, retains IDs/metadata, and keeps highest PP per player/difficulty', () => {
        const rows = [
            row(200),
            row(300, 200),
            { ...row(250, 200), user_id: 2 },
            { ...row(500), ended_at: '2025-12-31T23:59:59Z' },
            { ...row(600), ruleset_id: 3 }
        ];
        const top = normalizeGlobalScores(rows);
        expect(top.map((r) => r.pp)).toEqual([300, 250]);
        expect(top[0].scoreId).toBe(7000000200);
        expect(top[0].username).toBe('Player');
        expect(top[0].mods).toBe('HR');
        expect(Math.abs((top[0].accuracy as number) - 97.4831)).toBeLessThan(1e-10);
        expect(normalizeGlobalScores([{ ...row(100), accuracy: null }])[0].accuracy).toBeNull();
        expect(top[0].title).toBe('Song');
        expect(normalizeGlobalScores(rows, 'mania')[0].pp).toBe(600);
        expect(normalizeGlobalScores(rows, 'osu', 2025).map((r) => r.pp)).toEqual([500]);
    });

    it('ranks global player leaders with shared tie ranks across top 25', () => {
        const top = [
            { userId: 1, username: 'One', pp: 900 },
            { userId: 2, username: 'Two', pp: 800 },
            { userId: 2, username: 'Two', pp: 700 },
            { userId: 3, username: 'Three', pp: 600 },
            { userId: 3, username: 'Three', pp: 500 },
            ...Array.from({ length: 21 }, (_, i) => ({
                userId: 10 + i,
                username: 'Other',
                pp: 400 - i
            }))
        ];
        const leaders = globalPlayerLeaders({ top });
        expect(leaders).toHaveLength(5);
        expect(leaders.slice(0, 3).map((p) => [p.userId, p.count, p.rank])).toEqual([
            [2, 2, 1],
            [3, 2, 1],
            [1, 1, 3]
        ]);
        expect(leaders.some((p) => p.userId === 30)).toBe(false);
        expect(globalPlayerLeaders(null)).toEqual([]);
    });

    it('normalizes popular beatmapsets by ranking year, status, play count, and native difficulty', () => {
        const map = (id: number, plays: number, date = '2026-01-01T00:00:00Z') => ({
            id,
            play_count: plays,
            ranked_date: date,
            status: 'ranked',
            title: 'Map'
        });
        const result = normalizePopularBeatmapsets([
            map(1, 100),
            map(2, 500),
            map(2, 500),
            map(3, 900, '2025-01-01T00:00:00Z'),
            { ...map(4, 1000), status: 'loved' }
        ]);
        expect(result.map((r) => [r.id, r.plays])).toEqual([
            [2, 500],
            [1, 100]
        ]);
        expect(
            normalizePopularBeatmapsets([map(3, 900, '2025-01-01T00:00:00Z')], 'osu', 2025)
        ).toHaveLength(1);

        const nativeMap = {
            id: 1,
            status: 'ranked',
            ranked_date: '2026-01-01T00:00:00Z',
            play_count: 900,
            beatmaps: [
                { id: 10, mode: 'osu', playcount: 100 },
                { id: 11, mode: 'osu', playcount: 300 },
                { id: 12, mode: 'mania', playcount: 900 },
                { id: 13, mode: 'osu', convert: true, playcount: 1000 }
            ]
        };
        expect(normalizePopularBeatmapsets([nativeMap], 'osu')[0].beatmapId).toBe(11);
        expect(normalizePopularBeatmapsets([nativeMap], 'mania')[0].beatmapId).toBe(12);
    });

    it('ranks popular mapper leaders, global mod usage, and ranked genres', () => {
        const popularBeatmapsets = [
            { id: 1, creatorId: 1, creator: 'A' },
            { id: 2, creatorId: 1, creator: 'A' },
            { id: 2, creatorId: 1, creator: 'A' },
            { id: 3, creatorId: 2, creator: 'B' },
            { id: 4, creatorId: 3, creator: 'C' },
            { id: 5, creatorId: null, creator: 'Unknown' }
        ];
        expect(
            popularMapperLeaders({ popularBeatmapsets }).map((m) => [m.userId, m.count, m.rank])
        ).toEqual([
            [1, 2, 1],
            [2, 1, 2],
            [3, 1, 2]
        ]);
        expect(popularMapperLeaders(null)).toEqual([]);

        const modResult = globalModUsage({
            top: [
                { mods: 'HD, HR, HD, CL' },
                { mods: [{ acronym: 'HR' }, { acronym: 'DT' }] },
                { mods: 'CL' },
                { mods: 'NC, DT' }
            ]
        });
        expect(modResult[0].mod).toBe('HR');
        expect(modResult[0].count).toBe(2);
        expect(modResult[0].percentage).toBe(50);
        expect(modResult.find((r) => r.mod === 'DT')?.count).toBe(1);
        expect(modResult.find((r) => r.mod === 'NM')?.count).toBe(1);
        expect(modResult.some((r) => r.mod === 'CL')).toBe(false);
        expect(globalModUsage(null)).toEqual([]);

        const ranks = popularGenreRankings({
            rankedGenres: {
                totalSets: 100,
                rows: [
                    { id: 5, count: 60 },
                    { id: 10, count: 20 },
                    { id: null, count: 20 }
                ]
            }
        });
        expect(ranks[0].name).toBe('Pop');
        expect(ranks[0].count).toBe(60);
        expect(ranks[0].percentage).toBe(60);
        expect(ranks[1].rank).toBe(2);
        expect(ranks[2].rank).toBe(2);
        expect(ranks.some((r) => r.name === 'Unknown genre')).toBe(true);

        for (const mode of ['osu', 'taiko', 'fruits', 'mania'] as const) {
            expect(popularBeatmapUrl({ id: 123, beatmapId: 456 }, mode)).toBe(
                'https://osu.ppy.sh/beatmapsets/123#' + mode + '/456'
            );
        }
        expect(popularBeatmapUrl({ id: 123, beatmapId: null }, 'mania')).toBe(
            'https://osu.ppy.sh/beatmapsets/123#mania'
        );
    });
});
