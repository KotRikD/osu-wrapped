import {
    GAME_MODES,
    type GameMode,
    type PopularBeatmapset,
    type RankedGenreEntry,
    type RankedMapperEntry
} from '@osu-wrapped/contracts';
import {
    type DomainBeatmapsetInput,
    GENRE_NAMES,
    normalizePopularBeatmapsets
} from '@osu-wrapped/domain';
import type { OsuClientService } from '../osu-api/osu-client.service.js';
import { isPositiveInt } from '../wrapped/wrapped.constants.js';

const MAX_CATALOGUE_PAGES = 400;

interface BeatmapsetSearchPage {
    beatmapsets?: unknown;
    cursor_string?: unknown;
    search?: { sort?: unknown } | null;
}

export interface RankedMapperModeSummary {
    genres: RankedGenreEntry[];
    totalSets: number;
    totalMappers: number;
    top: RankedMapperEntry[];
}

export interface RankedMappersSnapshot {
    year: number;
    totalSets: number;
    modes: Record<GameMode, RankedMapperModeSummary>;
    updatedAt: string;
    source: string;
    sourceUrl: string;
    coverage: string;
}

function isInUtcYear(rawDate: unknown, year: number): boolean {
    if (typeof rawDate !== 'string') {
        return false;
    }
    const ms = Date.parse(rawDate);
    return Number.isFinite(ms) && new Date(ms).getUTCFullYear() === year;
}

export async function scanRankedBeatmapsetsCatalogue(
    osuClient: OsuClientService,
    year: number,
    signal?: AbortSignal
): Promise<DomainBeatmapsetInput[]> {
    const rows: DomainBeatmapsetInput[] = [];
    const cursors = new Set<string>();
    const searchQ = `ranked>=${year}-01-01 ranked<${year + 1}-01-01`;
    let cursor: string | null = null;
    let complete = false;

    for (let page = 0; page < MAX_CATALOGUE_PAGES; page++) {
        const query = new URLSearchParams({
            q: searchQ,
            s: 'ranked',
            sort: 'ranked_asc',
            nsfw: 'true'
        });
        if (cursor) {
            query.set('cursor_string', cursor);
        }
        const res = await osuClient.fetchJson<BeatmapsetSearchPage>(
            `/beatmapsets/search?${query.toString()}`,
            { lane: 'background', signal }
        );
        if (
            res.status < 200 ||
            res.status >= 300 ||
            !res.data ||
            !Array.isArray(res.data.beatmapsets) ||
            res.data.search?.sort !== 'ranked_asc'
        ) {
            throw new Error(`Unexpected beatmap search response (${res.status})`);
        }
        rows.push(...(res.data.beatmapsets as DomainBeatmapsetInput[]));
        const nextCursor =
            typeof res.data.cursor_string === 'string' && res.data.cursor_string
                ? res.data.cursor_string
                : null;
        if (!nextCursor) {
            complete = true;
            break;
        }
        if (cursors.has(nextCursor)) {
            throw new Error('Repeated search cursor');
        }
        cursors.add(nextCursor);
        cursor = nextCursor;
    }

    if (!complete) {
        throw new Error('Catalogue scan incomplete; previous snapshot preserved');
    }
    if (rows.length === 0) {
        throw new Error('Empty catalogue; previous snapshot preserved');
    }
    return rows;
}

function dedupeRankedSets(
    rows: ReadonlyArray<DomainBeatmapsetInput>,
    year: number
): Map<number, DomainBeatmapsetInput> {
    const sets = new Map<number, DomainBeatmapsetInput>();
    for (const row of rows) {
        if (
            isPositiveInt(row.id) &&
            row.status === 'ranked' &&
            isInUtcYear(row.ranked_date, year) &&
            isPositiveInt(row.user_id)
        ) {
            sets.set(row.id, row);
        }
    }
    return sets;
}

