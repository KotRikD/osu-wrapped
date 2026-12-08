'use client';

import { getPopularBeatmapFallback } from '@/entities/global-stats';
import type { BeatmapViewerTarget } from '@/features/beatmap-viewer';
import type { ReplayTarget } from '@/features/replay-viewer';
import { GAME_MODE_LABELS } from '@/shared/lib';
import type { GameMode, GlobalStatsResponse } from '@osu-wrapped/contracts';
import { GlobalGenrePanel, GlobalModUsagePanel } from '../parts/GlobalBreakdownPanels';
import { GlobalLeadersPanel, GlobalRankedMappersPanel } from '../parts/GlobalLeaderPanels';
import { GlobalMilestones } from '../parts/GlobalMilestones';
import { GlobalPopularMapsPanel } from '../parts/GlobalPopularMapsPanel';
import { GlobalTopPlaysPanel } from '../parts/GlobalTopPlaysPanel';

export interface GlobalStatsPanelProps {
    data: GlobalStatsResponse | null;
    mode: GameMode;
    loading: boolean;
    error: boolean;
    onRetry: () => void;
    onWatchReplay: (target: ReplayTarget) => void;
    onWatchBeatmap: (target: BeatmapViewerTarget) => void;
}

/** Community-wide 2026 Global Stats view across all 4 rulesets. */
export function GlobalStatsPanel({
    data,
    mode,
    loading,
    error,
    onRetry,
    onWatchReplay,
    onWatchBeatmap
}: GlobalStatsPanelProps) {
    const modeLabel = GAME_MODE_LABELS[mode];
    const fallback = getPopularBeatmapFallback(mode);
    const popular = data?.demoSnapshot
        ? data.popularBeatmapsets
        : (data?.popularBeatmapsets ?? fallback.popularBeatmapsets);
    const popularUpdatedAt = data?.demoSnapshot
        ? data.updatedAt
        : (data?.popularUpdatedAt ?? fallback.updatedAt);

    return (
        <section className="global-dashboard" aria-label="Global stats">
            <div className="global-section-header">
                <h3>A year of standout plays</h3>
                <p>
                    Explore the top recorded 2026 PP plays and community highlights for {modeLabel}.
                </p>
            </div>

            <GlobalMilestones
                modeLabel={modeLabel}
                totalRankedSets={data?.rankedMappers?.totalSets}
                loading={loading}
            />

            <GlobalTopPlaysPanel
                data={data}
                mode={mode}
                modeLabel={modeLabel}
                loading={loading}
                error={error}
                onRetry={onRetry}
                onWatchReplay={onWatchReplay}
                onWatchBeatmap={onWatchBeatmap}
            />

            <GlobalLeadersPanel
                data={data}
                popular={popular}
                popularUpdatedAt={popularUpdatedAt}
                loading={loading}
            />

            <GlobalPopularMapsPanel
                popular={popular}
                mode={mode}
                popularUpdatedAt={popularUpdatedAt}
                demoSnapshot={data?.demoSnapshot}
                onRetry={onRetry}
                onWatchBeatmap={onWatchBeatmap}
            />

            <GlobalRankedMappersPanel data={data} loading={loading} />
            <GlobalModUsagePanel data={data} loading={loading} />
            <GlobalGenrePanel data={data} mode={mode} loading={loading} />
        </section>
    );
}
