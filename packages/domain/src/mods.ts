import type { FavoriteMod, ModRankingRow, OsuMod } from '@osu-wrapped/contracts';
import { isFiniteNumber } from './runtime-helpers.js';
import type { DomainScoreInput } from './types.js';

const VALID_MOD_RE = /^[A-Z0-9]{1,6}$/;

/** Extract normalized unique mod acronyms from a score, excluding Classic (CL). */
export function extractRawScoreMods(
    score: { mods?: ReadonlyArray<OsuMod> | string | null } | null | undefined
): Set<string> {
    const rawMods = Array.isArray(score?.mods) ? score.mods : [];
    const mods = new Set<string>();
    for (const mod of rawMods) {
        const acronym = typeof mod === 'string' ? mod : mod?.acronym;
        if (typeof acronym === 'string' && acronym !== 'CL' && VALID_MOD_RE.test(acronym)) {
            mods.add(acronym);
        }
    }
    return mods;
}

/** Return normalized mods for a score, falling back to ['NM'] when empty or CL-only. */
export function scoreMods(score: Pick<DomainScoreInput, 'mods'> | null | undefined): string[] {
    const mods = extractRawScoreMods(score);
    if (!mods.size) {
        mods.add('NM');
    }
    return [...mods];
}

/** Rank individual mods across a collection of scores with shared tie ranks. */
export function modRankings(
    scores: ReadonlyArray<Pick<DomainScoreInput, 'mods'>>
): ModRankingRow[] {
    const counts = new Map<string, number>();
    for (const score of scores) {
        for (const mod of scoreMods(score)) {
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

/** Alias for modRankings. */
export const modBreakdown = modRankings;

/** Return the most-used mod(s) across a collection of scores. */
export function favoriteMod(
    scores: ReadonlyArray<Pick<DomainScoreInput, 'mods'>>
): FavoriteMod | null {
    const ranking = modRankings(scores);
    if (!ranking.length) {
        return null;
    }
    const count = ranking[0].count;
    return {
        mods: ranking
            .filter((row) => row.count === count)
            .map((row) => row.mod)
            .sort((a, b) => a.localeCompare(b)),
        count,
        total: scores.length
    };
}

/** Format a favorite mod summary into a readable label. */
export function favoriteModLabel(value: FavoriteMod | null | undefined): string {
    return value?.mods?.length
        ? value.mods.map((mod) => (mod === 'NM' ? 'No Mod' : mod)).join(' / ')
        : 'Unavailable';
}

/** Format the favorite mod count summary note. */
export function favoriteModNote(value: FavoriteMod | null | undefined): string {
    if (!value) {
        return 'No selected scores available';
    }
    const suffix = value.mods.length > 1 ? ' each (tied)' : '';
    return `${value.count} of ${value.total} selected scores${suffix}`;
}

/** Format the favorite mod percentage tooltip text. */
export function favoriteModPercentage(value: FavoriteMod | null | undefined): string {
    if (!isFiniteNumber(value?.count) || !isFiniteNumber(value?.total) || value.total <= 0) {
        return 'Percentage unavailable';
    }
    const suffix = value.mods.length > 1 ? ' per tied mod' : '';
    return `${((value.count / value.total) * 100).toFixed(2)}% of selected scores${suffix}`;
}

/** Format a score's mod list with HD preceding HR without mutating input. */
export function formatMods(mods: ReadonlyArray<OsuMod> | null | undefined = []): string {
    const names = (mods || []).map((mod) => (typeof mod === 'string' ? mod : mod.acronym));
    const hd = names.indexOf('HD');
    const hr = names.indexOf('HR');
    if (hd > -1 && hr > -1 && hd > hr) {
        names.splice(hd, 1);
        names.splice(hr, 0, 'HD');
    }
    return names.join(', ') || 'NM';
}
