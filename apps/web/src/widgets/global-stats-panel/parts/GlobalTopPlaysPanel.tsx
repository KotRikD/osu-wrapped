import { formatScoreAccuracy, resolveCoverSrc } from '@/entities/wrapped-review';
import { ComboBadge } from '@/entities/wrapped-review';
import type { BeatmapViewerTarget } from '@/features/beatmap-viewer';
import type { ReplayTarget } from '@/features/replay-viewer';
import { formatNumber, formatScoreDate, gradeColorTone, gradeLabel } from '@/shared/lib';
import { PlayTriangleIcon, SafeImg } from '@/shared/ui';
import type { GameMode, GlobalStatsResponse, GlobalTopScore } from '@osu-wrapped/contracts';

export function GlobalPanelFooter({
    note,
    updatedAt,
    demoSnapshot,
    stale,
    isSnapshot = false
}: {
    note: string;
    updatedAt?: string;
    demoSnapshot?: boolean;
    stale?: boolean;
    isSnapshot?: boolean;
}) {
    const staleSuffix =
        stale && !isSnapshot ? ' (Cached data; refresh is temporarily unavailable.)' : '';

    return (
        <footer className="global-panel-footer">
            <p className="global-source">{note}</p>
            <small className="global-updated">
                {updatedAt ? `Updated ${new Date(updatedAt).toLocaleString()}` : ''}
                {demoSnapshot ? ' (Saved demo snapshot)' : ''}
                {staleSuffix}
            </small>
        </footer>
    );
}

function GlobalTopPlayResult({
    row,
    url,
    mode,
    demo,
    onWatchReplay,
    onWatchBeatmap
}: {
    row: GlobalTopScore;
    url: string;
    mode: GameMode;
    demo: boolean;
    onWatchReplay: (target: ReplayTarget) => void;
    onWatchBeatmap: (target: BeatmapViewerTarget) => void;
}) {
    const hasBeatmapId = Number.isSafeInteger(row.beatmapId) && row.beatmapId > 0;

    return (
        <div className="global-result">
            <a
                className="global-pp-link"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                title={`${row.pp} pp`}
                aria-label={`Open score: ${row.pp} pp`}
            >
                <strong>
                    {formatNumber(row.pp)} <small>pp</small>
                </strong>
            </a>
            <span className="play-accuracy">
                {formatScoreAccuracy(row.accuracy)}, <ComboBadge {...row} />
            </span>
            <div className="global-result-actions">
                {!demo ? (
                    <button
                        type="button"
                        className="global-replay-button"
                        disabled={row.replayAvailable === false}
                        title={
                            row.replayAvailable === false
                                ? 'No replay is available for this score'
                                : undefined
                        }
                        onClick={() =>
                            onWatchReplay({
                                scoreId: row.scoreId,
                                title: row.title,
                                globalMode: mode
                            })
                        }
                    >
                        <PlayTriangleIcon size={12} />
                        <span>Replay</span>
                    </button>
                ) : null}
                {hasBeatmapId ? (
                    <button
                        type="button"
                        className="watch-beatmap"
                        onClick={() =>
                            onWatchBeatmap({ beatmapId: row.beatmapId, title: row.title })
                        }
                    >
                        <PlayTriangleIcon size={12} />
                        <span>Beatmap</span>
                    </button>
                ) : null}
            </div>
        </div>
    );
}

