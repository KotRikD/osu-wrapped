'use client';

import { downloadReviewJson } from '@/features/recap-share';
import { formatNumber } from '@/shared/lib';
import { DownloadArrowIcon, PlayTriangleIcon } from '@/shared/ui';
import type { WrappedReview } from '@osu-wrapped/contracts';

export interface ReviewActionBarProps {
    review: WrappedReview;
    previewPlayer?: string | null;
    mappingOnlyMode?: boolean;
    refreshing?: boolean;
    onOpenExperience: () => void;
    onOpenRecap: () => void;
    onOpenShare: () => void;
    onRefreshWrapped: () => void;
}

/** Action bar above personal Wrapped panels with Experience, Recap, JSON export, and Refresh. */
export function ReviewActionBar({
    review,
    previewPlayer,
    mappingOnlyMode = false,
    refreshing = false,
    onOpenExperience,
    onOpenRecap,
    onOpenShare,
    onRefreshWrapped
}: ReviewActionBarProps) {
    let statusText = 'Connected / Your osu! profile';
    if (mappingOnlyMode) {
        statusText = 'Connected / Your mapping year';
    } else if (review.demo) {
        statusText = 'Demo / Saved snapshot (fictional scores)';
    } else if (previewPlayer) {
        statusText = 'Local / Player preview';
    }

    return (
        <>
            <div className="review-meta">
                <span className="review-meta-status">{statusText}</span>
                <div>
                    <button type="button" id="story-replay" onClick={onOpenExperience}>
                        <PlayTriangleIcon size={14} />
                        <span>Play Experience</span>
                    </button>
                    <button type="button" id="share" onClick={onOpenRecap}>
                        <DownloadArrowIcon size={14} />
                        <span>Save recap card</span>
                    </button>
                    <button type="button" id="export" onClick={() => downloadReviewJson(review)}>
                        <DownloadArrowIcon size={14} />
                        <span>Export JSON</span>
                    </button>
                    {!review.demo && !previewPlayer ? (
                        <button
                            type="button"
                            id="refresh-wrapped"
                            disabled={refreshing}
                            onClick={onRefreshWrapped}
                        >
                            {refreshing ? 'Refreshing…' : 'Refresh Wrapped'}
                        </button>
                    ) : null}
                    <button
                        type="button"
                        id="social-share"
                        className="card-share-icon"
                        title="Share card"
                        aria-label="Share recap card"
                        onClick={onOpenShare}
                    >
                        <svg
                            viewBox="0 0 24 24"
                            width="18"
                            height="18"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                        >
                            <circle cx="18" cy="5" r="3" />
                            <circle cx="6" cy="12" r="3" />
                            <circle cx="18" cy="19" r="3" />
                            <path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" />
                        </svg>
                    </button>
                </div>
            </div>

            {mappingOnlyMode ? (
                <div className="notice">
                    Your mapping Wrapped is ready. You have no eligible 2026 scores in this mode, so
                    score-based statistics and playstyle clubs are omitted. Your hosted mapsets
                    first submitted in 2026 are included across all modes.
                </div>
            ) : (
                <div className="notice">
                    {review.demo
                        ? 'You’re exploring real beatmaps with fictional example scores and profile activity. Connect osu! to see your own year.'
                        : 'Your 2026 year-to-date review is ready.'}{' '}
                    Score-based stats use{' '}
                    <strong>
                        {formatNumber(review.sampleCount)} scores dated in 2026 from your current
                        top 200 best plays
                    </strong>{' '}
                    for the selected mode. These are not your 200 best plays from 2026 or a complete
                    annual archive. Playcounts, replay views and medals come from profile history.
                </div>
            )}
        </>
    );
}
