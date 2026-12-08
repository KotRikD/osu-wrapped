import { globalPlayerLeaders, popularMapperLeaders } from '@/entities/global-stats';
import { resolveUserAvatarSrc } from '@/entities/wrapped-review';
import { formatNumber } from '@/shared/lib';
import { SafeImg } from '@/shared/ui';
import type { GlobalStatsResponse, PopularBeatmapset } from '@osu-wrapped/contracts';
import { GlobalPanelFooter } from './GlobalTopPlaysPanel';

function AvatarLeaderList({
    rows,
    unitSingular,
    unitPlural,
    demo
}: {
    rows: ReadonlyArray<{ userId: number; username: string; count: number; rank: number }>;
    unitSingular: string;
    unitPlural: string;
    demo: boolean;
}) {
    return (
        <ol className="global-player-leaders">
            {rows.map((entry) => (
                <li key={entry.userId}>
                    <span className="global-player-place">
                        {String(entry.rank).padStart(2, '0')}
                    </span>
                    <a
                        href={`https://osu.ppy.sh/users/${entry.userId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <SafeImg
                            src={resolveUserAvatarSrc(entry.userId, demo)}
                            width={40}
                            height={40}
                            loading="lazy"
                        />
                        <b>{entry.username}</b>
                    </a>
                    <span>
                        <strong>{formatNumber(entry.count)}</strong>{' '}
                        {entry.count === 1 ? unitSingular : unitPlural}
                    </span>
                </li>
            ))}
        </ol>
    );
}

function PlayerLeadersContent({
    data,
    loading,
    demo
}: {
    data: GlobalStatsResponse | null;
    loading: boolean;
    demo: boolean;
}) {
    if (loading) return <p role="status">Loading player rankings…</p>;
    if (!data) {
        return <p className="global-empty">Global player rankings are temporarily unavailable.</p>;
    }
    const leaders = globalPlayerLeaders(data);
    if (leaders.length === 0) {
        return <p className="global-empty">No eligible 2026 plays available to rank players.</p>;
    }
    return <AvatarLeaderList rows={leaders} unitSingular="play" unitPlural="plays" demo={demo} />;
}

export function GlobalLeadersPanel({
    data,
    popular,
    popularUpdatedAt,
    loading
}: {
    data: GlobalStatsResponse | null;
    popular: ReadonlyArray<PopularBeatmapset> | null;
    popularUpdatedAt?: string;
    loading: boolean;
}) {
    const demo = Boolean(data?.demoSnapshot);
    const mapperLeaders = popularMapperLeaders({ popularBeatmapsets: popular });

    return (
        <article className="panel global-player-panel">
            <div className="panel-heading">
                <h3>Most plays in the top 25</h3>
                <span className="panel-meta">Player rankings</span>
            </div>

            <PlayerLeadersContent data={data} loading={loading} demo={demo} />

            <GlobalPanelFooter
                note="Players are ranked by appearances in the top 25 PP plays for this mode. The highest PP play orders tied players."
                updatedAt={data?.updatedAt}
                demoSnapshot={data?.demoSnapshot}
                stale={data?.stale}
            />

            <section
                className="popular-mapper-leaders"
                aria-label="Mapper appearances in popular beatmaps"
            >
                <h4>Most mapsets in the popular top 25</h4>
                {mapperLeaders.length > 0 ? (
                    <AvatarLeaderList
                        rows={mapperLeaders}
                        unitSingular="set"
                        unitPlural="sets"
                        demo={demo}
                    />
                ) : (
                    <p className="global-empty">
                        Popular mapper rankings are temporarily unavailable.
                    </p>
                )}
            </section>

            <GlobalPanelFooter
                note="Mappers are ranked by unique mapsets hosted in the popular top 25. Tied counts share a rank."
                updatedAt={popularUpdatedAt}
                demoSnapshot={data?.demoSnapshot}
                isSnapshot
            />
        </article>
    );
}

export function GlobalRankedMappersPanel({
    data,
    loading
}: {
    data: GlobalStatsResponse | null;
    loading: boolean;
}) {
    const ranking = data?.rankedMappers;
    const demo = Boolean(data?.demoSnapshot);

    let body: React.ReactNode;
    if (loading) {
        body = <p role="status">Loading mapper rankings…</p>;
    } else if (!ranking?.top) {
        body = <p className="global-empty">Mapper rankings are temporarily unavailable.</p>;
    } else if (ranking.top.length === 0) {
        body = <p className="global-empty">No matching ranked mapsets were found for this mode.</p>;
    } else {
        body = (
            <AvatarLeaderList rows={ranking.top} unitSingular="set" unitPlural="sets" demo={demo} />
        );
    }

    return (
        <article className="panel global-ranked-mappers">
            <div className="panel-heading">
                <h3>Most ranked sets in 2026</h3>
                <span className="panel-meta">Mapper rankings</span>
            </div>
            {body}
            <GlobalPanelFooter
                note={`${ranking?.coverage ?? 'Currently ranked mapsets with a 2026 ranked date (UTC), counted once under their hosts in each native gamemode.'} Tied counts share a rank; names order ties.`}
                updatedAt={ranking?.updatedAt}
                demoSnapshot={data?.demoSnapshot}
                stale={data?.stale}
            />
        </article>
    );
}
