'use client';

import {
    MappingClubIcon,
    MappingCommunityBlock,
    type ReadyMappingStats,
    assignMappingClub
} from '@/entities/club';
import { ExternalArrowIcon } from '@/shared/ui';

export function MappingClubCard({
    mapping,
    onOpenLegend
}: {
    mapping: ReadyMappingStats;
    onOpenLegend: () => void;
}) {
    if (mapping.created <= 0) return null;
    const club = assignMappingClub(mapping);
    const clubClass = club ? ` mapping-club-${club.id}` : '';

    return (
        <div className={`mapping-club-badge${clubClass}`}>
            {club ? (
                <span className="mapping-club-symbol" aria-hidden="true">
                    <MappingClubIcon id={club.id} />
                </span>
            ) : null}
            <div>
                <small>Mapping club</small>
                <strong>{club ? club.name : 'Your mapping identity is taking shape.'}</strong>
                <p>
                    {club
                        ? club.motto
                        : 'None of the six club requirements are met yet. Keep creating!'}
                </p>
                {club ? <p className="mapping-club-criteria">{club.rule}</p> : null}
                <button
                    type="button"
                    className="club-legend-trigger mapping-legend-trigger"
                    aria-haspopup="dialog"
                    onClick={onOpenLegend}
                >
                    <span>How your club was chosen</span>
                    <ExternalArrowIcon size={14} />
                </button>
            </div>
            {mapping.community ? (
                <div className="mapping-club-community-side">
                    <MappingCommunityBlock mapping={mapping} clubId={club?.id} />
                </div>
            ) : null}
        </div>
    );
}