function GlobalTopPlayRow({
    row,
    index,
    mode,
    demo,
    onWatchReplay,
    onWatchBeatmap
}: {
    row: GlobalTopScore;
    index: number;
    mode: GameMode;
    demo: boolean;
    onWatchReplay: (target: ReplayTarget) => void;
    onWatchBeatmap: (target: BeatmapViewerTarget) => void;
}) {
    const url =
        Number.isSafeInteger(row.scoreId) && row.scoreId > 0
            ? `https://osu.ppy.sh/scores/${row.scoreId}`
            : `https://osu.ppy.sh/beatmaps/${encodeURIComponent(String(row.beatmapId))}`;
    const coverSrc = resolveCoverSrc(row.cover, { demo, thumbnail: true });
    const tone = gradeColorTone(row.rank) || 'silver';

    return (
        <li>
            <span className="global-place">{String(index + 1).padStart(2, '0')}</span>
            <a
                className="global-thumbnail"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open score for ${row.title}`}
            >
                <SafeImg src={coverSrc} loading="lazy" />
                <b className={`global-grade global-grade-${tone}`}>{gradeLabel(row.rank)}</b>
            </a>
            <div className="global-song">
                <a
                    className="global-score-link"
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {row.title}
                </a>
                <span>
                    <a
                        href={`https://osu.ppy.sh/users/${encodeURIComponent(String(row.userId))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {row.username}
                    </a>{' '}
                    / {[row.artist, row.version, row.mods].filter(Boolean).join(' / ')}
                </span>
                <small>Mapped by {row.creator || 'Unknown mapper'}</small>
                <small>Set {formatScoreDate(row.date)} UTC</small>
            </div>
            <GlobalTopPlayResult
                row={row}
                url={url}
                mode={mode}
                demo={demo}
                onWatchReplay={onWatchReplay}
                onWatchBeatmap={onWatchBeatmap}
            />
        </li>
    );
}

export interface GlobalTopPlaysPanelProps {
    data: GlobalStatsResponse | null;
    mode: GameMode;
    modeLabel: string;
    loading: boolean;
    error: boolean;
    onRetry: () => void;
    onWatchReplay: (target: ReplayTarget) => void;
    onWatchBeatmap: (target: BeatmapViewerTarget) => void;
}

function GlobalTopPlaysBody({
    data,
    mode,
    loading,
    onWatchReplay,
    onWatchBeatmap
}: Omit<GlobalTopPlaysPanelProps, 'modeLabel' | 'error' | 'onRetry'>) {
    if (loading) return <p role="status">Loading global plays…</p>;
    if (!data) {
        return (
            <div className="global-empty" role="status">
                Global plays are temporarily unavailable. Try the Global Stats tab again later.
            </div>
        );
    }
    if (data.top.length === 0) {
        return <div className="global-empty">No recorded 2026 plays returned for this mode.</div>;
    }
    const demo = Boolean(data.demoSnapshot);

    return (
        <ol className="global-plays">
            {data.top.slice(0, 25).map((row, idx) => (
                <GlobalTopPlayRow
                    key={`${row.scoreId}-${idx}`}
                    row={row}
                    index={idx}
                    mode={mode}
                    demo={demo}
                    onWatchReplay={onWatchReplay}
                    onWatchBeatmap={onWatchBeatmap}
                />
            ))}
        </ol>
    );
}

/** Global Top 25 PP plays card with Watch Replay and JoSu Beatmap Viewer triggers. */
export function GlobalTopPlaysPanel(props: GlobalTopPlaysPanelProps) {
    const { data, mode, modeLabel, loading, error, onRetry, onWatchReplay, onWatchBeatmap } = props;

    return (
        <article className="panel global-leaderboard">
            <div className="panel-heading">
                <h3>Top 25 recorded PP plays</h3>
                <span className="panel-meta">{modeLabel}</span>
            </div>

            <GlobalTopPlaysBody
                data={data}
                mode={mode}
                loading={loading}
                onWatchReplay={onWatchReplay}
                onWatchBeatmap={onWatchBeatmap}
            />

            {error ? (
                <button type="button" className="button secondary" onClick={onRetry}>
                    Try again
                </button>
            ) : null}

            <GlobalPanelFooter
                note={
                    data?.coverage ??
                    '2026 plays within osu!’s current top 1,000 PP rankings; coverage may be incomplete.'
                }
                updatedAt={data?.updatedAt}
                demoSnapshot={data?.demoSnapshot}
                stale={data?.stale}
            />
        </article>
    );
}
