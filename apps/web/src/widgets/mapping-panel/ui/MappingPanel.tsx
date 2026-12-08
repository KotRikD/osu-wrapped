'use client';

import { formatNumber } from '@/shared/lib';
import type { MappingStats } from '@osu-wrapped/contracts';
import { MappingClubCard } from '../parts/MappingClubCard';
import { MappingShowcase } from '../parts/MappingShowcase';

export interface MappingPanelProps {
    mapping?: MappingStats | null;
    demo?: boolean;
    onOpenLegend: () => void;
}

function MappingBlueprintIcon() {
    return (
        <div className="mapping-art">
            <svg
                viewBox="0 0 120 120"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
            >
                <rect x="19" y="19" width="82" height="82" rx="8" />
                <path
                    d="M39 20V100M60 20V100M81 20V100M20 39H100M20 60H100M20 81H100"
                    opacity=".2"
                />
                <path d="M31 78L48 48L70 67L89 35" strokeWidth="3" />
                <circle cx="31" cy="78" r="4" fill="currentColor" />
                <circle cx="48" cy="48" r="4" fill="currentColor" />
                <circle cx="70" cy="67" r="4" fill="currentColor" />
                <circle cx="89" cy="35" r="4" fill="currentColor" />
            </svg>
        </div>
    );
}

/** Personal mapping statistics, mapping club card, and most-played 2026 upload preview. */
export function MappingPanel({ mapping, demo = false, onOpenLegend }: MappingPanelProps) {
    if (!mapping) return null;

    if (mapping.status !== 'ready') {
        return (
            <section className="panel mapping-panel">
                <h3>Your mapping year</h3>
                <p className="muted">Mapping statistics are temporarily unavailable.</p>
            </section>
        );
    }

    const popular =
        mapping.mostPopular &&
        Number.isSafeInteger(mapping.mostPopular.id) &&
        mapping.mostPopular.id > 0
            ? mapping.mostPopular
            : null;
    const playsText =
        mapping.totalPlays === null ? 'Unavailable' : formatNumber(mapping.totalPlays);

    return (
        <section className="panel mapping-panel">
            <div className="mapping-heading">
                <MappingBlueprintIcon />
                <div>
                    <h3>Your mapping year</h3>
                    <p>From your editor to someone else’s next favorite.</p>
                </div>
                <span className="panel-meta">{demo ? 'Demo (All modes)' : 'All modes'}</span>
            </div>

            <div className="mapping-counts">
                <div className="mapping-submitted">
                    <span className="mapping-stat-label">Ideas shared</span>
                    <strong>{formatNumber(mapping.created)}</strong>
                    <span>mapsets first submitted in 2026</span>
                </div>
                <div className="mapping-ranked">
                    <span className="mapping-stat-label">
                        <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            aria-hidden="true"
                        >
                            <path d="M12 3L15 5L19 6L20 10L19 15L15 19L12 21L8 19L4 15L3 10L5 6L9 5Z" />
                            <path d="M7.5 12L10.5 15L16.5 9" />
                        </svg>
                        Made it to ranked
                    </span>
                    <strong>{formatNumber(mapping.ranked)}</strong>
                    <span>of those are currently ranked</span>
                </div>
                <div className="mapping-total-plays">
                    <span className="mapping-stat-label">Plays inspired</span>
                    <strong>{playsText}</strong>
                    <span>all-time plays on these mapsets</span>
                </div>
            </div>

            <MappingClubCard mapping={mapping} onOpenLegend={onOpenLegend} />
            {popular ? <MappingShowcase popular={popular} demo={demo} /> : null}

            <p className="muted mapping-coverage">
                {demo
                    ? 'Fictional mapping counts. Featured beatmap belongs to its original mapper. '
                    : ''}
                Hosted mapsets first submitted January 1 - December 31, 2026 (UTC). Each set counts
                once across all modes. Excludes guest difficulties on other hosts’ sets, deleted
                sets, and unsubmitted local maps. Ranked status is current, rather than a historical
                record of every status change.
            </p>
        </section>
    );
}
