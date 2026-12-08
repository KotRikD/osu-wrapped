import type { GameMode } from '@osu-wrapped/contracts';
import { difficultyMappers, mapperKey } from './mapper-credits.js';
import { extractRawScoreMods } from './mods.js';
import { isPositiveInt } from './runtime-helpers.js';
import type { DomainScoreInput } from './types.js';

export type ModFamilyId =
    | 'overdrive'
    | 'slowtempo'
    | 'hardmode'
    | 'afterdark'
    | 'nomod'
    | 'easy'
    | 'safetynet'
    | 'oneshot';

export const MOD_THRESHOLDS: Record<ModFamilyId, number> = {
    slowtempo: 0.4,
    overdrive: 0.4,
    hardmode: 0.4,
    afterdark: 0.5,
    nomod: 0.6,
    easy: 0.4,
    safetynet: 0.5,
    oneshot: 0.4
};

export const ACCURACY_THRESHOLDS: Record<GameMode, number> = {
    osu: 99,
    taiko: 99,
    fruits: 99.5,
    mania: 98
};

export interface ScoreMetrics {
    families: Record<ModFamilyId, number>;
    hosts: Set<string>;
    creditedMappers: Map<string, number>;
    mapperSets: Map<string, Set<number>>;
    artistCounts: Map<string, number>;
    artistSets: Map<string, Set<number>>;
    mapsetScores: Map<number, number>;
    mapsetDiffs: Map<number, Set<number>>;
    artists: Set<string>;
    modPatterns: Set<string>;
}

/** Identify confirmed osu!stable vs osu!lazer client from score metadata. */
export function scoreClient(score: DomainScoreInput): 'stable' | 'lazer' | null {
    if (typeof score.is_lazer === 'boolean') {
        return score.is_lazer ? 'lazer' : 'stable';
    }
    if (isPositiveInt(score.legacy_score_id)) {
        return 'stable';
    }
    if (
        Object.hasOwn(score, 'legacy_score_id') &&
        score.legacy_score_id === null &&
        (score.type === 'solo_score' || isPositiveInt(score.build_id))
    ) {
        return 'lazer';
    }
    return null;
}

/** Check whether a passed score has exactly one miss or one osu!standard slider break. */
export function isChokeScore(score: DomainScoreInput, mode: GameMode = 'osu'): boolean {
    if (score.passed !== true) {
        return false;
    }
    const stats = score.statistics || {};
    const miss = stats.miss ?? stats.count_miss;
    if (typeof miss !== 'number' || !Number.isInteger(miss) || miss < 0) {
        return false;
    }
    if (miss === 1) {
        return true;
    }
    if (miss !== 0 || mode !== 'osu') {
        return false;
    }
    const tick = stats.large_tick_miss;
    const combo = stats.combo_break;
    if (tick === undefined && combo === undefined) {
        return false;
    }
    const invalidPart = [tick, combo].some(
        (value) =>
            value !== undefined &&
            (typeof value !== 'number' || !Number.isInteger(value) || value < 0)
    );
    if (invalidPart) {
        return false;
    }
    return ((tick as number | undefined) ?? 0) + ((combo as number | undefined) ?? 0) === 1;
}

function addToNestedSet<K>(map: Map<K, Set<number>>, key: K, id: number): void {
    let set = map.get(key);
    if (!set) {
        set = new Set();
        map.set(key, set);
    }
    set.add(id);
}

function recordScoreFamilies(
    families: Record<ModFamilyId, number>,
    mods: Set<string>,
    mode: GameMode
): void {
    if (mods.has('HT') || mods.has('DC')) families.slowtempo++;
    if (mods.has('DT') || mods.has('NC')) families.overdrive++;
    if (mode !== 'mania' && mods.has('HR')) families.hardmode++;
    if (
        mods.has('HD') ||
        mods.has('FL') ||
        (mode === 'mania' && (mods.has('FI') || mods.has('CO')))
    ) {
        families.afterdark++;
    }
    if (!mods.size || (mods.size === 1 && mods.has('NM'))) families.nomod++;
    if (mods.has('SD') || mods.has('PF') || mods.has('AC')) families.oneshot++;
    if (mods.has('EZ')) families.easy++;
    if (mods.has('NF') || (mode === 'osu' && mods.has('SO'))) families.safetynet++;
}

function recordScoreCredits(
    metrics: ScoreMetrics,
    score: DomainScoreInput,
    setId: number | null | undefined
): void {
    for (const mapper of difficultyMappers(score)) {
        const key = mapperKey(mapper);
        metrics.creditedMappers.set(key, (metrics.creditedMappers.get(key) || 0) + 1);
        if (isPositiveInt(setId)) {
            addToNestedSet(metrics.mapperSets, key, setId);
        }
    }
    const host = score.beatmapset?.user_id || score.beatmapset?.creator;
    if (host) {
        metrics.hosts.add(String(host));
    }
    if (typeof score.beatmapset?.artist !== 'string') {
        return;
    }
    const artist = score.beatmapset.artist.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
    if (!artist) {
        return;
    }
    metrics.artists.add(artist);
    metrics.artistCounts.set(artist, (metrics.artistCounts.get(artist) || 0) + 1);
    if (isPositiveInt(setId)) {
        addToNestedSet(metrics.artistSets, artist, setId);
    }
}

/** Collect aggregate mod, mapper, artist, and mapset metrics for club evaluation. */
export function collectScoreMetrics(
    scores: ReadonlyArray<DomainScoreInput>,
    mode: GameMode
): ScoreMetrics {
    const metrics: ScoreMetrics = {
        families: {
            overdrive: 0,
            slowtempo: 0,
            hardmode: 0,
            afterdark: 0,
            nomod: 0,
            easy: 0,
            safetynet: 0,
            oneshot: 0
        },
        hosts: new Set<string>(),
        creditedMappers: new Map<string, number>(),
        mapperSets: new Map<string, Set<number>>(),
        artistCounts: new Map<string, number>(),
        artistSets: new Map<string, Set<number>>(),
        mapsetScores: new Map<number, number>(),
        mapsetDiffs: new Map<number, Set<number>>(),
        artists: new Set<string>(),
        modPatterns: new Set<string>()
    };

    for (const score of scores) {
        const mods = extractRawScoreMods(score);
        metrics.modPatterns.add([...mods].sort((a, b) => a.localeCompare(b)).join(',') || 'NM');
        recordScoreFamilies(metrics.families, mods, mode);

        const setId = score.beatmapset?.id ?? score.beatmap?.beatmapset_id;
        const diffId = score.beatmap?.id ?? score.beatmap_id;
        if (isPositiveInt(setId)) {
            metrics.mapsetScores.set(setId, (metrics.mapsetScores.get(setId) || 0) + 1);
            if (isPositiveInt(diffId)) {
                addToNestedSet(metrics.mapsetDiffs, setId, diffId);
            }
        }
        recordScoreCredits(metrics, score, setId);
    }

    return metrics;
}
