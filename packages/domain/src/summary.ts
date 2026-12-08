import type {
    ArtistSummary,
    GameMode,
    MonthActivity,
    OsuMod,
    TopScoreEntry,
    WrappedReview
} from '@osu-wrapped/contracts';
import { beatmapAverages } from './beatmap-averages.js';
import { assignClub } from './clubs.js';
import { favoriteScoreMaps } from './favorite-score-maps.js';
import { compareHighestPpDesc, rankDifficultyMappers } from './mapper-credits.js';
import { favoriteMod, formatMods, modRankings } from './mods.js';
import { inUtcYear, isFiniteNumber } from './runtime-helpers.js';
import { comboInfo } from './score-combo.js';
import { skillsetSummary } from './skillsets.js';
import type { DomainScoreInput, DomainUserInput } from './types.js';
import { selectedUniqueCounts } from './unique-counts.js';

export const YEAR = 2026;

export interface SummarizeOptions {
    popularBeatmapsets?: ReadonlyArray<{ id: number }> | null;
    year?: number;
    generatedAt?: string;
    essentialsOnly?: boolean;
    schemaVersion?: string;
}

/** Check whether a timestamp string falls within the target UTC year (default 2026). */
export function inYear(value: string | null | undefined, year = YEAR): boolean {
    return inUtcYear(value, year);
}

function rankArtists(scores: ReadonlyArray<DomainScoreInput>): ArtistSummary[] {
    const rows = new Map<string, ArtistSummary & { highestPp: number }>();
    for (const score of scores) {
        const name = score.beatmapset?.artist;
        if (!name) {
            continue;
        }
        const row = rows.get(name) || { name, count: 0, highestPp: -Infinity };
        row.count++;
        if (isFiniteNumber(score.pp)) {
            row.highestPp = Math.max(row.highestPp, score.pp);
        }
        rows.set(name, row);
    }
    return [...rows.values()]
        .sort(
            (a, b) =>
                b.count - a.count ||
                compareHighestPpDesc(a.highestPp, b.highestPp) ||
                a.name.localeCompare(b.name)
        )
        .slice(0, 10)
        .map(({ highestPp: _highestPp, ...artist }) => {
            const song = scores.find(
                (s) =>
                    s.beatmapset?.artist === artist.name &&
                    (s.beatmapset?.preview_url || s.beatmapset?.covers?.['cover@2x'])
            );
            return {
                ...artist,
                previewUrl: song?.beatmapset?.preview_url,
                cover: song?.beatmapset?.covers?.['cover@2x']
            };
        });
}

function summarizeActivity(
    user: DomainUserInput,
    year: number
): {
    months: MonthActivity[];
    playcount: number | null;
    replayViews: number | null;
    replayMonths: number;
    medals: number | null;
} {
    const months: MonthActivity[] = Array.from({ length: 12 }, (_, month) => ({
        month,
        count: 0,
        available: false
    }));

    for (const row of user.monthly_playcounts || []) {
        if (inYear(row.start_date, year)) {
            const m = new Date(row.start_date as string).getUTCMonth();
            months[m].count += row.count ?? 0;
            months[m].available = true;
        }
    }

    const replayRows = Array.isArray(user.replays_watched_counts)
        ? user.replays_watched_counts.filter(
              (row) =>
                  inYear(row.start_date, year) &&
                  typeof row.count === 'number' &&
                  Number.isSafeInteger(row.count) &&
                  row.count >= 0
          )
        : null;
    const replayViews = replayRows
        ? replayRows.reduce((sum, row) => sum + (row.count as number), 0)
        : null;
    const replayMonths = replayRows
        ? new Set(replayRows.map((row) => new Date(row.start_date as string).getUTCMonth())).size
        : 0;

    return {
        months,
        playcount: months.some((m) => m.available) ? months.reduce((s, m) => s + m.count, 0) : null,
        replayViews,
        replayMonths,
        medals: Array.isArray(user.user_achievements)
            ? user.user_achievements.filter((a) => inYear(a.achieved_at, year)).length
            : null
    };
}

function resolveScoreBpm(s: DomainScoreInput): number | null {
    if (isFiniteNumber(s.beatmap?.bpm)) {
        return s.beatmap.bpm;
    }
    if (isFiniteNumber(s.beatmapset?.bpm)) {
        return s.beatmapset.bpm;
    }
    return null;
}

