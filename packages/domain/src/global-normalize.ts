import {
    GAME_MODE_IDS,
    type GameMode,
    type GlobalTopScore,
    type OsuMod,
    type PopularBeatmapset
} from '@osu-wrapped/contracts';
import { inUtcYear, isFiniteNumber, isPositiveInt, tryParseUrl } from './runtime-helpers.js';
import { comboInfo } from './score-combo.js';
import type { DomainBeatmapsetInput, DomainScoreInput } from './types.js';

const VALID_GLOBAL_COVER_RE = /^\/beatmaps\/\d+\/covers\/cover(?:@2x)?\.(?:jpg|png|jpeg)$/;

function decodeAttribute(value: string): string {
    return value.replace(
        /&quot;|&#0*39;|&#x0*27;|&lt;|&gt;|&amp;/gi,
        (entity) =>
            ({ '&quot;': '"', '&lt;': '<', '&gt;': '>', '&amp;': '&' })[entity.toLowerCase()] || "'"
    );
}

/** Extract official rankings score rows from HTML data-props attribute without evaluating HTML. */
export function parseOfficialScores(html: string): DomainScoreInput[] {
    for (const match of html.matchAll(/data-props="([^"]*)"/g)) {
        try {
            const data = JSON.parse(decodeAttribute(match[1])) as { scores?: unknown };
            if (Array.isArray(data.scores)) {
                return data.scores as DomainScoreInput[];
            }
        } catch {
            continue;
        }
    }
    throw new Error('Official rankings data unavailable');
}

function resolveScoreBpm(row: DomainScoreInput): number | null {
    if (isFiniteNumber(row.beatmap?.bpm)) {
        return row.beatmap.bpm;
    }
    if (isFiniteNumber(row.beatmapset?.bpm)) {
        return row.beatmapset.bpm;
    }
    return null;
}

function formatGlobalMods(modsField: DomainScoreInput['mods']): string {
    const rawMods: ReadonlyArray<OsuMod> = Array.isArray(modsField) ? modsField : [];
    const names = rawMods
        .map((mod) => (typeof mod === 'string' ? mod : mod?.acronym))
        .filter((name): name is string => typeof name === 'string' && name !== 'CL');
    const filtered = names.filter(
        (name) =>
            !(name === 'DT' && names.includes('NC')) && !(name === 'SD' && names.includes('PF'))
    );
    return filtered.join(', ') || 'NM';
}

/** Filter, deduplicate, and normalize official global top scores for a mode and year. */
export function normalizeGlobalScores(
    rows: ReadonlyArray<DomainScoreInput>,
    mode: GameMode = 'osu',
    year = 2026
): GlobalTopScore[] {
    if (!Array.isArray(rows)) {
        throw new Error('Invalid global scores');
    }
    const modeId = GAME_MODE_IDS[mode];
    const seen = new Set<string>();
    return rows
        .filter(
            (row) =>
                isPositiveInt(row.id) &&
                isPositiveInt(row.user_id) &&
                isPositiveInt(row.beatmap_id) &&
                isFiniteNumber(row.pp) &&
                row.pp > 0 &&
                inUtcYear(row.ended_at, year) &&
                row.ruleset_id === modeId
        )
        .sort((a, b) => (b.pp as number) - (a.pp as number))
        .filter((row) => {
            const key = `${row.user_id}:${row.beatmap_id}`;
            if (seen.has(key)) {
                return false;
            }
            seen.add(key);
            return true;
        })
        .slice(0, 25)
        .map((row) => {
            const coverUrl =
                typeof row.beatmapset?.covers?.cover === 'string'
                    ? tryParseUrl(row.beatmapset.covers.cover)
                    : null;
            const cover =
                coverUrl &&
                coverUrl.origin === 'https://assets.ppy.sh' &&
                VALID_GLOBAL_COVER_RE.test(coverUrl.pathname)
                    ? coverUrl.href
                    : null;

            return {
                scoreId: row.id as number,
                bpm: resolveScoreBpm(row),
                replayAvailable: row.has_replay !== false,
                previewUrl:
                    typeof row.beatmapset?.preview_url === 'string'
                        ? row.beatmapset.preview_url
                        : null,
                userId: row.user_id as number,
                username: row.user?.username || 'Player #' + row.user_id,
                beatmapId: row.beatmap_id as number,
                title: row.beatmapset?.title || 'Beatmap #' + row.beatmap_id,
                artist: row.beatmapset?.artist || '',
                version: row.beatmap?.version || '',
                creator: row.beatmapset?.creator || '',
                cover,
                pp: row.pp as number,
                ...comboInfo(row),
                accuracy:
                    isFiniteNumber(row.accuracy) && row.accuracy >= 0 && row.accuracy <= 1
                        ? row.accuracy * 100
                        : null,
                mods: formatGlobalMods(row.mods),
                rank: typeof row.rank === 'string' ? row.rank : '',
                date: new Date(row.ended_at as string).toISOString()
            };
        });
}

/** Normalize popular ranked beatmapsets for a target mode and ranking year. */
export function normalizePopularBeatmapsets(
    rows: ReadonlyArray<DomainBeatmapsetInput>,
    mode: GameMode = 'osu',
    year = 2026
): PopularBeatmapset[] {
    if (!Array.isArray(rows)) {
        throw new Error('Invalid beatmap search');
    }
    const deduped = new Map<number, DomainBeatmapsetInput>();
    for (const row of rows) {
        if (
            isPositiveInt(row.id) &&
            row.status === 'ranked' &&
            inUtcYear(row.ranked_date, year) &&
            typeof row.play_count === 'number' &&
            Number.isSafeInteger(row.play_count) &&
            row.play_count >= 0
        ) {
            deduped.set(row.id, row);
        }
    }

    return [...deduped.values()]
        .sort(
            (a, b) =>
                (b.play_count as number) - (a.play_count as number) ||
                (a.id as number) - (b.id as number)
        )
        .slice(0, 25)
        .map((row) => {
            const nativeDiff = (row.beatmaps || [])
                .filter((map) => map.mode === mode && map.convert !== true && isPositiveInt(map.id))
                .sort(
                    (a, b) =>
                        (b.playcount || 0) - (a.playcount || 0) ||
                        (a.id as number) - (b.id as number)
                )[0];

            return {
                id: row.id as number,
                genreId: isPositiveInt(row.genre_id) ? row.genre_id : null,
                beatmapId: (nativeDiff?.id as number | undefined) ?? null,
                previewUrl: typeof row.preview_url === 'string' ? row.preview_url : null,
                title: row.title || 'Unknown beatmap',
                artist: row.artist || 'Unknown artist',
                creator: row.creator || 'Unknown mapper',
                creatorId: isPositiveInt(row.user_id) ? row.user_id : null,
                plays: row.play_count as number,
                rankedDate: row.ranked_date as string,
                cover: row.covers?.cover || null
            };
        });
}
