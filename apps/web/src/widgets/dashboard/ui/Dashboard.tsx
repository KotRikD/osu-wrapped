'use client';

import { canViewWrapped, mappingOnly } from '@/entities/wrapped-review';
import type { BeatmapViewerTarget } from '@/features/beatmap-viewer';
import type { SelectedMapsSelection } from '@/features/favorite-score-maps';
import type { ReplayTarget } from '@/features/replay-viewer';
import { formatNumber } from '@/shared/lib';
import type { ReactNode } from 'react';
import type { SkillsetRow, WrappedReview } from '@osu-wrapped/contracts';
import { ActivityAndStandout } from '../parts/ActivityAndStandout';
import { FavoritesAndTopPlays } from '../parts/FavoritesAndTopPlays';
import { HeroStatsGrid } from '../parts/HeroStatsGrid';
import { HighlightsGrid } from '../parts/HighlightsGrid';
import { PatternsAndSkillsets } from '../parts/PatternsAndSkillsets';
import { ReviewActionBar } from '../parts/ReviewActionBar';

export interface DashboardCallbacks {
    onOpenExperience: () => void;
    onOpenRecap: () => void;
    onOpenShare: () => void;
    onRefreshWrapped: (upgrade: boolean) => void;
    onOpenModBreakdown: () => void;
    onOpenClubLegend: () => void;
    onSelectMaps: (selection: SelectedMapsSelection) => void;
    onWatchReplay: (target: ReplayTarget) => void;
    onWatchBeatmap: (target: BeatmapViewerTarget) => void;
}

export interface DashboardProps {
    review: WrappedReview;
    previewPlayer?: string | null;
    refreshing?: boolean;
    callbacks: DashboardCallbacks;
    mappingSection?: ReactNode;
}

function openSkillsetSelection(row: SkillsetRow): SelectedMapsSelection {
    const labelMap: Record<string, string> = {
        'skillset/jumps': 'Jump',
        'skillset/streams': 'Stream'
    };
    return {
        title: `${labelMap[row.tag] ?? row.name} beatmaps`,
        description: `Your selected beatmap difficulties tagged ${row.tag}.`,
        maps: row.maps
    };
}

/** Personal Wrapped Dashboard displaying hero stats, club, skillsets, activity, top plays, and optional mapping slot. */
export function Dashboard({
    review,
    previewPlayer,
    refreshing = false,
    callbacks,
    mappingSection
}: DashboardProps) {
    if (!canViewWrapped(review)) {
        return (
            <div className="notice" role="status">
                <h3>No eligible scores for this mode yet.</h3>
                <p>
                    Your Wrapped needs at least one score dated in 2026 in your current top 200 best
                    plays for the selected mode, or a hosted mapset first submitted in 2026. Try
                    another game mode, or come back after setting an eligible score or submitting a
                    mapset.
                </p>
            </div>
        );
    }

    if (mappingOnly(review)) {
        return (
            <>
                <ReviewActionBar
                    review={review}
                    previewPlayer={previewPlayer}
                    mappingOnlyMode
                    refreshing={refreshing}
                    onOpenExperience={callbacks.onOpenExperience}
                    onOpenRecap={callbacks.onOpenRecap}
                    onOpenShare={callbacks.onOpenShare}
                    onRefreshWrapped={() => callbacks.onRefreshWrapped(false)}
                />
                {mappingSection}
            </>
        );
    }

    return (
        <>
            <ReviewActionBar
                review={review}
                previewPlayer={previewPlayer}
                refreshing={refreshing}
                onOpenExperience={callbacks.onOpenExperience}
                onOpenRecap={callbacks.onOpenRecap}
                onOpenShare={callbacks.onOpenShare}
                onRefreshWrapped={() => callbacks.onRefreshWrapped(false)}
            />
            <HeroStatsGrid review={review} onOpenModBreakdown={callbacks.onOpenModBreakdown} />
            <PatternsAndSkillsets
                review={review}
                refreshing={refreshing}
                onUpgradeFullStats={() => callbacks.onRefreshWrapped(true)}
                onSelectSkillset={(row) => callbacks.onSelectMaps(openSkillsetSelection(row))}
            />
            <HighlightsGrid review={review} onOpenClubLegend={callbacks.onOpenClubLegend} />
            <ActivityAndStandout review={review} />
            <FavoritesAndTopPlays
                review={review}
                onSelectFavoriteMaps={callbacks.onSelectMaps}
                onWatchReplay={callbacks.onWatchReplay}
                onWatchBeatmap={callbacks.onWatchBeatmap}
            />
            {mappingSection}
            <section className="coverage coverage-strip" aria-label="Snapshot summary">
                <div className="coverage-item">
                    <span>Score sample</span>
                    <strong>
                        {formatNumber(review.sampleCount)}{' '}
                        {review.sampleCount === 1 ? 'play' : 'plays'} from 2026 top 200
                    </strong>
                </div>
                <div className="coverage-item">
                    <span>Profile history</span>
                    <strong>Monthly plays, replays &amp; dated medals</strong>
                </div>
                <div className="coverage-item">
                    <span>Snapshot generated</span>
                    <strong>{new Date(review.generatedAt).toLocaleString()}</strong>
                </div>
            </section>
        </>
    );
}
