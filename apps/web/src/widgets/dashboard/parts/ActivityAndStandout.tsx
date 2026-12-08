'use client';

import { ComboBadge, resolveCoverSrc } from '@/entities/wrapped-review';
import {
    MONTH_FULL_NAMES,
    MONTH_SHORT_LABELS,
    formatNumber,
    formatScoreDate,
    gradeColorTone,
    gradeLabel
} from '@/shared/lib';
import { ExternalArrowIcon, SafeImg } from '@/shared/ui';
import type { TopScoreEntry, WrappedReview } from '@osu-wrapped/contracts';

export interface ActivityAndStandoutProps {
    review: WrappedReview;
}

function StandoutScoreCard({ best, demo }: { best: TopScoreEntry | undefined; demo: boolean }) {
    const linked = Boolean(best && !demo && /^\d+$/.test(String(best.id)));
    const coverSrc = resolveCoverSrc(best?.cover, { demo });
    const gLabel = gradeLabel(best?.rank);
    const gTone = gradeColorTone(best?.rank);
    const gradeToneClass = gTone ? ` grade-${gTone}` : '';

    const inner = (
        <>
            <SafeImg src={coverSrc} className="pb-background" loading="lazy" />
            <span className="standout-label">
                <span>Standout score</span>
                {linked ? (
                    <span className="pb-open" aria-hidden="true">
                        <ExternalArrowIcon size={15} />
                    </span>
                ) : null}
            </span>
            <div className="pb-score-row">
                <strong title={best ? `${best.pp} pp` : undefined}>
                    {best ? Math.round(best.pp) : '-'}
                    <small>pp</small>
                </strong>
                {best ? (
                    <span
                        className={`pb-grade${gradeToneClass}`}
                        aria-label={`Grade ${gLabel || 'Unavailable'}`}
                    >
                        {gLabel || '-'}
                    </span>
                ) : null}
            </div>
            <div className="pb-track">
                <h3>{best?.title ?? 'Your next chapter awaits'}</h3>
                <p>{best?.artist ?? 'No 2026 PP scores returned'}</p>
            </div>
            {best ? (
                <div className="pb-map-info">
                    <span className="pb-difficulty">{best.version || 'Unknown difficulty'}</span>
                    <span>Mapped by {best.creator}</span>
                    <span className="pb-date">
                        Set <time dateTime={best.date}>{formatScoreDate(best.date)}</time> UTC
                    </span>
                </div>
            ) : null}
            <div className="pb-details">
                {best ? (
                    <>
                        <span>{best.mods}</span>
                        <span className="pb-detail-stats">
                            <span>{best.accuracy.toFixed(2)}%</span>
                            <ComboBadge {...best} />
                        </span>
                    </>
                ) : (
                    'Go make something memorable.'
                )}
            </div>
            <small>Highest 2026 PP play</small>
        </>
    );

    if (linked && best) {
        return (
            <a
                className="personal-best has-score"
                href={`https://osu.ppy.sh/scores/${encodeURIComponent(String(best.id))}`}
                target="_blank"
                rel="noopener noreferrer"
            >
                {inner}
            </a>
        );
    }

    return <article className={`personal-best${best ? ' has-score' : ''}`}>{inner}</article>;
}

/** Monthly activity bar chart and Standout Score showcase card. */
export function ActivityAndStandout({ review }: ActivityAndStandoutProps) {
    const months = review.months;
    const maximum = Math.max(...months.map((m) => m.count), 1);
    const peak = months.reduce((a, b) => (b.count > a.count ? b : a), months[0]);
    const best = review.top[0];

    return (
        <div className="middle-grid">
            <article className="panel activity">
                <div className="panel-heading">
                    <h3>Monthly activity</h3>
                    <span className="panel-meta">{review.year}</span>
                </div>
                <div className="chart">
                    {months.map((month, idx) => {
                        const heightClass = `h-${Math.round((month.count / maximum) * 20)}`;
                        const label = MONTH_SHORT_LABELS[idx] ?? '';
                        const isPeak = peak && month.month === peak.month && month.count > 0;
                        const availabilityText = month.available
                            ? `${formatNumber(month.count)} plays`
                            : 'No data returned';
                        return (
                            <div key={month.month} className="bar-column">
                                <div className="bar-track">
                                    <div
                                        className={`bar${isPeak ? ' peak' : ''} ${heightClass}`}
                                        title={`${label}: ${availabilityText}`}
                                    >
                                        <span>{formatNumber(month.count)}</span>
                                    </div>
                                </div>
                                <small>{label}</small>
                            </div>
                        );
                    })}
                </div>
                <p className="chart-caption">
                    {review.playcount && peak
                        ? `${MONTH_FULL_NAMES[peak.month]} was your busiest month. ${formatNumber(peak.count)} reasons to press retry.`
                        : 'No monthly activity was returned for 2026.'}{' '}
                    Empty months can indicate no activity or unavailable history.
                </p>
            </article>
            <StandoutScoreCard best={best} demo={Boolean(review.demo)} />
        </div>
    );
}
