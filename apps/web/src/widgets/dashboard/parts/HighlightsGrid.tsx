'use client';

import { clubClassName, getClubDefinition } from '@/entities/club';
import { rarityText, resolveMedalSrc } from '@/entities/wrapped-review';
import { formatNumber, formatScoreDate } from '@/shared/lib';
import { ExternalArrowIcon, SafeImg } from '@/shared/ui';
import type { ClubAssignment, ClubCommunityStats, WrappedReview } from '@osu-wrapped/contracts';

export interface HighlightsGridProps {
    review: WrappedReview;
    onOpenClubLegend: () => void;
}

function ClubCommunityNotice({
    clubId,
    community,
    demo
}: {
    clubId: string;
    community?: ClubCommunityStats | null;
    demo?: boolean;
}) {
    if (demo || !community) return null;
    if (community.status === 'collecting') {
        return (
            <p className="club-community">
                Community club percentages unlock after {community.minimum} participants for this
                mode.
            </p>
        );
    }
    if (community.status !== 'ready') {
        return (
            <p className="club-community">
                Community club percentages are temporarily unavailable.
            </p>
        );
    }
    const readyRow = community.clubs.find((row) => row.id === clubId);
    if (!readyRow) return null;
    return (
        <p className="club-community">
            You’re among <strong>{readyRow.percentage.toFixed(1)}%</strong> of Wrapped participants
            with this primary club.
            <small>
                Based on {formatNumber(community.total)} participants ({community.mode},{' '}
                {community.year}). Refresh the page for updated counts. Figures may be up to a
                minute old.
            </small>
        </p>
    );
}

function SecondaryClubBlock({ secondary }: { secondary?: ClubAssignment['secondary'] }) {
    const secondaryDef = getClubDefinition(secondary?.id);
    if (!secondary || !secondaryDef) return null;

    return (
        <div className={`club-secondary ${clubClassName(secondary.id)}`}>
            <span className="club-secondary-icon" aria-hidden="true">
                <svg
                    viewBox="0 0 100 100"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <path d={secondaryDef.icon} />
                </svg>
            </span>
            <div>
                <span className="club-secondary-caption">SECONDARY ARCHETYPE</span>
                <b>{secondaryDef.name}</b>
                <p>{secondary.reason}</p>
            </div>
        </div>
    );
}

function PlaystyleClubCard({
    review,
    onOpenClubLegend
}: {
    review: WrappedReview;
    onOpenClubLegend: () => void;
}) {
    const result = review.club;
    const club = getClubDefinition(result?.id);
    if (!result || !club) {
        return (
            <article className="panel club-panel">
                <div className="club-pending">
                    <h3>Your club is taking shape.</h3>
                    <p>At least one available 2026 score is needed to assign a playstyle club.</p>
                </div>
            </article>
        );
    }

    return (
        <article className="panel club-panel">
            <div className={`playstyle-club ${clubClassName(result.id)}`}>
                <div className="club-emblem" aria-hidden="true">
                    <svg
                        viewBox="0 0 100 100"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    >
                        <circle cx="50" cy="50" r="43" strokeWidth="1" opacity=".4" />
                        <path d={club.icon} />
                    </svg>
                </div>
                <div className="club-copy">
                    <h3>{club.name}</h3>
                    <p className="club-motto">{club.motto}</p>
                    <p className="club-reason">{result.reason}</p>
                    {result.sampleNote ? (
                        <p className="club-sample-note">{result.sampleNote}</p>
                    ) : null}
                    <SecondaryClubBlock secondary={result.secondary} />
                    <ClubCommunityNotice
                        clubId={result.id}
                        community={review.clubCommunity}
                        demo={review.demo}
                    />
                    <button
                        type="button"
                        className="club-legend-trigger"
                        aria-haspopup="dialog"
                        onClick={onOpenClubLegend}
                    >
                        <span>How your club was chosen</span>
                        <ExternalArrowIcon size={14} />
                    </button>
                </div>
            </div>
        </article>
    );
}

function RarestMedalCard({ review }: { review: WrappedReview }) {
    const medal = review.rarestMedal;
    let title = 'Rarest medal earned in 2026';
    if (review.demo) {
        title = 'Example medal (Demo)';
    } else if (review.rarestMedalStatus === 'partial') {
        title = 'Rarest matched medal earned in 2026';
    }

    if (!medal) {
        return (
            <article className="panel rarest-medal-panel">
                <div className="rarest-medal">
                    <div>
                        <span className="medal-caption">{title}</span>
                        <b>
                            {review.rarestMedalStatus === 'none'
                                ? 'No medals earned in 2026'
                                : 'Medal rarity unavailable'}
                        </b>
                    </div>
                </div>
            </article>
        );
    }

    const medalImg = resolveMedalSrc(medal, Boolean(review.demo));

    return (
        <article className="panel rarest-medal-panel">
            <div className="rarest-medal">
                <SafeImg src={medalImg} width={88} height={88} />
                <div>
                    <span className="medal-caption">{title}</span>
                    <b>{medal.name}</b>
                    <span className="medal-rarity-line">
                        <strong className="medal-rarity-value">
                            {rarityText(medal.rarityPercent)}
                        </strong>{' '}
                        of Osekai-tracked users (
                        {review.demo
                            ? `snapshot ${medal.raritySnapshot ?? ''}`
                            : 'current estimate'}
                        )
                    </span>
                    {review.demo ? (
                        <>
                            <span>Fictional demo achievement.</span>
                            <span>Example earned date: Jun 1, 2026 UTC</span>
                        </>
                    ) : (
                        <span>Earned {formatScoreDate(medal.earnedAt)} UTC</span>
                    )}
                    <a
                        className="medal-source-link"
                        href={`https://osekai.net/medals/?medal=${encodeURIComponent(String(medal.id))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <span>
                            {review.demo ? 'Explore medal on Osekai' : 'Rarity source: Osekai'}
                        </span>
                        <ExternalArrowIcon size={13} />
                    </a>
                </div>
            </div>
        </article>
    );
}

/** Playstyle club identity card + rarest 2026 medal showcase card. */
export function HighlightsGrid({ review, onOpenClubLegend }: HighlightsGridProps) {
    return (
        <div className="personal-highlights-grid">
            <PlaystyleClubCard review={review} onOpenClubLegend={onOpenClubLegend} />
            <RarestMedalCard review={review} />
        </div>
    );
}
