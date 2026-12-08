'use client';

import { ModalDialog } from '@/shared/ui';
import type { ModRankingRow } from '@osu-wrapped/contracts';
import { ModIcons } from './ModIcons';

export interface ModBreakdownModalProps {
    open: boolean;
    onClose: () => void;
    modUsage: ReadonlyArray<ModRankingRow>;
}

/** Modal displaying personal mod frequency rankings across selected 2026 plays. */
export function ModBreakdownModal({ open, onClose, modUsage }: ModBreakdownModalProps) {
    return (
        <ModalDialog
            open={open}
            onClose={onClose}
            title="Your mod rankings"
            className="mod-breakdown-dialog"
        >
            <div>
                {modUsage.length === 0 ? (
                    <p className="global-empty">No selected scores available to rank mods.</p>
                ) : (
                    <ol className="global-mod-usage personal-mod-usage">
                        {modUsage.map((row) => (
                            <li key={row.mod}>
                                <span className="global-place">
                                    {String(row.rank).padStart(2, '0')}
                                </span>
                                <span className="global-mod-name">
                                    <ModIcons mods={[row.mod]} />
                                    <b>{row.mod === 'NM' ? 'No Mod' : row.mod}</b>
                                </span>
                                <span className="global-mod-count">
                                    <strong>{row.count}</strong>{' '}
                                    {row.count === 1 ? 'score' : 'scores'}
                                    <small>
                                        {row.percentage.toFixed(2)}% of {row.total}
                                    </small>
                                </span>
                            </li>
                        ))}
                    </ol>
                )}
            </div>
            <p className="replay-note">
                CL excluded. Plays with multiple mods count toward each mod.
            </p>
        </ModalDialog>
    );
}