function mapTopScoreEntry(s: DomainScoreInput): TopScoreEntry {
    return {
        id: s.id as number | string,
        bpm: resolveScoreBpm(s),
        replayAvailable: s.has_replay !== false,
        beatmapId: s.beatmap?.id ?? undefined,
        previewUrl: s.beatmapset?.preview_url,
        title: s.beatmapset?.title || 'Unknown beatmap',
        artist: s.beatmapset?.artist || 'Unknown artist',
        creator: s.beatmapset?.creator || 'Unknown mapper',
        version: s.beatmap?.version || '',
        pp: s.pp as number,
        accuracy: isFiniteNumber(s.accuracy) ? s.accuracy * 100 : 0,
        ...comboInfo(s),
        rank: s.rank || '',
        date: s.ended_at || s.created_at || '',
        mods: formatMods(Array.isArray(s.mods) ? (s.mods as ReadonlyArray<OsuMod>) : []),
        cover: s.beatmapset?.covers?.['cover@2x']
    };
}

/** Aggregate raw osu! user profile and best scores into a WrappedReview summary. */
export function summarize(
    user: DomainUserInput,
    best: ReadonlyArray<DomainScoreInput>,
    mode: GameMode,
    options: SummarizeOptions = {}
): WrappedReview {
    const year = options.year ?? YEAR;
    const { months, playcount, replayViews, replayMonths, medals } = summarizeActivity(user, year);

    const unique = new Map<string, DomainScoreInput>();
    for (const score of best) {
        if (inYear(score.ended_at || score.created_at, year)) {
            unique.set(String(score.id), score);
        }
    }
    const scores = [...unique.values()];
    const passed = scores.filter((s) => s.passed !== false);
    const passedWithAccuracy = passed.filter((p) => isFiniteNumber(p.accuracy));
    const comboScore = passed.reduce<DomainScoreInput | null>(
        (bestScore, score) =>
            !bestScore || (score.max_combo || 0) > (bestScore.max_combo || 0) ? score : bestScore,
        null
    );
    const top = passed
        .filter((s) => isFiniteNumber(s.pp))
        .sort((a, b) => (b.pp as number) - (a.pp as number))
        .slice(0, 25);

    const mappers = rankDifficultyMappers(scores);
    const artists = rankArtists(scores);

    return {
        uniqueCounts: selectedUniqueCounts(scores),
        skillsets: skillsetSummary(scores, mode),
        beatmapAverages: beatmapAverages(scores, mode),
        year,
        mode,
        generatedAt: options.generatedAt ?? new Date().toISOString(),
        ...(options.schemaVersion !== undefined ? { schemaVersion: options.schemaVersion } : {}),
        ...(options.essentialsOnly !== undefined ? { essentialsOnly: options.essentialsOnly } : {}),
        user: {
            id: user.id ?? 0,
            username: user.username ?? '',
            avatar: user.avatar_url,
            country: user.country_code,
            pp: user.statistics?.pp,
            rank: user.statistics?.global_rank
        },
        months,
        playcount,
        replayViews,
        medals,
        accuracy: passedWithAccuracy.length
            ? passedWithAccuracy.reduce((sum, p) => sum + (p.accuracy as number) * 100, 0) /
              passedWithAccuracy.length
            : null,
        combo: comboScore ? comboScore.max_combo || 0 : null,
        comboScoreId: comboScore?.id ?? null,
        comboScore: comboScore
            ? {
                  id: comboScore.id as number | string,
                  title: comboScore.beatmapset?.title || 'Unknown beatmap',
                  artist: comboScore.beatmapset?.artist || 'Unknown artist',
                  creator: comboScore.beatmapset?.creator || 'Unknown mapper',
                  version: comboScore.beatmap?.version || '',
                  cover:
                      comboScore.beatmapset?.covers?.['cover@2x'] ||
                      comboScore.beatmapset?.covers?.cover
              }
            : null,
        favoriteMod: favoriteMod(scores),
        modUsage: modRankings(scores),
        club: assignClub(scores, mode, months, {
            popularBeatmapsets: options.popularBeatmapsets,
            replayViews,
            replayMonths,
            year
        }),
        top: top.map(mapTopScoreEntry),
        mappers,
        artists,
        favoriteScoreMaps: favoriteScoreMaps(scores, mappers, artists),
        sampleCount: scores.length,
        passedCount: passed.length,
        coverage: `All score statistics and mapper/artist rankings use only deduplicated ${year} scores found in your current top 200 best plays. This is a partial sample, not your complete year. Mapper rankings use difficulty-level credits, falling back to the mapset creator. Collaborators each receive one count per selected score. Counts are observed scores, not all map attempts.`
    };
}

export { formatMods };
