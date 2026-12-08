import { describe, expect, it } from 'vitest';
import { difficultyMappers, mapperCredits, rankDifficultyMappers, summarize } from '../index.js';

const score = (id: number, owners?: Array<{ id: number; username: string }>) => ({
    id,
    ended_at: '2026-01-01T00:00:00Z',
    passed: true,
    pp: 100,
    accuracy: 0.99,
    mods: [],
    beatmap: { id, ...(owners === undefined ? {} : { owners }) },
    beatmapset: { id: 100 + id, creator: 'Host', user_id: 1, artist: 'Artist' }
});

describe('mapper-credits', () => {
    it('replaces hosts with guest credits, deduplicates collaborators, and falls back when empty', () => {
        const rows = [
            score(1, [
                { id: 2, username: 'Guest' },
                { id: 2, username: 'Guest' },
                { id: 3, username: 'Collaborator' }
            ]),
            score(2, [{ id: 2, username: 'Guest' }]),
            score(3, []),
            score(4, [{ id: 0, username: 'invalid' }])
        ];
        expect(mapperCredits(rows[0])).toEqual(difficultyMappers(rows[0]));
        const result = summarize({}, [...rows, rows[0]], 'osu');
        expect(result.mappers).toEqual([
            { name: 'Guest', userId: 2, count: 2 },
            { name: 'Host', userId: 1, count: 2 },
            { name: 'Collaborator', userId: 3, count: 1 }
        ]);
        expect(result.sampleCount).toBe(4);
        expect(result.club?.matches.some((row) => row.id === 'loyalist')).toBe(true);
    });

    it('uses stable user IDs rather than merging equal display names', () => {
        const result = summarize(
            {},
            [
                score(1, [{ id: 2, username: '[deleted user]' }]),
                score(2, [{ id: 3, username: '[deleted user]' }])
            ],
            'osu'
        );
        expect(result.mappers).toHaveLength(2);
        expect(rankDifficultyMappers([score(1, [])])).toEqual([
            { name: 'Host', userId: 1, count: 1 }
        ]);
    });

    it('tracks Mapper Loyalists across hosts and Wanderers using unique guest mappers', () => {
        const loyal = Array.from({ length: 8 }, (_, i) => ({
            ...score(i + 1, [
                { id: i < 3 ? 20 : 100 + i, username: i < 3 ? 'Guest' : 'Mapper ' + i }
            ]),
            beatmapset: {
                id: i + 1,
                creator: 'Host ' + i,
                user_id: 1000 + i,
                artist: 'Artist ' + i
            }
        }));
        const loyalResult = summarize({}, loyal, 'osu');
        const match = loyalResult.club?.matches.find((row) => row.id === 'loyalist');
        expect(match).toBeDefined();
        expect(match?.reason).toMatch(/3 of 8/);

        const unrelated = Array.from({ length: 10 }, (_, i) =>
            score(i + 1, [{ id: 100 + i, username: 'Guest ' + i }])
        );
        expect(
            summarize({}, unrelated, 'osu').club?.matches.some((row) => row.id === 'loyalist')
        ).toBe(false);

        const wanderRows = Array.from({ length: 20 }, (_, i) => ({
            ...score(i + 1, [{ id: 100 + (i % 10), username: 'Guest ' + (i % 10) }]),
            beatmapset: { id: i + 1, creator: 'One host', user_id: 1, artist: 'Artist ' + i }
        }));
        const wanderResult = summarize({}, wanderRows, 'osu');
        const wanderMatch = wanderResult.club?.matches.find((row) => row.id === 'wanderer');
        expect(wanderMatch).toBeDefined();
        expect(wanderMatch?.reason).toMatch(/10 difficulty mappers/);

        const singleGuest = wanderRows.map((s) => ({
            ...s,
            beatmap: { ...s.beatmap, owners: [{ id: 2, username: 'Same guest' }] },
            beatmapset: { ...s.beatmapset, user_id: s.id, creator: 'Host ' + s.id }
        }));
        expect(
            summarize({}, singleGuest, 'osu').club?.matches.some((row) => row.id === 'wanderer')
        ).toBe(false);
    });
});