function summarizeModeMappers(
    sets: Map<number, DomainBeatmapsetInput>,
    mode: GameMode
): RankedMapperModeSummary {
    const counts = new Map<number, { userId: number; username: string; count: number }>();
    const genreCounts = new Map<number | null, number>();
    let totalSets = 0;

    for (const row of sets.values()) {
        const hasNative = (row.beatmaps ?? []).some(
            (map) => map.mode === mode && map.convert !== true
        );
        if (!hasNative) {
            continue;
        }
        totalSets++;
        const rawGenre = row.genre_id;
        const genreId =
            typeof rawGenre === 'number' &&
            Number.isSafeInteger(rawGenre) &&
            Object.hasOwn(GENRE_NAMES, rawGenre)
                ? rawGenre
                : null;
        genreCounts.set(genreId, (genreCounts.get(genreId) ?? 0) + 1);

        const userId = row.user_id as number;
        const host = counts.get(userId) ?? {
            userId,
            username: row.creator || `Mapper #${userId}`,
            count: 0
        };
        host.count++;
        counts.set(userId, host);
    }

    const sorted = [...counts.values()].sort(
        (a, b) =>
            b.count - a.count || a.username.localeCompare(b.username, 'en') || a.userId - b.userId
    );
    let rank = 0;
    let lastCount: number | null = null;
    const top: RankedMapperEntry[] = sorted.slice(0, 10).map((host, idx) => {
        if (host.count !== lastCount) {
            rank = idx + 1;
        }
        lastCount = host.count;
        return { ...host, rank };
    });

    return {
        genres: [...genreCounts.entries()].map(([id, count]) => ({ id, count })),
        totalSets,
        totalMappers: sorted.length,
        top
    };
}

export function buildRankedMappersSnapshot(
    rows: ReadonlyArray<DomainBeatmapsetInput>,
    year: number,
    updatedAt: string = new Date().toISOString()
): RankedMappersSnapshot {
    const sets = dedupeRankedSets(rows, year);
    if (sets.size === 0) {
        throw new Error('Empty catalogue; previous snapshot preserved');
    }
    const modes = {} as Record<GameMode, RankedMapperModeSummary>;
    for (const mode of GAME_MODES) {
        modes[mode] = summarizeModeMappers(sets, mode);
    }
    const searchQ = `ranked>=${year}-01-01 ranked<${year + 1}-01-01`;
    return {
        year,
        totalSets: sets.size,
        modes,
        updatedAt,
        source: 'osu!',
        sourceUrl: `https://osu.ppy.sh/beatmapsets?q=${encodeURIComponent(searchQ)}&s=ranked`,
        coverage: `Currently ranked mapsets with a ${year} ranked date (UTC). Each unique set counts once for its host in each native gamemode it contains. Guest difficulties are not separate set credits.`
    };
}

export function buildPopularBeatmapsetsByMode(
    rows: ReadonlyArray<DomainBeatmapsetInput>,
    year: number,
    updatedAt: string = new Date().toISOString()
): Record<GameMode, { updatedAt: string; popularBeatmapsets: PopularBeatmapset[] }> {
    const sets = dedupeRankedSets(rows, year);
    if (sets.size === 0) {
        throw new Error('Empty catalogue; previous snapshot preserved');
    }
    const uniqueRows = [...sets.values()];
    const out = {} as Record<
        GameMode,
        { updatedAt: string; popularBeatmapsets: PopularBeatmapset[] }
    >;
    for (const mode of GAME_MODES) {
        const eligible = uniqueRows.filter((row) =>
            (row.beatmaps ?? []).some((map) => map.mode === mode && map.convert !== true)
        );
        const popularBeatmapsets = normalizePopularBeatmapsets(eligible, mode, year);
        if (popularBeatmapsets.length !== Math.min(25, eligible.length)) {
            throw new Error(`Incomplete popular beatmaps for ${mode}`);
        }
        out[mode] = { updatedAt, popularBeatmapsets };
    }
    return out;
}
