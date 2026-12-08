import { formatNumber } from '@/shared/lib';
import { ExternalArrowIcon } from '@/shared/ui';

export interface GlobalMilestonesProps {
    modeLabel: string;
    totalRankedSets: number | null | undefined;
    loading: boolean;
}

/** Community-wide 2026 milestones + OhnePixel concurrent-player peak highlight card. */
export function GlobalMilestones({ modeLabel, totalRankedSets, loading }: GlobalMilestonesProps) {
    let rankedLabel = '-';
    if (typeof totalRankedSets === 'number' && Number.isSafeInteger(totalRankedSets)) {
        rankedLabel = formatNumber(totalRankedSets);
    } else if (loading) {
        rankedLabel = '…';
    }

    return (
        <>
            <div className="global-community-stats">
                <article className="stat">
                    <span>New accounts in 2026</span>
                    <strong>12M+</strong>
                    <small>New accounts created worldwide</small>
                </article>

                <a
                    className="stat global-peak-users-link"
                    href="https://www.reddit.com/r/osugame/comments/1weff89/osu_has_peaked_above_21k_users_online_today/"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Peak active users in 2026: approximately 21 thousand. View Reddit source."
                >
                    <span className="stat-label-row">
                        <span>Peak active users in 2026</span>
                        <ExternalArrowIcon size={13} />
                    </span>
                    <strong>~21K</strong>
                    <small>September 9, 2026 (concurrent users)</small>
                </a>

                <article className="stat">
                    <span>Total plays recorded in 2026</span>
                    <strong>1.7B+</strong>
                    <small>Over 1.7 billion plays recorded worldwide</small>
                </article>

                <article className="stat">
                    <span>Mapsets ranked in 2026</span>
                    <strong>{rankedLabel}</strong>
                    <small>{modeLabel} (unique currently ranked sets)</small>
                </article>
            </div>

            <aside className="global-peak-story global-dashboard-milestone">
                <a
                    className="global-peak-thumbnail"
                    href="https://www.youtube.com/watch?v=GcwvzPE-02s"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <img
                        src="/images/ohnepixel-peak-thumbnail.jpg"
                        alt="OhnePixel reacting to osu!’s concurrent player surge"
                        width={1280}
                        height={720}
                    />
                </a>
                <div>
                    <h4 className="global-peak-title">The OhnePixel Effect</h4>
                    <p>
                        OhnePixel discovered osu! and streamed it to his viewers, helping push the
                        online player count past 21,000 on September 9, 2026.
                    </p>
                    <a
                        className="global-peak-credit"
                        href="https://www.youtube.com/watch?v=GcwvzPE-02s"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <span>Thumbnail by sst3w / Watch video</span>
                        <ExternalArrowIcon size={13} />
                    </a>
                </div>
            </aside>
        </>
    );
}
