import { popularBeatmapsSnapshot as rawPopularSnapshot } from '@/shared/data';
import type { GameMode, PopularBeatmapset } from '@osu-wrapped/contracts';

export type {
    GlobalStatsResponse,
    GlobalTopScore,
    PopularBeatmapset,
    RankedGenreEntry,
    RankedGenresSummary,
    RankedMapperEntry,
    RankedMappersSummary
} from '@osu-wrapped/contracts';

export {
    GENRE_NAMES,
    globalModUsage,
    globalPlayerLeaders,
    popularBeatmapUrl,
    popularGenreRankings,
    popularMapperLeaders,
    type GlobalPlayerLeader,
    type PopularGenreRankingRow,
    type PopularMapperLeader
} from '@osu-wrapped/domain';

interface PopularSnapshotEntry {
    updatedAt?: string;
    popularBeatmapsets?: PopularBeatmapset[];
}

const popularSnapshot = rawPopularSnapshot as Partial<Record<GameMode, PopularSnapshotEntry>>;

/** Return bundled popular 2026 mapset fallback for a mode when live data is omitted. */
export function getPopularBeatmapFallback(mode: GameMode): {
    updatedAt?: string;
    popularBeatmapsets: PopularBeatmapset[];
} {
    const entry = popularSnapshot[mode] ?? popularSnapshot.osu;
    return {
        updatedAt: entry?.updatedAt,
        popularBeatmapsets: entry?.popularBeatmapsets ?? []
    };
}
