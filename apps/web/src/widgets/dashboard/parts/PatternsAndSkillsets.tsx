'use client';

import { beatmapAverageRows } from '@/entities/wrapped-review';
import { formatNumber } from '@/shared/lib';
import { ChevronRightIcon, StarIcon } from '@/shared/ui';
import { GAME_MODE_IDS, type SkillsetRow, type WrappedReview } from '@osu-wrapped/contracts';

export interface PatternsAndSkillsetsProps {
    review: WrappedReview;
    refreshing?: boolean;
    onUpgradeFullStats: () => void;
    onSelectSkillset: (row: SkillsetRow) => void;
}

function MetricValue({
    value,
    isStar,
    size = 18
}: {
    value: string;
    isStar: boolean;
    size?: number;
}) {
    if (!isStar || value === '-') {
        return <>{value}</>;
    }
    return (
        <span className="metric-star-value">
            <span>{value}</span>
            <StarIcon size={size} />
        </span>
    );
}

function BeatmapAveragesPanel({ review }: { review: WrappedReview }) {
    const avgRows = beatmapAverageRows(review);
    if (avgRows.length === 0) return null;
    const isEssential = Boolean(review.essentialsOnly);
    const totalScores = review.beatmapAverages.total;
    const scoreWord = totalScores === 1 ? 'score' : 'scores';

    return (
        <section className="panel beatmap-averages">
            <div className="panel-heading">
                <h3>Your average beatmap</h3>
                <span className="panel-meta">
                    {isEssential ? 'Base' : 'Mod-adjusted'} ({formatNumber(totalScores)} {scoreWord}
                    )
                </span>
            </div>
            <div className="beatmap-average-grid">
                {avgRows.map((row) => {
                    const isStar = row.label === 'Star rating';
                    const partialCount =
                        row.count !== totalScores
                            ? ` (${formatNumber(row.count)}/${formatNumber(totalScores)})`
                            : '';
                    return (
                        <article
                            key={row.label}
                            className={isStar ? 'beatmap-star-row' : undefined}
                        >
                            <div className="beatmap-metric-primary">
                                <span>{row.label}</span>
                                <strong>
                                    <MetricValue
                                        value={isEssential ? row.base : row.adjusted}
                                        isStar={isStar}
                                        size={20}
                                    />
                                </strong>
                            </div>
                            <div className="beatmap-metric-meta">
                                {isEssential ? (
                                    <p className="beatmap-base-compare">
                                        <span>Base</span>
                                        {partialCount ? <b>{partialCount}</b> : null}
                                    </p>
                                ) : (
                                    <p className="beatmap-base-compare">
                                        <span>Base</span>
                                        <b>
                                            <MetricValue
                                                value={row.base}
                                                isStar={isStar}
                                                size={13}
                                            />
                                        </b>
                                        {partialCount ? <small>{partialCount}</small> : null}
                                    </p>
                                )}
                            </div>
                        </article>
                    );
                })}
            </div>
            <p className="muted">
                Unweighted means across selected 2026 scores
                {isEssential ? '.' : '; values reflect active mods with base below.'}
            </p>
        </section>
    );
}

function SkillsetsPanel({
    review,
    onSelectSkillset
}: {
    review: WrappedReview;
    onSelectSkillset: (row: SkillsetRow) => void;
}) {
    const skillsets = review.skillsets;
    if (!skillsets.total || skillsets.rows.length === 0) return null;
    const scrollSkillsets = skillsets.rows.length > 6;
    const modeId = GAME_MODE_IDS[review.mode] ?? 0;

    return (
        <section className="panel skillsets-panel">
            <div className="panel-heading">
                <h3>Your main skillsets</h3>
                <span className="panel-meta">
                    {formatNumber(skillsets.tagged)}/{formatNumber(skillsets.total)} tagged
                </span>
            </div>
            <ol
                className={`skillset-list${scrollSkillsets ? ' skillset-list-scroll' : ''}`}
                tabIndex={scrollSkillsets ? 0 : undefined}
                aria-label={scrollSkillsets ? 'Skillset rankings' : undefined}
            >
                {skillsets.rows.map((row, index) => {
                    const tagQuery = encodeURIComponent(`tag=""${row.tag}""`);
                    const barWidth = Math.max(4, Math.min(100, row.percentage));
                    return (
                        <li key={row.tag} className="skillset-map-entry">
                            <span
                                className="skillset-bar"
                                style={{ width: `${barWidth}%` }}
                                aria-hidden="true"
                            />
                            <span className="position">{String(index + 1).padStart(2, '0')}</span>
                            <strong>
                                <a
                                    href={`https://osu.ppy.sh/beatmapsets?q=${tagQuery}&m=${modeId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {row.name}
                                </a>
                            </strong>
                            <button
                                type="button"
                                className="skillset-row-trigger"
                                aria-haspopup="dialog"
                                aria-label={`View ${row.name} beatmaps (${formatNumber(row.count)} ${row.count === 1 ? 'score' : 'scores'})`}
                                onClick={() => onSelectSkillset(row)}
                            >
                                <span className="skillset-numbers">
                                    <b>{row.percentage.toFixed(1)}%</b>
                                    <small>
                                        {formatNumber(row.count)}{' '}
                                        {row.count === 1 ? 'score' : 'scores'}
                                    </small>
                                </span>
                                <ChevronRightIcon size={15} />
                            </button>
                        </li>
                    );
                })}
            </ol>
            <p className="muted skillset-explanation">
                Community beatmap tags. Click any row to inspect matching maps.
            </p>
        </section>
    );
}

/** Beatmap averages (base + mod-adjusted) and community skillset patterns with modal map drilldown. */
export function PatternsAndSkillsets({
    review,
    refreshing = false,
    onUpgradeFullStats,
    onSelectSkillset
}: PatternsAndSkillsetsProps) {
    const hasAverages = beatmapAverageRows(review).length > 0;
    const hasSkillsets = Boolean(review.skillsets.total && review.skillsets.rows.length > 0);

    return (
        <>
            {review.essentialsOnly ? (
                <div className="notice background-wrapped-notice">
                    <span>
                        Essential stats loaded. Community skillset tags and mod-adjusted averages
                        were skipped.
                    </span>
                    <button
                        type="button"
                        className="button secondary"
                        id="load-full-stats"
                        disabled={refreshing}
                        onClick={onUpgradeFullStats}
                    >
                        {refreshing ? 'Loading…' : 'Load full stats'}
                    </button>
                </div>
            ) : null}
            {hasAverages || hasSkillsets ? (
                <div className="personal-patterns-grid">
                    <BeatmapAveragesPanel review={review} />
                    <SkillsetsPanel review={review} onSelectSkillset={onSelectSkillset} />
                </div>
            ) : null}
        </>
    );
}
