import type { DomainScoreInput } from './types.js';

export interface ComboSummary {
    combo: number | null;
    fullCombo: boolean;
}

/** Extract validated combo count and confirmed full-combo status from a score. */
export function comboInfo(score: Partial<DomainScoreInput> | null | undefined): ComboSummary {
    const raw = score?.combo ?? score?.max_combo;
    const combo = typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0 ? raw : null;
    const flag = [score?.fullCombo, score?.is_perfect_combo, score?.perfect].find(
        (value) => typeof value === 'boolean'
    );
    return {
        combo,
        fullCombo: combo !== null && combo > 0 && score?.passed !== false && flag === true
    };
}

/** Format combo value for display. */
export function comboLabel(score: Partial<DomainScoreInput> | null | undefined): string {
    const { combo } = comboInfo(score);
    return combo === null ? 'Combo unavailable' : combo.toLocaleString('en-US') + '×';
}
