'use client';

import { clubClassName, getClubDefinition } from '@/entities/club';
import { formatNumber } from '@/shared/lib';
import type { ClubAssignment, ClubCommunityStats } from '@osu-wrapped/contracts';

export interface ClubRevealSlideProps {
    club: ClubAssignment | null;
    clubCommunity?: ClubCommunityStats;
    demo: boolean;
    revealed: boolean;
    hatching: boolean;
    reducedMotion: boolean;
    onBeginReveal: () => void;
    onCompleteReveal: () => void;
}

function ClubCommunityNotice({
    clubId,
    community,
    demo
}: {
    clubId: string;
    community?: ClubCommunityStats;
    demo: boolean;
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
    const row = community.clubs.find((entry) => entry.id === clubId);
    if (!row) return null;

    return (
        <p className="club-community">
            You’re among <strong>{row.percentage.toFixed(1)}%</strong> of Wrapped participants with
            this primary club.
            <small>
                Based on {formatNumber(community.total)} participants ({community.mode},{' '}
                {community.year}). Refresh the page for updated counts. Figures may be up to a
                minute old.
            </small>
        </p>
    );
}

function ClubRevealedView({
    club,
    clubCommunity,
    demo
}: {
    club: ClubAssignment;
    clubCommunity?: ClubCommunityStats;
    demo: boolean;
}) {
    const def = getClubDefinition(club.id);
    if (!def) return null;
    const secondaryDef = getClubDefinition(club.secondary?.id);

    return (
        <>
            <div className="club-reveal-burst" aria-hidden="true" />
            <div className={`playstyle-club ${clubClassName(club.id)}`}>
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
                        <path d={def.icon} />
                    </svg>
                </div>
                <div className="club-copy">
                    <h3>{def.name}</h3>
                    <p className="club-motto">{def.motto}</p>
                    <p className="club-reason">{club.reason}</p>
                    {club.sampleNote ? <p className="club-sample-note">{club.sampleNote}</p> : null}
                    {club.secondary && secondaryDef ? (
                        <div className={`club-secondary ${clubClassName(club.secondary.id)}`}>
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
                                <p>{club.secondary.reason}</p>
                            </div>
                        </div>
                    ) : null}
                    <ClubCommunityNotice clubId={club.id} community={clubCommunity} demo={demo} />
                </div>
            </div>
        </>
    );
}

export function ClubRevealSlide({
    club,
    clubCommunity,
    demo,
    revealed,
    hatching,
    onBeginReveal,
    onCompleteReveal
}: ClubRevealSlideProps) {
    if (!club || !getClubDefinition(club.id)) {
        return (
            <div className="club-pending">
                <h3>Your club is taking shape.</h3>
                <p>At least one available 2026 score is needed to assign a playstyle club.</p>
            </div>
        );
    }

    if (revealed) {
        return <ClubRevealedView club={club} clubCommunity={clubCommunity} demo={demo} />;
    }

    return (
        <div className="club-sealed">
            <button
                type="button"
                className={`club-reveal-trigger${hatching ? ' club-hatching' : ''}`}
                data-club-reveal
                disabled={hatching}
                onClick={onBeginReveal}
            >
                <span
                    className="club-seal-visual"
                    aria-hidden="true"
                    onAnimationEnd={(event) => {
                        if (
                            event.target === event.currentTarget &&
                            event.animationName === 'club-hatch-evolve'
                        ) {
                            onCompleteReveal();
                        }
                    }}
                >
                    <span className="club-seal-orbit" />
                    <span className="club-seal-icon" aria-hidden="true">
                        <svg
                            viewBox="0 0 100 100"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3"
                        >
                            <path d="M50 8L83 26V66L50 90L17 66V26Z" />
                            <path
                                d="M40 38C40 22 65 22 65 39C65 49 51 47 51 60"
                                strokeLinecap="round"
                            />
                            <circle cx="51" cy="71" r="2" fill="currentColor" />
                        </svg>
                    </span>
                    {hatching ? (
                        <>
                            <span className="club-hatch-light" />
                            <svg
                                className="club-hatch-cracks"
                                viewBox="0 0 100 100"
                                aria-hidden="true"
                            >
                                <path d="M50 8L44 29L56 40L45 55L55 72L50 90M45 55L25 61L17 66M56 40L72 33L83 26" />
                            </svg>
                        </>
                    ) : null}
                </span>
                <b>{hatching ? 'Something is awakening…' : 'Reveal my club'}</b>
                <small>
                    {hatching
                        ? 'Your playstyle is taking shape.'
                        : 'There’s a place for your kind of play.'}
                </small>
            </button>
        </div>
    );
}
