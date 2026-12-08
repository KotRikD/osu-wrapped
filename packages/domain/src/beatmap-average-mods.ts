import type { GameMode } from '@osu-wrapped/contracts';
import { isFiniteNumber } from './runtime-helpers.js';
import type { DomainScoreInput } from './types.js';

export interface BeatmapMetricNumbers {
    stars: number | null;
    ar: number | null;
    hp: number | null;
    bpm: number | null;
    od: number | null;
    length: number | null;
    cs: number | null;
}

export interface ScoreBeatmapValuesResult {
    base: BeatmapMetricNumbers;
    adjusted: BeatmapMetricNumbers;
}

export interface NormalizedMod {
    acronym: string;
    settings?: Record<string, unknown>;
}

export const SUPPORTED_MODS = new Set([
    'NM',
    'CL',
    'HD',
    'HR',
    'EZ',
    'DT',
    'NC',
    'HT',
    'DC',
    'FL',
    'NF',
    'SD',
    'PF',
    'SO',
    'RX',
    'AP',
    'AT',
    'CN',
    'TD',
    'MR',
    'RD',
    'DA',
    'FI',
    '1K',
    '2K',
    '3K',
    '4K',
    '5K',
    '6K',
    '7K',
    '8K',
    '9K',
    '10K'
]);

export const VARIABLE_MODS = new Set(['WU', 'WD', 'AS']);
const SPEED_MODS = new Set(['DT', 'NC', 'HT', 'DC']);

const HR_MULTIPLIERS: ReadonlyArray<readonly [keyof BeatmapMetricNumbers, number]> = [
    ['ar', 1.4],
    ['od', 1.4],
    ['hp', 1.4],
    ['cs', 1.3]
];

const DA_KEYS: ReadonlyArray<readonly [keyof BeatmapMetricNumbers, string]> = [
    ['ar', 'approach_rate'],
    ['od', 'overall_difficulty'],
    ['hp', 'drain_rate'],
    ['cs', 'circle_size']
];

export const validNonNegative = (value: unknown): number | null =>
    isFiniteNumber(value) && value >= 0 ? value : null;

export function normalizeModObjects(rawMods: DomainScoreInput['mods']): NormalizedMod[] {
    if (!Array.isArray(rawMods)) {
        return [];
    }
    const result: NormalizedMod[] = [];
    for (const mod of rawMods) {
        if (typeof mod === 'string') {
            result.push({ acronym: mod });
        } else if (mod && typeof mod === 'object' && typeof mod.acronym === 'string') {
            result.push(mod);
        }
    }
    return result;
}

export function computeSpeedRate(mods: ReadonlyArray<NormalizedMod>): number {
    const speed = mods.find((m) => SPEED_MODS.has(m.acronym));
    if (!speed) {
        return 1;
    }
    const configured = speed.settings?.speed_change ?? speed.settings?.speedChange;
    if (isFiniteNumber(configured) && configured > 0) {
        return configured;
    }
    return speed.acronym === 'DT' || speed.acronym === 'NC' ? 1.5 : 0.75;
}

export function applyEzHrMods(adjusted: BeatmapMetricNumbers, names: Set<string>): void {
    const hasEz = names.has('EZ');
    const hasHr = names.has('HR');
    for (const [field, multiplier] of HR_MULTIPLIERS) {
        const current = adjusted[field];
        if (current === null) {
            continue;
        }
        let next = hasEz ? current / 2 : current;
        if (hasHr) {
            next = Math.min(10, next * multiplier);
        }
        adjusted[field] = next;
    }
}

export function applyDifficultyAdjustAndKeys(
    adjusted: BeatmapMetricNumbers,
    base: BeatmapMetricNumbers,
    mods: ReadonlyArray<NormalizedMod>,
    mode: GameMode
): void {
    const da = mods.find((m) => m.acronym === 'DA')?.settings;
    if (da) {
        for (const [field, key] of DA_KEYS) {
            const override = da[key];
            if (isFiniteNumber(override)) {
                adjusted[field] = override;
            }
        }
    }
    if (mode === 'mania') {
        adjusted.cs = base.cs;
        const keys = mods.find((m) => /^([1-9]|10)K$/.test(m.acronym));
        if (keys) {
            adjusted.cs = Number(keys.acronym.slice(0, -1));
        }
    }
}

export function applySpeedRate(adjusted: BeatmapMetricNumbers, rate: number, mode: GameMode): void {
    if (rate === 1) {
        return;
    }
    if (adjusted.bpm !== null) {
        adjusted.bpm *= rate;
    }
    if (adjusted.length !== null) {
        adjusted.length /= rate;
    }
    if (adjusted.ar !== null && (mode === 'osu' || mode === 'fruits')) {
        const ms =
            (adjusted.ar < 5 ? 1800 - 120 * adjusted.ar : 1200 - 150 * (adjusted.ar - 5)) / rate;
        adjusted.ar = ms > 1200 ? (1800 - ms) / 120 : 5 + (1200 - ms) / 150;
    }
    if (adjusted.od !== null && mode === 'osu') {
        adjusted.od = (80 - (80 - 6 * adjusted.od) / rate) / 6;
    }
}

export function applyAttributeOverrides(
    adjusted: BeatmapMetricNumbers,
    score: DomainScoreInput
): void {
    const attributes = score.wrappedAttributes;
    if (!attributes || typeof attributes !== 'object') {
        return;
    }
    if (validNonNegative(attributes.star_rating) !== null) {
        adjusted.stars = attributes.star_rating as number;
    }
    if (isFiniteNumber(attributes.approach_rate)) {
        adjusted.ar = attributes.approach_rate;
    }
    if (isFiniteNumber(attributes.overall_difficulty)) {
        adjusted.od = attributes.overall_difficulty;
    }
}

export function applyRulesetMasks(result: ScoreBeatmapValuesResult, mode: GameMode): void {
    // AR/CS/OD do not describe the same mechanics in every ruleset.
    if (mode !== 'osu' && mode !== 'fruits') {
        result.base.ar = null;
        result.adjusted.ar = null;
    }
    if (mode === 'taiko') {
        result.base.cs = null;
        result.adjusted.cs = null;
    }
    if (mode === 'fruits') {
        result.base.od = null;
        result.adjusted.od = null;
    }
}
