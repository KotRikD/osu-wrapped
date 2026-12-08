'use client';

import {
    accuracyRank,
    favoriteModLabel,
    favoriteModNote,
    favoriteModPercentage
} from '@/entities/wrapped-review';
import { ModIcons } from '@/features/mod-breakdown';
import { formatNumber, gradeColorTone } from '@/shared/lib';
import { ChevronRightIcon, ExternalArrowIcon } from '@/shared/ui';
import type { WrappedReview } from '@osu-wrapped/contracts';

export interface HeroStatsGridProps {
    review: WrappedReview;
    onOpenModBreakdown: () => void;
}

function AccuracyStatCard({ accuracy }: { accuracy: number | null }) {
    const accRank = accuracyRank(accuracy);
    const accTone = gradeColorTone(accRank);
    const toneClass = accTone ? ` grade-${accTone}` : '';

    return (
        <article className="stat">
            <span>Average accuracy</span>
            <strong>
                {accuracy !== null && accRank ? (
                    <span className="accuracy-stat-value">
                        {accuracy.toFixed(2)}%{' '}
                        <span
                            className={`accuracy-stat-grade${toneClass}`}
                            aria-label={`Grade ${accRank}`}
                        >
                            {accRank}
                        </span>
                    </span>
                ) : (
                    '-'
                )}
            </strong>
            <small>Passed scores (unweighted mean)</small>
        </article>
    );
}

function HighestComboCard({
    combo,
    comboScoreId,
    demo
}: {
    combo: number | null;
    comboScoreId: number | string | null;
    demo: boolean;
}) {
    const linked = !demo && comboScoreId !== null && /^\d+$/.test(String(comboScoreId));
    const displayValue = combo === null ? '-' : `${formatNumber(combo)}x`;

    if (linked) {
        return (
            <a
                className="stat stat-link"
                href={`https://osu.ppy.sh/scores/${encodeURIComponent(String(comboScoreId))}`}
                target="_blank"
                rel="noopener noreferrer"
            >
                <span className="stat-label-row">
                    <span>Highest combo</span>
                    <ExternalArrowIcon size={13} />
                </span>
                <strong>{displayValue}</strong>
                <small>Passed scores (top 200)</small>
            </a>
        );
    }

    return (
        <article className="stat">
            <span>Highest combo</span>
            <strong>{displayValue}</strong>
            <small>Passed scores (top 200)</small>
        </article>
    );
}

/** 6-card hero summary row: 2026 plays, accuracy + grade, highest combo, medals, replay views, favorite mod. */
export function HeroStatsGrid({ review, onOpenModBreakdown }: HeroStatsGridProps) {
    const favMod = review.favoriteMod;
    const modCountNote = favoriteModNote(favMod);
    const modPctNote =
        favMod && favMod.total > 0 ? ` (${((favMod.count / favMod.total) * 100).toFixed(2)}%)` : '';

    return (
        <div className="stats-grid">
            <article className="stat featured">
                <span>Plays in 2026</span>
                <strong>{formatNumber(review.playcount)}</strong>
                <small>Monthly profile history (all modes)</small>
            </article>
            <AccuracyStatCard accuracy={review.accuracy} />
            <HighestComboCard
                combo={review.combo}
                comboScoreId={review.comboScoreId}
                demo={Boolean(review.demo)}
            />
            <article className="stat">
                <span>Medals unlocked</span>
                <strong>{formatNumber(review.medals)}</strong>
                <small>Dated achievements (all modes)</small>
            </article>
            <article className="stat">
                <span>Replays watched</span>
                <strong>{formatNumber(review.replayViews)}</strong>
                <small>Monthly profile history (all modes)</small>
            </article>
            <button
                type="button"
                className="stat stat-mod-button"
                aria-haspopup="dialog"
                onClick={onOpenModBreakdown}
            >
                <span className="stat-label-row">
                    <span>Favorite mod</span>
                    <ChevronRightIcon size={14} />
                </span>
                <strong>
                    <span className="favorite-mod-value">
                        <ModIcons mods={favMod?.mods ?? []} />
                        <span>{favoriteModLabel(favMod)}</span>
                    </span>
                </strong>
                <small>
                    <span className="favorite-mod-count" title={favoriteModPercentage(favMod)}>
                        {modCountNote}
                        {modPctNote}
                    </span>
                </small>
            </button>
        </div>
    );
}
