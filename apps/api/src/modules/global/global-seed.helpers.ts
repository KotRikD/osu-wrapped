import type {
    GameMode,
    GlobalStatsResponse,
    GlobalTopScore,
    PopularBeatmapset,
    RankedGenresSummary,
    RankedMappersSummary
} from '@osu-wrapped/contracts';
import popularSeedJson from './seed/popular-beatmaps.json' with { type: 'json' };
import rankedMappersSeedJson from './seed/ranked-mappers.json' with { type: 'json' };

export const GLOBAL_TOP_CACHE_TTL_SEC = 15 * 60;
export const GLOBAL_TOP_FRESH_MS = 15 * 60 * 1000;
export const GLOBAL_HTML_MAX_BYTES = 3 * 1024 * 1024;
export const GLOBAL_HTML_TIMEOUT_MS = 7_000;
export const GLOBAL_MAX_PAGES = 10;

export function globalTopCacheKey(year: number, mode: GameMode): string {
    return `wrap:global:top:${year}:${mode}`;
}

export function buildGlobalCoverage(year: number): string {
    return `${year} plays within osu!’s current top 1,000 PP rankings, not a complete annual archive. Only each player’s highest-PP play per difficulty is shown, regardless of mod combination.`;
}

interface PopularSeedModeEntry {
    updatedAt?: string;
    popularBeatmapsets?: PopularBeatmapset[];
}

interface RankedMappersModeEntry {
    genres?: Array<{ id: number | null; count: number }>;
    totalSets?: number;
    totalMappers?: number;
    top?: RankedMappersSummary['top'];
}

interface RankedMappersRoot {
    updatedAt?: string;
    coverage?: string;
    modes?: Partial<Record<GameMode, RankedMappersModeEntry>>;
}

export interface HydratedPopular {
    popularBeatmapsets: PopularBeatmapset[] | null;
    popularUpdatedAt?: string;
}

export interface HydratedMappers {
    rankedGenres: RankedGenresSummary | null;
    rankedMappers: RankedMappersSummary | null;
}

export function extractPopularFromPayload(
    payload: unknown,
    fallbackUpdatedAt?: string
): HydratedPopular | null {
    if (Array.isArray(payload)) {
        return {
            popularBeatmapsets: payload as PopularBeatmapset[],
            ...(fallbackUpdatedAt ? { popularUpdatedAt: fallbackUpdatedAt } : {})
        };
    }
    if (payload && typeof payload === 'object') {
        const entry = payload as PopularSeedModeEntry;
        if (Array.isArray(entry.popularBeatmapsets)) {
            const updatedAt =
                typeof entry.updatedAt === 'string' ? entry.updatedAt : fallbackUpdatedAt;
            return {
                popularBeatmapsets: entry.popularBeatmapsets,
                ...(updatedAt ? { popularUpdatedAt: updatedAt } : {})
            };
        }
    }
    return null;
}

export function getPopularSeed(mode: GameMode): HydratedPopular {
    const root = popularSeedJson as Partial<Record<GameMode, PopularSeedModeEntry>>;
    return extractPopularFromPayload(root[mode]) ?? { popularBeatmapsets: null };
}

function hydrateMappersMode(
    entry: RankedMappersModeEntry | undefined,
    updatedAt: string,
    coverage: string
): HydratedMappers {
    if (!entry || typeof entry.totalSets !== 'number' || !Array.isArray(entry.top)) {
        return { rankedGenres: null, rankedMappers: null };
    }
    const genres = Array.isArray(entry.genres) ? entry.genres : [];
    const rankedGenres: RankedGenresSummary | null = Array.isArray(entry.genres)
        ? { rows: genres, totalSets: entry.totalSets, updatedAt }
        : null;
    const rankedMappers: RankedMappersSummary = {
        ...(Array.isArray(entry.genres) ? { genres } : {}),
        totalSets: entry.totalSets,
        totalMappers:
            typeof entry.totalMappers === 'number' ? entry.totalMappers : entry.top.length,
        top: entry.top,
        updatedAt,
        coverage
    };
    return { rankedGenres, rankedMappers };
}

export function extractMappersFromPayload(
    payload: unknown,
    mode: GameMode,
    fallbackUpdatedAt?: string
): HydratedMappers | null {
    if (!payload || typeof payload !== 'object') {
        return null;
    }
    const root = payload as RankedMappersRoot & RankedMappersModeEntry;
    const seedRoot = rankedMappersSeedJson as RankedMappersRoot;
    const updatedAt =
        typeof root.updatedAt === 'string'
            ? root.updatedAt
            : (fallbackUpdatedAt ?? seedRoot.updatedAt ?? new Date(0).toISOString());
    const coverage = typeof root.coverage === 'string' ? root.coverage : (seedRoot.coverage ?? '');

    if (root.modes && typeof root.modes === 'object') {
        const hydrated = hydrateMappersMode(root.modes[mode], updatedAt, coverage);
        return hydrated.rankedMappers ? hydrated : null;
    }
    const direct = hydrateMappersMode(root, updatedAt, coverage);
    return direct.rankedMappers ? direct : null;
}

export function getRankedMappersSeed(mode: GameMode): HydratedMappers {
    return (
        extractMappersFromPayload(rankedMappersSeedJson, mode) ?? {
            rankedGenres: null,
            rankedMappers: null
        }
    );
}

function extractTopScoreArray(
    raw: unknown,
    obj: Partial<GlobalStatsResponse> | null
): GlobalTopScore[] | null {
    if (Array.isArray(raw)) {
        return raw as GlobalTopScore[];
    }
    if (Array.isArray(obj?.top)) {
        return obj.top;
    }
    return null;
}

export function hydrateTopPlaysFromSnapshot(opts: {
    payload: unknown;
    updatedAt: Date;
    year: number;
    mode: GameMode;
    popular: HydratedPopular;
    mappers: HydratedMappers;
    stale?: boolean;
}): GlobalStatsResponse | null {
    const raw = opts.payload;
    const obj =
        raw && typeof raw === 'object' && !Array.isArray(raw)
            ? (raw as Partial<GlobalStatsResponse>)
            : null;
    const top = extractTopScoreArray(raw, obj);
    if (!top) {
        return null;
    }
    return {
        year: opts.year,
        mode: opts.mode,
        top,
        popularBeatmapsets: opts.popular.popularBeatmapsets ?? obj?.popularBeatmapsets ?? null,
        ...(opts.popular.popularUpdatedAt || obj?.popularUpdatedAt
            ? { popularUpdatedAt: opts.popular.popularUpdatedAt ?? obj?.popularUpdatedAt }
            : {}),
        rankedGenres: opts.mappers.rankedGenres ?? obj?.rankedGenres ?? null,
        rankedMappers: opts.mappers.rankedMappers ?? obj?.rankedMappers ?? null,
        source: typeof obj?.source === 'string' ? obj.source : 'osu!',
        sourceUrl:
            typeof obj?.sourceUrl === 'string'
                ? obj.sourceUrl
                : `https://osu.ppy.sh/rankings/top-plays/${opts.mode}`,
        updatedAt:
            typeof obj?.updatedAt === 'string' ? obj.updatedAt : opts.updatedAt.toISOString(),
        coverage: typeof obj?.coverage === 'string' ? obj.coverage : buildGlobalCoverage(opts.year),
        ...(opts.stale ? { stale: true } : {})
    };
}
