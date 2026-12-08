import { describe, expect, it } from 'vitest';
import { selectedUniqueCounts, summarize, uniqueCountText, uniqueCounts } from '../index.js';

const score = (i: number) => ({
    id: i,
    ended_at: '2026-01-01T00:00:00Z',
    pp: i === 30 ? null : 100 + i,
    accuracy: 0.98,
    passed: true,
    mods: [],
    beatmap: { id: i, owners: [{ id: i, username: 'Guest ' + i }] },
    beatmapset: { id: i, creator: 'Host', user_id: 999, artist: 'Artist ' + i }
});

describe('unique-counts', () => {
    it('computes unique totals across every deduplicated score beyond top 25 and top 10', () => {
        const scores = Array.from({ length: 30 }, (_, i) => score(i + 1));
        scores.push(scores[0], { ...score(100), ended_at: '2025-01-01T00:00:00Z' });
        const result = summarize({ id: 42, username: 'Player' }, scores, 'osu');
        expect(result.top).toHaveLength(25);
        expect(result.mappers).toHaveLength(10);
        expect(result.artists).toHaveLength(10);
        expect(result.uniqueCounts).toEqual({
            mappers: 30,
            artists: 30,
            beatmaps: 30,
            mapsets: 30
        });
    });

    it('deduplicates difficulty and collaborator IDs and handles host fallback', () => {
        const a = score(1);
        const b = { ...score(2), beatmap: a.beatmap, beatmapset: a.beatmapset };
        const c = {
            ...score(3),
            beatmap: {
                id: 3,
                owners: [
                    { id: 1, username: 'Guest 1' },
                    { id: 1, username: 'Guest 1' },
                    { id: 2, username: 'Guest 2' }
                ]
            },
            beatmapset: a.beatmapset
        };
        expect(summarize({}, [a, b, c], 'osu').uniqueCounts).toEqual({
            mappers: 2,
            artists: 1,
            beatmaps: 2,
            mapsets: 1
        });
        expect(selectedUniqueCounts([a, b, c])).toEqual(uniqueCounts([a, b, c]));
        expect(uniqueCountText({}, 'mappers')).toBe('');
        expect(
            uniqueCountText(
                { uniqueCounts: { mappers: 1, artists: 0, beatmaps: 1, mapsets: 1 } },
                'mappers'
            )
        ).toBe('1 unique mapper');
        expect(
            uniqueCountText(
                { uniqueCounts: { mappers: 1, artists: 2, beatmaps: 1, mapsets: 2 } },
                'plays'
            )
        ).toBe('2 unique mapsets');
    });
});
