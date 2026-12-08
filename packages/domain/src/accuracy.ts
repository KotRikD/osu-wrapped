import { isFiniteNumber } from './runtime-helpers.js';

export type AccuracyGrade = 'SS' | 'S' | 'A' | 'B' | 'C' | 'D';

/** Compute a letter grade for an accuracy percentage in [0, 100]. */
export function accuracyRank(value: number | null | undefined): AccuracyGrade | null {
    if (!isFiniteNumber(value)) {
        return null;
    }
    if (value >= 100) return 'SS';
    if (value >= 95) return 'S';
    if (value >= 90) return 'A';
    if (value >= 85) return 'B';
    if (value >= 70) return 'C';
    return 'D';
}

/** Alias for accuracyRank. */
export const accuracyGrade = accuracyRank;

/** Format a score accuracy percentage to two decimal places or hyphen fallback. */
export function formatScoreAccuracy(value: number | null | undefined): string {
    return isFiniteNumber(value) && value >= 0 && value <= 100 ? value.toFixed(2) + '%' : '-';
}
