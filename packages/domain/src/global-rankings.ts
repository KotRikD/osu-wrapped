import {
    GAME_MODE_IDS,
    type GameMode,
    type ModRankingRow,
    type OsuMod,
    type RankedGenreEntry
} from '@osu-wrapped/contracts';
import { extractRawScoreMods } from './mods.js';
import { isPositiveInt } from './runtime-helpers.js';
import type { DomainScoreInput } from './types.js';

export const GENRE_NAMES: Record<number, string> = {
    1: 'Unspecified',
    2: 'Video Game',
    3: 'Anime',
    4: 'Rock',
    5: 'Pop',
    6: 'Other',
    7: 'Novelty',
    9: 'Hip Hop',
    10: 'Electronic',
    11: 'Metal',
    12: 'Classical',
    13: 'Folk',
    14: 'Jazz'
};

export interface GlobalPlayerLeader {
    userId: number;
    username: string;
    count: number;
    bestPP: number;
    rank: number;
}

/** Rank top 5 players appearing in the global top 25 plays. */
export function globalPlayerLeaders(
    data:
        | { top?: ReadonlyArray<{ userId: number; username: string; pp?: number }> }
        | null
        | undefined
): GlobalPlayerLeader[] {
    const players = new Map<number, Omit<GlobalPlayerLeader, 'rank'>>();
    for (const row of (data?.top || []).slice(0, 25)) {
        if (!isPositiveInt(row.userId)) {
            continue;
        }
        const player = players.get(row.userId) || {
            userId: row.userId,
            username: row.username,
            count: 0,
            bestPP: 0
        };
        player.count++;
        player.bestPP = Math.max(player.bestPP, row.pp || 0);
        players.set(row.userId, player);
    }
    const sorted = [...players.values()].sort(
        (a, b) => b.count - a.count || b.bestPP - a.bestPP || a.userId - b.userId
    );
    let rank = 0;
    let lastCount: number | null = null;
    return sorted.slice(0, 5).map((player, index) => {
        if (player.count !== lastCount) {
            rank = index + 1;
        }
        lastCount = player.count;
        return { ...player, rank };
    });
}

export interface PopularMapperLeader {
    userId: number;
    username: string;
    count: number;
    rank: number;
}

/** Rank top 5 mapset hosts appearing in the popular top 25 beatmapsets. */
export function popularMapperLeaders(
    data:
        | {
              popularBeatmapsets?: ReadonlyArray<{
                  id: number;
                  creatorId: number | null;
                  creator: string;
              }> | null;
          }
        | null
        | undefined
): PopularMapperLeader[] {
    const counts = new Map<number, Omit<PopularMapperLeader, 'rank'>>();
    const seen = new Set<number>();
    for (const row of (data?.popularBeatmapsets || []).slice(0, 25)) {
        if (seen.has(row.id)) {
            continue;
        }
        seen.add(row.id);
        if (!isPositiveInt(row.creatorId)) {
            continue;
        }
        const mapper = counts.get(row.creatorId) || {
            userId: row.creatorId,
            username: row.creator,
            count: 0
        };
        mapper.count++;
        counts.set(row.creatorId, mapper);
    }
    const sorted = [...counts.values()].sort(
        (a, b) =>
            b.count - a.count || a.username.localeCompare(b.username, 'en') || a.userId - b.userId
    );
    let rank = 0;
    let last: number | null = null;
    return sorted.slice(0, 5).map((mapper, index) => {
        if (mapper.count !== last) {
            rank = index + 1;
        }
        last = mapper.count;
        return { ...mapper, rank };
    });
}

function extractGlobalScoreMods(modsField: DomainScoreInput['mods']): Set<string> {
    let raw: ReadonlyArray<OsuMod> = [];
    if (Array.isArray(modsField)) {
        raw = modsField;
    } else if (typeof modsField === 'string') {
        raw = modsField.split(/[,\s]+/);
    }
    const mods = extractRawScoreMods({ mods: raw });
    if (mods.has('NC')) mods.delete('DT');
    if (mods.has('PF')) mods.delete('SD');
    if (mods.size > 1) mods.delete('NM');
    if (!mods.size) mods.add('NM');
    return mods;
}

/** Rank individual mods in the global top 25 scores, excluding CL and deduping NC/DT & PF/SD. */
export function globalModUsage(
    data: { top?: ReadonlyArray<Pick<DomainScoreInput, 'mods'>> } | null | undefined
): ModRankingRow[] {
    const scores = (data?.top || []).slice(0, 25);
    const counts = new Map<string, number>();
    for (const score of scores) {
        for (const mod of extractGlobalScoreMods(score.mods)) {
            counts.set(mod, (counts.get(mod) || 0) + 1);
        }
    }
    let rank = 0;
    let last: number | null = null;
    return [...counts]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([mod, count], index) => {
            if (count !== last) {
                rank = index + 1;
            }
            last = count;
            return {
                mod,
                count,
                total: scores.length,
                percentage: (count / scores.length) * 100,
                rank
            };
        });
}

export interface PopularGenreRankingRow {
    id: number | null;
    name: string;
    count: number;
    total: number;
    percentage: number;
    rank: number;
}

/** Rank genres across all ranked beatmapsets in a snapshot. */
export function popularGenreRankings(
    data:
        | { rankedGenres?: { totalSets: number; rows: ReadonlyArray<RankedGenreEntry> } | null }
        | null
        | undefined
): PopularGenreRankingRow[] {
    const snapshot = data?.rankedGenres;
    if (!Array.isArray(snapshot?.rows) || !snapshot.totalSets) {
        return [];
    }
    const total = snapshot.totalSets;
    const sorted = snapshot.rows
        .map((row) => ({
            id: row.id,
            name: (row.id !== null ? GENRE_NAMES[row.id] : undefined) || 'Unknown genre',
            count: row.count,
            total,
            percentage: (row.count / total) * 100
        }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    let rank = 0;
    let last: number | null = null;
    return sorted.map((row, i) => {
        if (row.count !== last) {
            rank = i + 1;
        }
        last = row.count;
        return { ...row, rank };
    });
}

/** Build an official osu! beatmapset URL targeting the selected mode and optional difficulty. */
export function popularBeatmapUrl(
    row: { id: number; beatmapId?: number | null },
    mode?: GameMode | string | null
): string {
    const base = 'https://osu.ppy.sh/beatmapsets/' + encodeURIComponent(row.id);
    const validMode = typeof mode === 'string' && Object.hasOwn(GAME_MODE_IDS, mode);
    const validId = isPositiveInt(row.beatmapId);
    if (validMode) {
        const diffSuffix = validId ? '/' + row.beatmapId : '';
        return `${base}#${mode}${diffSuffix}`;
    }
    return validId ? `https://osu.ppy.sh/beatmaps/${row.beatmapId}` : base;
}
