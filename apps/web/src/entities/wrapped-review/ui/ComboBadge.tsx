import { comboInfo, comboLabel } from '@osu-wrapped/domain';

export interface ComboBadgeProps {
    combo?: number | null;
    fullCombo?: boolean;
    max_combo?: number | null;
    is_perfect_combo?: boolean;
    perfect?: boolean;
    passed?: boolean;
}

/** Render a score combo count with full-combo highlight styling. */
export function ComboBadge(score: ComboBadgeProps) {
    const { fullCombo } = comboInfo(score);
    const label = comboLabel(score);

    return (
        <span
            className={`score-combo${fullCombo ? ' is-full-combo' : ''}`}
            aria-label={fullCombo ? `Full combo: ${label}` : undefined}
        >
            {label}
        </span>
    );
}
