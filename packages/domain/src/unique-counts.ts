import type { UniqueCounts } from '@osu-wrapped/contracts';
import { difficultyMappers, mapperKey } from './mapper-credits.js';
import { isPositiveInt } from './runtime-helpers.js';
import type { DomainScoreInput } from './types.js';

/** Count unique mappers, artists, beatmaps, and mapsets across selected scores. */
export function selectedUniqueCounts(scores: ReadonlyArray<DomainScoreInput>): UniqueCounts {
    const mappers = new Set<string>();
    const artists = new Set<string>();
    const beatmaps = new Set<number>();
    const mapsets = new Set<number>();

    for (const score of scores) {
        for (const mapper of difficultyMappers(score)) {
            mappers.add(mapperKey(mapper));
        }
        const artist = score.beatmapset?.artist;
        if (typeof artist === 'string' && artist.trim()) {
            artists.add(artist);
        }
        const map = score.beatmap?.id ?? score.beatmap_id;
        const set = score.beatmapset?.id ?? score.beatmap?.beatmapset_id;
        if (isPositiveInt(map)) {
            beatmaps.add(map);
        }
        if (isPositiveInt(set)) {
            mapsets.add(set);
        }
    }

    return {
        mappers: mappers.size,
        artists: artists.size,
        beatmaps: beatmaps.size,
        mapsets: mapsets.size
    };
}

/** Alias for selectedUniqueCounts. */
export const uniqueCounts = selectedUniqueCounts;

/** Format a human-readable unique count label for slides and panels. */
export function uniqueCountText(
    data: { uniqueCounts?: Partial<UniqueCounts> | null } | null | undefined,
    kind: 'plays' | 'mappers' | 'artists'
): string {
    const counts = data?.uniqueCounts;
    const valid = (value: unknown): value is number =>
        typeof value === 'number' && Number.isInteger(value) && value >= 0;
    if (kind === 'plays') {
        if (!valid(counts?.mapsets)) {
            return '';
        }
        const noun = counts.mapsets === 1 ? 'mapset' : 'mapsets';
        return `${counts.mapsets} unique ${noun}`;
    }
    const value = counts?.[kind];
    if (!valid(value)) {
        return '';
    }
    const noun = value === 1 ? kind.slice(0, -1) : kind;
    return `${value} unique ${noun}`;
}
