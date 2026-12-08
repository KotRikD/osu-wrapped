import { scoreBeatmapValues } from './beatmap-averages.js';
import {
    type CandidateAdder,
    type CandidateContext,
    clamp01,
    shareStrength
} from './clubs-candidates.js';
import type { ClubId } from './clubs-catalog.js';
import { isFiniteNumber, isPositiveInt } from './runtime-helpers.js';
import type { DomainScoreInput } from './types.js';

function maxDistinctBackedCount<K>(
    counts: Map<K, number>,
    distinctSets: Map<K, Set<number>>
): number {
    return Math.max(
        0,
        ...[...counts]
            .filter(([key]) => (distinctSets.get(key)?.size || 0) >= 2)
            .map(([, count]) => count)
    );
}

/** Collect mapper loyalty, artist loyalty, one-map obsession, and wanderer candidates. */
export function addLoyaltyAndDiversityCandidates(ctx: CandidateContext, add: CandidateAdder): void {
    const { scores, metrics } = ctx;
    const total = scores.length;

    const loyalCount = maxDistinctBackedCount(metrics.creditedMappers, metrics.mapperSets);
    if (loyalCount / total >= 0.25) {
        add(
            'loyalist',
            shareStrength(loyalCount / total, 0.25, 55, 25),
            `${loyalCount} of ${total} selected scores (${((loyalCount / total) * 100).toFixed(1)}%) credit one difficulty mapper.`,
            loyalCount / total
        );
    }

    const artistLoyalCount = maxDistinctBackedCount(metrics.artistCounts, metrics.artistSets);
    if (artistLoyalCount / total >= 0.25) {
        add(
            'artistloyalist',
            shareStrength(artistLoyalCount / total, 0.25, 55, 25),
            `${artistLoyalCount} of ${total} selected scores (${((artistLoyalCount / total) * 100).toFixed(1)}%) feature one song artist.`,
            artistLoyalCount / total
        );
    }

    const oneMapCount = maxDistinctBackedCount(metrics.mapsetScores, metrics.mapsetDiffs);
    if (oneMapCount / total >= 0.25) {
        add(
            'onemap',
            shareStrength(oneMapCount / total, 0.25, 55, 25),
            `${oneMapCount} of ${total} selected scores (${((oneMapCount / total) * 100).toFixed(1)}%) come from one mapset, across at least two distinct difficulties.`,
            oneMapCount / total
        );
    }

    const diverse =
        metrics.creditedMappers.size >= 10 &&
        metrics.artists.size >= 10 &&
        metrics.creditedMappers.size / total >= 0.5 &&
        metrics.artists.size / total >= 0.5;
    if (diverse) {
        const minUnique = Math.min(metrics.creditedMappers.size, metrics.artists.size);
        add(
            'wanderer',
            60 + 25 * clamp01((minUnique / total - 0.5) / 0.5),
            `${total} selected scores span ${metrics.creditedMappers.size} difficulty mappers and ${metrics.artists.size} artists.`,
            minUnique / total
        );
    }
}

/** Collect map-era, popular-mapset, and mod-adjusted duration club candidates. */
export function addMapAndLengthCandidates(ctx: CandidateContext, add: CandidateAdder): void {
    const { scores, mode, options, year } = ctx;
    const total = scores.length;
    const mapId = (score: DomainScoreInput) => score.beatmapset?.id ?? score.beatmap?.beatmapset_id;
    const rankedYear = (score: DomainScoreInput) =>
        typeof score.beatmapset?.ranked_date === 'string'
            ? new Date(score.beatmapset.ranked_date).getUTCFullYear()
            : NaN;

    const oldCount = scores.filter((s) => rankedYear(s) >= 2007 && rankedYear(s) <= 2016).length;
    const newCount = scores.filter((s) => rankedYear(s) === year).length;
    const popularIds = new Set(
        (Array.isArray(options.popularBeatmapsets) ? options.popularBeatmapsets : [])
            .slice(0, 25)
            .map((row) => row.id)
            .filter(isPositiveInt)
    );
    const popularMatches = scores.filter((s) => {
        const id = mapId(s);
        return isPositiveInt(id) && popularIds.has(id);
    });
    const popularUnique = new Set(popularMatches.map(mapId)).size;

    const mapSignals: ReadonlyArray<readonly [ClubId, number, number, boolean, string]> = [
        [
            'crowdfavorites',
            popularMatches.length,
            0.4,
            popularUnique >= 2,
            `are on ${popularUnique} distinct mapsets in this mode’s ${year} popular top 25.`
        ],
        ['timecapsule', oldCount, 0.6, true, 'are on mapsets ranked in 2016 or earlier.'],
        ['class2026', newCount, 0.6, true, `are on mapsets ranked in ${year}.`]
    ];
    for (const [id, count, threshold, qualifies, detail] of mapSignals) {
        if (qualifies && count / total >= threshold) {
            add(
                id,
                shareStrength(count / total, threshold, 68, 28),
                `${count} of ${total} eligible ${year} scores from your current top 200 (${((count / total) * 100).toFixed(1)}%) ${detail}`,
                count / total
            );
        }
    }

    const durations = scores.map((score) => scoreBeatmapValues(score, mode).adjusted.length);
    const shortCount = durations.filter(
        (len) => isFiniteNumber(len) && len > 0 && len <= 90
    ).length;
    const longCount = durations.filter((len) => isFiniteNumber(len) && len >= 210).length;
    for (const [id, count, label] of [
        ['shortmaps', shortCount, '1:30 or shorter'],
        ['longmaps', longCount, '3:30 or longer']
    ] as const) {
        if (count / total >= 0.6) {
            add(
                id,
                shareStrength(count / total, 0.6, 55, 25),
                `${count} of ${total} selected scores (${((count / total) * 100).toFixed(1)}%) are on maps ${label} after speed mods.`,
                count / total
            );
        }
    }
}
