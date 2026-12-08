'use client';

import {
    MAPPING_CLUBS,
    type MappingClubDefinition,
    MappingClubIcon,
    MappingCommunityBlock,
    assignMappingClub,
    mapperCountLabel,
    mappingClubMatches
} from '@/entities/club';
import { ModalDialog } from '@/shared/ui';
import type { MappingStats } from '@osu-wrapped/contracts';

export interface MappingLegendModalProps {
    open: boolean;
    onClose: () => void;
    mapping?: MappingStats | null;
}

function qualificationLabel(
    club: MappingClubDefinition,
    primary: MappingClubDefinition | undefined,
    matches: ReadonlyArray<MappingClubDefinition>
): string {
    if (club === primary) return 'Your mapping club';
    return matches.includes(club) ? 'Also qualifies' : 'Not yet qualified';
}

/** Modal explaining all 6 mapping clubs, qualification rules, and community percentages. */
export function MappingLegendModal({ open, onClose, mapping }: MappingLegendModalProps) {
    const matches = mappingClubMatches(mapping);
    const primary = assignMappingClub(mapping);
    const stats = mapping?.community;
    const primaryRow =
        primary && stats?.status === 'ready'
            ? stats.clubs.find((entry) => entry.id === primary.id)
            : undefined;

    return (
        <ModalDialog
            open={open}
            onClose={onClose}
            title="Mapping club legend"
            className="club-legend-dialog mapping-legend-dialog"
        >
            <div className="club-legend-content">
                <p className="replay-note">
                    Hosted mapsets first submitted in 2026 across all modes. First matching tier
                    wins.
                </p>

                {primary && stats?.status === 'ready' && primaryRow && stats.total > 0 ? (
                    <div className={`mapping-legend-community mapping-club-${primary.id}`}>
                        <p>
                            You’re among <strong>{primaryRow.percentage.toFixed(1)}%</strong> of
                            participating mappers with this primary club.
                        </p>
                        <small>
                            {mapperCountLabel(primaryRow.count, stats.total)} (all modes, 2026).
                            Refresh the page for updated counts. Figures may be up to a minute old.
                        </small>
                    </div>
                ) : (
                    <div className="mapping-legend-community">
                        <MappingCommunityBlock mapping={mapping} clubId={primary?.id} compact />
                    </div>
                )}

                <div className="mapping-club-grid">
                    {MAPPING_CLUBS.map((club) => {
                        const isCurrent = club === primary;
                        return (
                            <article key={club.id} className={`mapping-club-${club.id}`}>
                                <h4>
                                    <span className="mapping-club-legend-icon">
                                        <MappingClubIcon id={club.id} />
                                    </span>
                                    {club.name}
                                </h4>
                                <p>{club.motto}</p>
                                <small>{club.rule}</small>
                                <b className={isCurrent ? 'mapping-club-current' : undefined}>
                                    {qualificationLabel(club, primary ?? undefined, matches)}
                                </b>
                                <MappingCommunityBlock mapping={mapping} clubId={club.id} compact />
                            </article>
                        );
                    })}
                </div>
            </div>
        </ModalDialog>
    );
}
