'use client';

import {
    CLUBS,
    CLUB_LEGEND_ORDER,
    CLUB_SIGNALS,
    type ClubId,
    clubClassName
} from '@/entities/club';
import { formatNumber } from '@/shared/lib';
import { ModalDialog } from '@/shared/ui';
import type { ClubAssignment, ClubCommunityStats } from '@osu-wrapped/contracts';

export interface ClubLegendModalProps {
    open: boolean;
    onClose: () => void;
    club: ClubAssignment | null;
    clubCommunity?: ClubCommunityStats;
    demo?: boolean;
}

function ClubCommunitySummary({
    club,
    clubCommunity,
    demo
}: {
    club: ClubAssignment | null;
    clubCommunity?: ClubCommunityStats;
    demo?: boolean;
}) {
    if (demo || !clubCommunity) return null;
    if (clubCommunity.status === 'collecting') {
        return (
            <p className="club-community">
                Community club percentages unlock after {clubCommunity.minimum} participants for
                this mode.
            </p>
        );
    }
    if (clubCommunity.status !== 'ready') {
        return (
            <p className="club-community">
                Community club percentages are temporarily unavailable.
            </p>
        );
    }
    const row = clubCommunity.clubs.find((entry) => entry.id === club?.id);
    if (!row) return null;
    return (
        <p className="club-community">
            You’re among <strong>{row.percentage.toFixed(1)}%</strong> of Wrapped participants with
            this primary club.
            <small>
                Based on {formatNumber(clubCommunity.total)} participants ({clubCommunity.mode},{' '}
                {clubCommunity.year}). Refresh the page for updated counts. Figures may be up to a
                minute old.
            </small>
        </p>
    );
}

function ClubCompatibilityBadge({
    club,
    id,
    name
}: {
    club: ClubAssignment | null;
    id: ClubId;
    name: string;
}) {
    const match = club?.matches.find((row) => row.id === id);
    const available = Array.isArray(club?.matches);
    let strength: number | null = null;
    if (match && Number.isFinite(match.strength)) {
        strength = Math.max(0, Math.min(100, match.strength));
    } else if (available) {
        strength = 0;
    }
    const label = strength === null ? '-' : strength.toFixed(1);
    let note = 'Generate a review to calculate match strength.';
    if (strength !== null) {
        note = match
            ? `Evidence-adjusted club strength: ${strength.toFixed(1)} out of 100. This is a heuristic match score, not a probability or community share.`
            : 'No qualifying signal for this club in your available selected data.';
    }

    return (
        <span
            className="club-compatibility"
            title={note}
            aria-label={`${name} match strength: ${label}`}
        >
            <strong>{label}</strong>
            <small>Match strength</small>
        </span>
    );
}

/** Modal showing all 27 playstyle clubs, selection rules, match strengths, and community shares. */
export function ClubLegendModal({
    open,
    onClose,
    club,
    clubCommunity,
    demo = false
}: ClubLegendModalProps) {
    const readyCommunity = !demo && clubCommunity?.status === 'ready' ? clubCommunity : null;

    return (
        <ModalDialog
            open={open}
            onClose={onClose}
            title="Playstyle club legend"
            className="club-legend-dialog"
        >
            <div className="club-legend-content">
                <p className="replay-note">
                    27 playstyle clubs scored out of 100 from your 2026 top-200 plays. The strongest
                    signal becomes your primary club; the next becomes your secondary.
                </p>
                <ClubCommunitySummary club={club} clubCommunity={clubCommunity} demo={demo} />
                <div className="club-legend-grid">
                    {CLUB_LEGEND_ORDER.map((id) => {
                        const def = CLUBS[id];
                        const isPrimary = club?.id === id;
                        const isSecondary = !isPrimary && club?.secondary?.id === id;
                        const communityRow = readyCommunity?.clubs.find((row) => row.id === id);
                        let roleBadge: string | null = null;
                        if (isPrimary) roleBadge = 'Your club';
                        else if (isSecondary) roleBadge = 'Secondary';

                        return (
                            <article
                                key={id}
                                className={`club-legend-card ${clubClassName(id)}`}
                                aria-label={isPrimary ? `${def.name}, your club` : undefined}
                            >
                                <ClubCompatibilityBadge club={club} id={id} name={def.name} />
                                <div className="club-legend-heading">
                                    <svg
                                        aria-hidden="true"
                                        viewBox="0 0 100 100"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="4"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    >
                                        <path d={def.icon} />
                                    </svg>
                                    <h3>{def.name}</h3>
                                    {roleBadge ? (
                                        <span className="club-legend-current">{roleBadge}</span>
                                    ) : null}
                                </div>
                                <p className="club-legend-motto">{def.motto}</p>
                                <p>{CLUB_SIGNALS[id]}</p>
                                {communityRow && readyCommunity ? (
                                    <p className="club-legend-share">
                                        <strong>{communityRow.percentage.toFixed(1)}%</strong> (
                                        {formatNumber(communityRow.count)} of{' '}
                                        {formatNumber(readyCommunity.total)} participants, primary
                                        club)
                                    </p>
                                ) : null}
                            </article>
                        );
                    })}
                </div>
            </div>
        </ModalDialog>
    );
}
