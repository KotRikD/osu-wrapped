'use client';

import { GAME_MODE_LABELS } from '@/shared/lib';
import { GAME_MODES, type GameMode } from '@osu-wrapped/contracts';

export interface ModeSwitcherProps {
    mode: GameMode;
    disabled?: boolean;
    onChange: (nextMode: GameMode) => void;
}

/** Segmented 4-ruleset mode picker (`osu!`, `osu!taiko`, `osu!catch`, `osu!mania`). */
export function ModeSwitcher({ mode, disabled = false, onChange }: ModeSwitcherProps) {
    return (
        <div className="mode-picker" aria-label="Game mode">
            {GAME_MODES.map((id) => (
                <button
                    key={id}
                    type="button"
                    data-mode={id}
                    aria-pressed={mode === id}
                    disabled={disabled}
                    onClick={() => onChange(id)}
                >
                    {GAME_MODE_LABELS[id]}
                </button>
            ))}
        </div>
    );
}
