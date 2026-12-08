'use client';

import {
    ComboBadge,
    formatScoreAccuracy,
    resolveCoverSrc,
    uniqueCountText
} from '@/entities/wrapped-review';
import type { BeatmapViewerTarget } from '@/features/beatmap-viewer';
import type { ReplayTarget } from '@/features/replay-viewer';
import { GAME_MODE_LABELS, formatScoreDate, gradeColorTone, gradeLabel } from '@/shared/lib';
import { PlayTriangleIcon, SafeImg } from '@/shared/ui';
import type { TopScoreEntry, WrappedReview } from '@osu-wrapped/contracts';

export interface TopPlaysPanelProps {
    review: WrappedReview;
    onWatchReplay: (target: ReplayTarget) => void;
    onWatchBeatmap: (target: BeatmapViewerTarget) => void;
}

function TopPlayActionButtons({
    score,
    linked,
    hasBeatmapId,
    onWatchReplay,
    onWatchBeatmap
}: {
    score: TopScoreEntry;
    linked: boolean;
    hasBeatmapId: boolean;
    onWatchReplay: (target: ReplayTarget) => void;
    onWatchBeatmap: (target: BeatmapViewerTarget) => void;
}) {
    return (
        <div className="score-action-buttons">
            {linked ? (
                <button
                    type="button"
                    className="watch-replay"
                    disabled={score.replayAvailable === false}
                    title={
                        score.replayAvailable === false
                            ? 'No replay is available for this score'
                            : undefined
                    }
                    onClick={() =>
                        onWatchReplay({
                            scoreId: Number(score.id),
                            title: score.title
                        })
                    }
                >
                    <PlayTriangleIcon size={12} />
                    <span>Replay</span>
                </button>
            ) : null}
            {hasBeatmapId && score.beatmapId ? (
                <button
                    type="button"
                    className="watch-beatmap"
                    onClick={() =>
                        onWatchBeatmap({
                            beatmapId: score.beatmapId as number,
                            title: score.title
                        })
                    }
                >
                    <PlayTriangleIcon size={12} />
                    <span>Beatmap</span>
                </button>
            ) : null}
        </div>
    );
}

function TopPlayRow({
    score,
    index,
    demo,
    onWatchReplay,
    onWatchBeatmap
}: {
    score: TopScoreEntry;
    index: number;
    demo: boolean;
    onWatchReplay: (target: ReplayTarget) => void;
    onWatchBeatmap: (target: BeatmapViewerTarget) => void;
}) {
    const isNumericId = /^\d+$/.test(String(score.id));
    const linked = !demo && isNumericId;
    const coverSrc = resolveCoverSrc(score.cover, { demo, thumbnail: true });
    const gLabel = gradeLabel(score.rank);
    const gTone = gradeColorTone(score.rank);
    const toneClass = gTone ? ` grade-${gTone}` : '';
    const hasBeatmapId =
        typeof score.beatmapId === 'number' &&
        Number.isSafeInteger(score.beatmapId) &&
        score.beatmapId > 0;

    const scoreDetails = (
        <>
            <span className="position">{String(index + 1).padStart(2, '0')}</span>
            <span className="score-thumbnail">
                <SafeImg src={coverSrc} width={64} height={44} loading="lazy" />
                <span className={`grade${toneClass}`}>{gLabel}</span>
            </span>
            <span className="song">
                <b>{score.title}</b>
                <small>
                    {score.artist} / {score.version} [{score.mods}]
                </small>
                <small className="score-mapper">Mapped by {score.creator}</small>
                <small className="score-date">
                    Set <time dateTime={score.date}>{formatScoreDate(score.date)}</time> UTC
                </small>
            </span>
        </>
    );

    return (
        <div className="score-entry">
            {linked ? (
                <a
                    className="score"
                    href={`https://osu.ppy.sh/scores/${encodeURIComponent(String(score.id))}`}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {scoreDetails}
                </a>
            ) : (
                <div className="score">{scoreDetails}</div>
            )}
            <div className="score-actions">
                <span className="score-pp" title={`${score.pp} pp`}>
                    {Math.round(score.pp)}
                    <small>pp</small>
                </span>
                <span className="play-accuracy">
                    {formatScoreAccuracy(score.accuracy)}, <ComboBadge {...score} />
                </span>
                <TopPlayActionButtons
                    score={score}
                    linked={linked}
                    hasBeatmapId={hasBeatmapId}
                    onWatchReplay={onWatchReplay}
                    onWatchBeatmap={onWatchBeatmap}
                />
            </div>
        </div>
    );
}

/** Personal Top 25 PP plays panel with replay and beatmap preview triggers. */
export function TopPlaysPanel({ review, onWatchReplay, onWatchBeatmap }: TopPlaysPanelProps) {
    const demo = Boolean(review.demo);
    const uniquePlaysText = uniqueCountText(review, 'plays');
    const hasScroll = review.top.length > 5;

    return (
        <article className="panel top-plays">
            <div className="panel-heading">
                <h3>Your top {review.top.length} PP plays</h3>
                <span className="panel-meta">{GAME_MODE_LABELS[review.mode]}</span>
            </div>
            <p className="muted unique-selection-count">
                {uniquePlaysText
                    ? `${uniquePlaysText} from your 2026 top 200`
                    : '2026 scores found in your current top 200 plays.'}
            </p>
            <div className={`score-list${hasScroll ? ' score-list-scroll' : ''}`}>
                {review.top.length > 0 ? (
                    review.top.map((score, idx) => (
                        <TopPlayRow
                            key={`${score.id}-${idx}`}
                            score={score}
                            index={idx}
                            demo={demo}
                            onWatchReplay={onWatchReplay}
                            onWatchBeatmap={onWatchBeatmap}
                        />
                    ))
                ) : (
                    <div className="no-scores">
                        No 2026 PP scores found in your current top 200 for this mode. Try another
                        mode.
                    </div>
                )}
            </div>
        </article>
    );
}
