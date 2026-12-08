import { globalModUsage, popularGenreRankings } from '@/entities/global-stats';
import { ModIcons } from '@/features/mod-breakdown';
import { formatNumber } from '@/shared/lib';
import { GAME_MODE_IDS, type GameMode, type GlobalStatsResponse } from '@osu-wrapped/contracts';
import { GlobalPanelFooter } from './GlobalTopPlaysPanel';

export function GlobalModUsagePanel({
    data,
    loading
}: {
    data: GlobalStatsResponse | null;
    loading: boolean;
}) {
    const mods = globalModUsage(data);

    let body: React.ReactNode;
    if (loading) {
        body = <p role="status">Loading mod usage…</p>;
    } else if (mods.length === 0) {
        body = <p className="global-empty">No global scores are available to rank mods.</p>;
    } else {
        body = (
            <ol className="global-mod-usage">
                {mods.map((row) => (
                    <li key={row.mod}>
                        <span className="global-place">{String(row.rank).padStart(2, '0')}</span>
                        <span className="global-mod-name">
                            <ModIcons mods={[row.mod]} />
                            <b>{row.mod === 'NM' ? 'No Mod' : row.mod}</b>
                        </span>
                        <span
                            className="global-mod-count"
                            title={`${row.percentage.toFixed(2)}% of ${row.total} scores`}
                        >
                            <strong>{row.count}</strong> {row.count === 1 ? 'play' : 'plays'}
                            <small>{row.percentage.toFixed(2)}%</small>
                        </span>
                    </li>
                ))}
            </ol>
        );
    }

    return (
        <article className="panel global-mod-panel">
            <div className="panel-heading">
                <h3>Most-used mods in the global top 25</h3>
                <span className="panel-meta">Individual mods</span>
            </div>
            {body}
            <GlobalPanelFooter
                note="Each mod counts once per score in the selected mode’s global top 25. CL is excluded; unmodified scores count as No Mod. Scores can contain multiple mods, so percentages may total over 100%. Tied counts share a rank."
                updatedAt={data?.updatedAt}
                demoSnapshot={data?.demoSnapshot}
                stale={data?.stale}
            />
        </article>
    );
}

export function GlobalGenrePanel({
    data,
    mode,
    loading
}: {
    data: GlobalStatsResponse | null;
    mode: GameMode;
    loading: boolean;
}) {
    const rows = popularGenreRankings(data);
    const modeId = GAME_MODE_IDS[mode] ?? 0;

    let body: React.ReactNode;
    if (loading) {
        body = <p role="status">Loading genre rankings…</p>;
    } else if (!Array.isArray(data?.rankedGenres?.rows)) {
        body = <p className="global-empty">Genre rankings are temporarily unavailable.</p>;
    } else if (rows.length === 0) {
        body = <p className="global-empty">No ranked 2026 mapsets available to rank genres.</p>;
    } else {
        body = (
            <ol className="global-genre-list" tabIndex={0} aria-label="All ranked 2026 genres">
                {rows.map((row) => (
                    <li key={`${row.id ?? 'unknown'}-${row.name}`}>
                        <span className="global-place">{String(row.rank).padStart(2, '0')}</span>
                        <b>
                            {row.id !== null ? (
                                <a
                                    className="global-genre-link"
                                    href={`https://osu.ppy.sh/beatmapsets?g=${row.id}&m=${modeId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    {row.name}
                                </a>
                            ) : (
                                row.name
                            )}
                        </b>
                        <span className="global-genre-count">
                            <strong>{formatNumber(row.count)}</strong>{' '}
                            {row.count === 1 ? 'mapset' : 'mapsets'}
                            <small>
                                {row.percentage.toFixed(2)}% of {formatNumber(row.total)}
                            </small>
                        </span>
                    </li>
                ))}
            </ol>
        );
    }

    return (
        <article className="panel global-genre-panel">
            <div className="panel-heading">
                <h3>Genres of all mapsets ranked in 2026</h3>
                <span className="panel-meta">All genres</span>
            </div>
            {body}
            <GlobalPanelFooter
                note="Genres assigned on osu! for all currently ranked mapsets with a 2026 ranked date in the selected native mode. Each unique mapset counts once, regardless of playcount. Percentages use all included mapsets; missing metadata appears as Unknown genre. All genres present are shown. Tied counts share a rank."
                updatedAt={data?.rankedGenres?.updatedAt}
                demoSnapshot={data?.demoSnapshot}
                stale={data?.stale}
            />
        </article>
    );
}
