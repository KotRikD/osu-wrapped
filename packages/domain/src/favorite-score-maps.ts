import type {
    ArtistSummary,
    FavoriteScoreMaps,
    MapperCreditSummary,
    SelectedBeatmapEntry
} from '@osu-wrapped/contracts';
import { difficultyMappers } from './mapper-credits.js';
import { isFiniteNumber, isPositiveInt } from './runtime-helpers.js';
import type { DomainScoreInput } from './types.js';

interface RankedSelectedMap extends SelectedBeatmapEntry {
    pp: number;
}

function mapsFor(matches: ReadonlyArray<DomainScoreInput>): SelectedBeatmapEntry[] {
    const maps = new Map<number, RankedSelectedMap>();
    for (const score of matches) {
        const id = score.beatmap?.id ?? score.beatmap_id;
        if (!isPositiveInt(id)) {
            continue;
        }
        const previous = maps.get(id);
        const pp = isFiniteNumber(score.pp) ? score.pp : -Infinity;
        if (previous && previous.pp >= pp) {
            continue;
        }
        const set = score.beatmapset || {};
        maps.set(id, {
            id,
            setId: set.id ?? score.beatmap?.beatmapset_id,
            title: set.title || 'Unknown beatmap',
            artist: set.artist || 'Unknown artist',
            creator:
                difficultyMappers(score)
                    .map((mapper) => mapper.name)
                    .join(', ') ||
                set.creator ||
                'Unknown mapper',
            version: score.beatmap?.version || 'Unknown difficulty',
            cover: set.covers?.['cover@2x'] || set.covers?.cover || null,
            pp
        });
    }
    return [...maps.values()].sort((a, b) => b.pp - a.pp).map(({ pp: _pp, ...map }) => map);
}

/** Group unique selected difficulties for each top mapper and artist, sorted by highest PP. */
export function favoriteScoreMaps(
    scores: ReadonlyArray<DomainScoreInput>,
    mappers: ReadonlyArray<Pick<MapperCreditSummary, 'name' | 'userId'>>,
    artists: ReadonlyArray<Pick<ArtistSummary, 'name'>>
): FavoriteScoreMaps {
    return {
        mappers: mappers.map((mapper) =>
            mapsFor(
                scores.filter((score) =>
                    difficultyMappers(score).some((owner) =>
                        isPositiveInt(mapper.userId)
                            ? owner.userId === mapper.userId
                            : owner.name === mapper.name
                    )
                )
            )
        ),
        artists: artists.map((artist) =>
            mapsFor(scores.filter((score) => score.beatmapset?.artist === artist.name))
        )
    };
}
