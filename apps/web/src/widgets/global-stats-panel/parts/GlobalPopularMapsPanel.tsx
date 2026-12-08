import { popularBeatmapUrl } from '@/entities/global-stats';
import { resolveCoverSrc } from '@/entities/wrapped-review';
import type { BeatmapViewerTarget } from '@/features/beatmap-viewer';
import { formatNumber, formatScoreDate } from '@/shared/lib';
import { PlayTriangleIcon, SafeImg } from '@/shared/ui';
import type { GameMode, PopularBeatmapset } from '@osu-wrapped/contracts';
import { GlobalPanelFooter } from './GlobalTopPlaysPanel';

function PopularMapRow({
    row,
    index,
    mode,
    demo,
    onWatchBeatmap
}: {
    row: PopularBeatmapset;
    index: number;
    mode: GameMode;
    demo: boolean;
    onWatchBeatmap: (target: BeatmapViewerTarget) => void;
}) {
    const coverSrc = resolveCoverSrc(row.cover, { demo });
    const hasBeatmapId =
        typeof row.beatmapId === 'number' &&
        Number.isSafeInteger(row.beatmapId) &&
        row.beatmapId > 0;

    return (
        <li>
            <div className="popular-map-row">
                <span className="global-place">{String(index + 1).padStart(2, '0')}</span>
                {coverSrc ? (
                    <SafeImg src={coverSrc} loading="lazy" />
                ) : (
                    <span className="popular-cover-placeholder" />
                )}
                <span className="popular-map-info">
                    <b>
                        <a
                            className="popular-map-link"
                            href={popularBeatmapUrl(row, mode)}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {row.title}
                        </a>
                    </b>
                    <small>
                        {row.artist}, mapped by{' '}
                        <a
                            className="popular-mapper-link"
                            href={`https://osu.ppy.sh/users/${encodeURIComponent(String(row.creatorId ?? row.creator))}`}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {row.creator}
                        </a>
                    </small>
                    <small>Ranked {formatScoreDate(row.rankedDate)} UTC</small>
                </span>
                <span className="popular-play-count">
                    <b>{formatNumber(row.plays)}</b>
                    <small>lifetime plays</small>
                    {hasBeatmapId && row.beatmapId ? (
                        <a
                            className="watch-beatmap"
                            href={`https://preview.tryz.id.vn/?b=${row.beatmapId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Preview the most-played difficulty in the selected gamemode"
                            onClick={(event) => {
                                if (
                                    event.ctrlKey ||
                                    event.metaKey ||
                                    event.shiftKey ||
                                    event.altKey
                                ) {
                                    return;
                                }
                                event.preventDefault();
                                onWatchBeatmap({
                                    beatmapId: row.beatmapId as number,
                                    title: row.title
                                });
                            }}
                        >
                            <PlayTriangleIcon size={12} />
                            <span>Beatmap</span>
                        </a>
                    ) : null}
                </span>
            </div>
        </li>
    );
}

/** Top 25 most popular beatmapsets ranked in 2026 with JoSu Beatmap Viewer links. */
export function GlobalPopularMapsPanel({
    popular,
    mode,
    popularUpdatedAt,
    demoSnapshot,
    onRetry,
    onWatchBeatmap
}: {
    popular: ReadonlyArray<PopularBeatmapset> | null;
    mode: GameMode;
    popularUpdatedAt?: string;
    demoSnapshot?: boolean;
    onRetry: () => void;
    onWatchBeatmap: (target: BeatmapViewerTarget) => void;
}) {
    const demo = Boolean(demoSnapshot);

    let body: React.ReactNode;
    if (!Array.isArray(popular)) {
        body = (
            <>
                <p className="global-empty">Popular beatmaps are temporarily unavailable.</p>
                <button type="button" className="button secondary" onClick={onRetry}>
                    Try again
                </button>
            </>
        );
    } else if (popular.length === 0) {
        body = (
            <p className="global-empty">No beatmapsets ranked in 2026 were found for this mode.</p>
        );
    } else {
        body = (
            <ol className="global-popular-list">
                {popular.slice(0, 25).map((row, idx) => (
                    <PopularMapRow
                        key={row.id}
                        row={row}
                        index={idx}
                        mode={mode}
                        demo={demo}
                        onWatchBeatmap={onWatchBeatmap}
                    />
                ))}
            </ol>
        );
    }

    return (
        <article className="panel global-popular-panel">
            <div className="panel-heading">
                <h3>Most popular beatmaps ranked in 2026</h3>
                <span className="panel-meta">Top 25 mapsets</span>
            </div>

            {body}

            <GlobalPanelFooter
                note="Ranked in 2026, ordered by lifetime mapset plays. Includes mapsets with the selected gamemode; counts combine all difficulties and modes in each set."
                updatedAt={popularUpdatedAt}
                demoSnapshot={demoSnapshot}
                isSnapshot
            />
        </article>
    );
}
