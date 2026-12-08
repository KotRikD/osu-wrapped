import type { MappingMostPopular, MappingStats } from '@osu-wrapped/contracts';
import { inUtcYear, isFiniteNumber, isPositiveInt } from './runtime-helpers.js';
import type { DomainBeatmapsetInput } from './types.js';

const IDENTIFIED_GENRE_IDS = new Set([2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14]);

/** Compute mapping submission counts, lifetime plays, genre variety, and most popular mapset. */
export function mappingCounts(
    rows: ReadonlyArray<DomainBeatmapsetInput>,
    userId: number,
    year = 2026
): Extract<MappingStats, { status: 'ready' }> {
    const sets = new Map<number, DomainBeatmapsetInput>();
    for (const row of rows) {
        if (
            isPositiveInt(row.id) &&
            row.user_id === userId &&
            inUtcYear(row.submitted_date, year)
        ) {
            sets.set(row.id, row);
        }
    }

    const list = [...sets.values()];
    const popular = [...list].sort(
        (a, b) =>
            (isFiniteNumber(b.play_count) ? b.play_count : 0) -
                (isFiniteNumber(a.play_count) ? a.play_count : 0) ||
            (a.id as number) - (b.id as number)
    )[0];

    const mostPopular: MappingMostPopular | null = popular
        ? {
              id: popular.id as number,
              title: popular.title || 'Untitled mapset',
              artist: popular.artist || 'Unknown artist',
              status: popular.status ?? undefined,
              cover: popular.covers?.['cover@2x'] || popular.covers?.cover || null,
              plays: isFiniteNumber(popular.play_count) ? popular.play_count : 0,
              previewUrl: 'https://b.ppy.sh/preview/' + popular.id + '.mp3'
          }
        : null;

    const playCounts = list.map((row) => row.play_count);
    const totalPlays = playCounts.every(
        (value): value is number =>
            typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    )
        ? playCounts.reduce((sum, value) => sum + value, 0)
        : null;

    const genreCount = new Set(
        list
            .map((row) => Number(row.genre?.id ?? row.genre_id))
            .filter((id) => IDENTIFIED_GENRE_IDS.has(id))
    ).size;

    return {
        status: 'ready',
        genreCount,
        created: sets.size,
        totalPlays,
        ranked: list.filter((row) => row.status === 'ranked').length,
        mostPopular
    };
}
