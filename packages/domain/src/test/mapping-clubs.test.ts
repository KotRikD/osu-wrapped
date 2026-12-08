import { describe, expect, it } from 'vitest';
import type { MappingStats } from '@osu-wrapped/contracts';
import {
    MAPPING_CLUBS,
    MAPPING_CLUB_RULES_VERSION,
    assignMappingClub,
    mappingClubArtwork,
    mappingClubMatches
} from '../index.js';

const mapping = (extra: Record<string, unknown> = {}): MappingStats =>
    ({
        status: 'ready',
        created: 2,
        ranked: 0,
        totalPlays: 0,
        genreCount: 0,
        mostPopular: null,
        ...extra
    }) as MappingStats;

describe('mapping-clubs', () => {
    it('exports expected rules version and all six mapping clubs qualifying at documented thresholds', () => {
        expect(MAPPING_CLUB_RULES_VERSION).toBe('mapping-2026-v1');
        expect(MAPPING_CLUBS).toHaveLength(6);

        const cases = {
            ranked: { ranked: 3 },
            soundtrack: { totalPlays: 100000 },
            breakthrough: { ranked: 1 },
            factory: { created: 10 },
            gems: { created: 5 },
            draft: { created: 1 }
        };
        for (const [id, stats] of Object.entries(cases)) {
            expect(mappingClubMatches(mapping(stats)).some((c) => c.id === id)).toBe(true);
        }

        expect(
            assignMappingClub(
                mapping({ created: 10, ranked: 3, totalPlays: 100000, genreCount: 5 })
            )?.id
        ).toBe('soundtrack');
        expect(
            assignMappingClub(mapping({ created: 4, totalPlays: 99999, genreCount: 4 }))?.id
        ).toBe('draft');
        expect(assignMappingClub(mapping({ created: 0 }))).toBeNull();
        expect(assignMappingClub({ status: 'unavailable' })).toBeNull();
    });

    it('rejects missing playcount/genre metadata and excludes legacy Genre Architects', () => {
        const value = mapping({ created: 10, ranked: 0, totalPlays: null });
        expect(mappingClubMatches(value).map((c) => c.id)).toEqual(['factory', 'gems', 'draft']);
        expect(assignMappingClub(mapping({ ranked: 1 }))?.id).toBe('breakthrough');
        expect(assignMappingClub(mapping({ ranked: 0, genreCount: 10 }))?.id).toBe('draft');
        expect(MAPPING_CLUBS.some((club) => (club.id as string) === 'genres')).toBe(false);
        expect(
            mappingClubMatches(mapping({ ranked: 3 })).some((club) => club.id === 'breakthrough')
        ).toBe(true);
    });

    it('provides centered vector artwork paths for every mapping club', () => {
        for (const club of MAPPING_CLUBS) {
            const art = mappingClubArtwork(club.id);
            expect(art.path.length).toBeGreaterThan(0);
            expect(typeof art.x).toBe('number');
            expect(typeof art.y).toBe('number');
        }
    });
});
