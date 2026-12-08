import { describe, expect, it } from 'vitest';
import { favoriteScoreMaps, summarize } from '../index.js';

const score = (id: number, pp: number | null, owner = 2, artist = 'Artist') => ({
    id,
    ended_at: '2026-02-01',
    passed: true,
    accuracy: 0.99,
    pp,
    mods: [],
    beatmap: {
        id,
        version: 'Diff ' + id,
        owners: [{ id: owner, username: 'Mapper ' + owner }]
    },
    beatmapset: {
        id: 100 + id,
        title: 'Map ' + id,
        creator: 'Host',
        user_id: 1,
        artist
    }
});

describe('favorite-score-maps', () => {
    it('covers the full sample, matches guest credits, and keeps collaborators', () => {
        const scores = Array.from({ length: 29 }, (_, i) => score(i + 1, 200 - i));
        scores[28].beatmap.owners.push({ id: 3, username: 'Mapper 3' });
        const data = summarize({}, scores, 'mania');
        const i = data.mappers.findIndex((row) => row.userId === 2);
        const j = data.mappers.findIndex((row) => row.userId === 3);

        expect(data.top).toHaveLength(25);
        expect(data.favoriteScoreMaps.mappers[i]).toHaveLength(29);
        expect(data.favoriteScoreMaps.mappers[j][0].id).toBe(29);
        expect(data.favoriteScoreMaps.mappers[j][0].creator).toBe('Mapper 2, Mapper 3');
        expect(data.favoriteScoreMaps.artists[0]).toHaveLength(29);
    });

    it('keeps highest PP per difficulty, includes no-PP scores, and separates artists', () => {
        const low = score(1, 50);
        const high = {
            ...score(2, 100),
            beatmap: { ...score(1, 100).beatmap, version: 'Highest PP' }
        };
        const data = summarize({}, [low, high, score(3, null, 2, 'Other')], 'osu');
        expect(data.favoriteScoreMaps.mappers[0]).toHaveLength(2);
        expect(data.favoriteScoreMaps.mappers[0][0].version).toBe('Highest PP');
        const i = data.artists.findIndex((row) => row.name === 'Other');
        expect(data.favoriteScoreMaps.artists[i][0].id).toBe(3);
    });

    it('breaks equal mapper and artist counts using highest associated PP across the full selection', () => {
        const a = score(1, 50, 2, 'Alpha');
        const z = score(2, 500, 3, 'Zulu');
        const missing = score(3, null, 4, 'Missing');
        const data = summarize({}, [a, z, missing], 'osu');

        expect(data.mappers.map((row) => row.userId)).toEqual([3, 2, 4]);
        expect(data.artists.map((row) => row.name)).toEqual(['Zulu', 'Alpha', 'Missing']);
        expect(data.favoriteScoreMaps.mappers[0][0].id).toBe(2);
        expect(data.favoriteScoreMaps.artists[0][0].id).toBe(2);

        const more = score(4, 1, 2, 'Alpha');
        const counted = summarize({}, [a, z, missing, more], 'osu');
        expect(counted.mappers[0].userId).toBe(2);
        expect(counted.artists[0].name).toBe('Alpha');

        const exact = summarize({}, [score(5, 100, 2, 'Alpha'), score(6, 100, 3, 'Zulu')], 'osu');
        expect(exact.artists.map((row) => row.name)).toEqual(['Alpha', 'Zulu']);
        expect(favoriteScoreMaps([], [], [])).toEqual({ mappers: [], artists: [] });
    });
});
