import type { BeatmapAverages, BeatmapMetricPair, GameMode } from '@osu-wrapped/contracts';
import {
    type BeatmapMetricNumbers,
    SUPPORTED_MODS,
    type ScoreBeatmapValuesResult,
    VARIABLE_MODS,
    applyAttributeOverrides,
    applyDifficultyAdjustAndKeys,
    applyEzHrMods,
    applyRulesetMasks,
    applySpeedRate,
    computeSpeedRate,
    normalizeModObjects,
    validNonNegative
} from './beatmap-average-mods.js';
import { isFiniteNumber } from './runtime-helpers.js';
import type { DomainScoreInput } from './types.js';

export type { BeatmapMetricNumbers, ScoreBeatmapValuesResult };
export const METRIC_FIELDS = ['stars', 'ar', 'hp', 'bpm', 'od', 'length', 'cs'] as const;

/** Compute base and mod-adjusted beatmap attributes for a single score. */
export function scoreBeatmapValues(
    score: DomainScoreInput,
    mode: GameMode = 'osu'
): ScoreBeatmapValuesResult {
    const map = score.beatmap || {};
    const mods = normalizeModObjects(score.mods);
    const names = new Set(mods.map((m) => m.acronym));
    const base: BeatmapMetricNumbers = {
        stars: validNonNegative(map.difficulty_rating),
        ar: validNonNegative(map.ar),
        hp: validNonNegative(map.drain),
        bpm: isFiniteNumber(map.bpm) && map.bpm > 0 ? validNonNegative(map.bpm) : null,
        od: validNonNegative(map.accuracy),
        length: validNonNegative(map.total_length),
        cs: validNonNegative(map.cs)
    };
    const adjusted: BeatmapMetricNumbers = { ...base };
    applyEzHrMods(adjusted, names);
    applyDifficultyAdjustAndKeys(adjusted, base, mods, mode);
    applySpeedRate(adjusted, computeSpeedRate(mods), mode);

    const converted = typeof map.mode === 'string' && map.mode !== mode;
    if (converted) {
        base.stars = null;
    }
    const difficultyMods = converted || mods.some((m) => m.acronym !== 'NM' && m.acronym !== 'CL');
    if (difficultyMods) {
        adjusted.stars = null;
    }
    if (mode !== 'osu' && difficultyMods) {
        adjusted.od = null;
    }
    if (mods.some((m) => VARIABLE_MODS.has(m.acronym) || !SUPPORTED_MODS.has(m.acronym))) {
        for (const field of METRIC_FIELDS) {
            adjusted[field] = null;
        }
    }

    applyAttributeOverrides(adjusted, score);
    const result: ScoreBeatmapValuesResult = { base, adjusted };
    applyRulesetMasks(result, mode);
    return result;
}

function summarizeMetricField(
    values: ReadonlyArray<ScoreBeatmapValuesResult>,
    field: keyof BeatmapMetricNumbers
): BeatmapMetricPair {
    const compute = (kind: 'base' | 'adjusted') => {
        const numbers = values.map((row) => row[kind][field]).filter(isFiniteNumber);
        return {
            value: numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null,
            count: numbers.length
        };
    };
    return {
        base: compute('base'),
        adjusted: compute('adjusted')
    };
}

/** Compute unweighted base and mod-adjusted beatmap averages across scores. */
export function beatmapAverages(
    scores: ReadonlyArray<DomainScoreInput>,
    mode: GameMode = 'osu'
): BeatmapAverages {
    const values = scores.map((score) => scoreBeatmapValues(score, mode));
    return {
        total: scores.length,
        mode,
        metrics: {
            stars: summarizeMetricField(values, 'stars'),
            ar: summarizeMetricField(values, 'ar'),
            hp: summarizeMetricField(values, 'hp'),
            bpm: summarizeMetricField(values, 'bpm'),
            od: summarizeMetricField(values, 'od'),
            length: summarizeMetricField(values, 'length'),
            cs: summarizeMetricField(values, 'cs')
        }
    };
}
