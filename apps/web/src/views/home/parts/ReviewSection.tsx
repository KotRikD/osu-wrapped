'use client';

import { resolveProfileAvatarSrc } from '@/entities/wrapped-review';
import { LOGIN_HREF } from '@/features/auth';
import { ModeSwitcher } from '@/features/mode-switcher';
import type { UseWrapLoaderResult } from '@/features/wrap-loader';
import { ExternalArrowIcon, SafeImg } from '@/shared/ui';
import { Dashboard, type DashboardCallbacks } from '@/widgets/dashboard';
import { GlobalStatsPanel } from '@/widgets/global-stats-panel';
import { MappingPanel } from '@/widgets/mapping-panel';
import { QueueWaitingRoom } from '@/widgets/queue-waiting-room';
import type { GameMode, GlobalStatsResponse, WrappedReview } from '@osu-wrapped/contracts';
import { StatsScopeTabs } from './StatsScopeTabs';

function getBackgroundNoticeText(demoMode: boolean, wrapLoader: UseWrapLoaderResult): string {
    const liveLoading = wrapLoader.status === 'loading' || wrapLoader.status === 'queued';
    if (!demoMode || (!liveLoading && !wrapLoader.review && !wrapLoader.error)) {
        return '';
    }
    if (liveLoading) {
        return 'Your Wrapped is still generating in the background. Your queue position is kept while you explore this demo. Select Get my Wrapped to view progress.';
    }
    if (wrapLoader.review) {
        return 'Your Wrapped is ready. Select Get my Wrapped or press View now to view it.';
    }
    return 'Your Wrapped needs attention. Select Get my Wrapped to see the message.';
}

function ReviewPanelBody(props: {
    showUserQueue: boolean;
    statsView: 'user' | 'global';
    demoMode: boolean;
    mode: GameMode;
    previewPlayer: string | null;
    wrapLoader: UseWrapLoaderResult;
    activeReview: WrappedReview | null;
    activeGlobal: GlobalStatsResponse | null;
    globalLoading: boolean;
    globalError: boolean;
    callbacks: DashboardCallbacks;
    onOpenMappingLegend: () => void;
    onEnterDemo: () => void;
    onRetryGlobal: () => void;
    onSwitchEssential: () => void;
}) {
    if (props.showUserQueue) {
        return (
            <QueueWaitingRoom
                job={props.wrapLoader.job}
                transport={props.wrapLoader.transport}
                onSwitchEssential={props.onSwitchEssential}
                onExploreDemo={props.onEnterDemo}
            />
        );
    }
    if (props.statsView === 'global') {
        return (
            <GlobalStatsPanel
                data={props.activeGlobal}
                mode={props.mode}
                loading={!props.demoMode && props.globalLoading}
                error={!props.demoMode && props.globalError}
                onRetry={props.onRetryGlobal}
                onWatchReplay={props.callbacks.onWatchReplay}
                onWatchBeatmap={props.callbacks.onWatchBeatmap}
            />
        );
    }
    if (props.activeReview) {
        return (
            <Dashboard
                review={props.activeReview}
                previewPlayer={props.previewPlayer}
                refreshing={props.wrapLoader.refreshing}
                callbacks={props.callbacks}
                mappingSection={
                    <MappingPanel
                        mapping={props.activeReview.mapping}
                        demo={Boolean(props.activeReview.demo)}
                        onOpenLegend={props.onOpenMappingLegend}
                    />
                }
            />
        );
    }
    return (
        <div className="empty-intro">
            <h3>
                You showed up.
                <br />
                Here’s what happened.
            </h3>
            <p>
                Connect your osu! account to reveal your 2026 plays, playstyle club, and interactive
                recap.
            </p>
            <a className="button primary" href={LOGIN_HREF}>
                <span>Sign in with osu!</span>
                <ExternalArrowIcon size={15} />
            </a>
        </div>
    );
}

export interface ReviewSectionProps {
    mode: GameMode;
    demoMode: boolean;
    statsView: 'user' | 'global';
    previewPlayer: string | null;
    displayError: string | null;
    wrapLoader: UseWrapLoaderResult;
    activeReview: WrappedReview | null;
    activeGlobal: GlobalStatsResponse | null;
    globalLoading: boolean;
    globalError: boolean;
    callbacks: DashboardCallbacks;
    onOpenMappingLegend: () => void;
    onModeChange: (nextMode: GameMode) => void;
    onScopeChange: (nextView: 'user' | 'global') => void;
    onResumeLiveView: () => void;
    onEnterDemo: () => void;
    onRetryGlobal: () => void;
    onSwitchEssential: () => void;
}

/** Main `#inside` section containing profile header, mode picker, scope switch, queue, dashboard, and global stats. */
export function ReviewSection(props: ReviewSectionProps) {
    const { activeReview, mode, demoMode, statsView, wrapLoader, displayError } = props;
    const liveLoading = wrapLoader.status === 'loading' || wrapLoader.status === 'queued';
    const backgroundNoticeText = getBackgroundNoticeText(demoMode, wrapLoader);

    const showPersonalIdentity = statsView === 'user' && activeReview;
    let sectionHeading = 'Your year, in full colour.';
    if (statsView === 'global') {
        sectionHeading = 'osu! Community / 2026';
    } else if (activeReview) {
        sectionHeading = `${activeReview.user.username}’s ${activeReview.year}`;
    }

    return (
        <section className="review" id="inside">
            <div className="section-heading">
                <div className="rewind-profile">
                    {showPersonalIdentity ? (
                        <a
                            className="rewind-avatar"
                            href={`https://osu.ppy.sh/users/${encodeURIComponent(String(activeReview.user.id))}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${activeReview.user.username}’s osu! profile`}
                        >
                            {[...activeReview.user.username][0] ?? '?'}
                            <SafeImg
                                src={resolveProfileAvatarSrc(
                                    activeReview.user,
                                    Boolean(activeReview.demo)
                                )}
                                width={48}
                                height={48}
                            />
                        </a>
                    ) : null}
                    <h2>{sectionHeading}</h2>
                </div>
            </div>

            <div className="review-toolbar">
                <StatsScopeTabs statsView={statsView} onChange={props.onScopeChange} />
                <ModeSwitcher mode={mode} onChange={props.onModeChange} />
            </div>

            {backgroundNoticeText ? (
                <div className="notice background-wrapped-notice" role="status">
                    <span>{backgroundNoticeText}</span>
                    {wrapLoader.review ? (
                        <button
                            type="button"
                            className="button secondary"
                            onClick={props.onResumeLiveView}
                        >
                            View now
                        </button>
                    ) : null}
                </div>
            ) : null}

            {displayError ? (
                <div className="notice error" role="alert">
                    {displayError}
                </div>
            ) : null}

            <div id="stats-panel" role="tabpanel" aria-labelledby={`stats-tab-${statsView}`}>
                <ReviewPanelBody
                    showUserQueue={statsView === 'user' && !demoMode && liveLoading}
                    statsView={statsView}
                    demoMode={demoMode}
                    mode={mode}
                    previewPlayer={props.previewPlayer}
                    wrapLoader={wrapLoader}
                    activeReview={activeReview}
                    activeGlobal={props.activeGlobal}
                    globalLoading={props.globalLoading}
                    globalError={props.globalError}
                    callbacks={props.callbacks}
                    onOpenMappingLegend={props.onOpenMappingLegend}
                    onEnterDemo={props.onEnterDemo}
                    onRetryGlobal={props.onRetryGlobal}
                    onSwitchEssential={props.onSwitchEssential}
                />
            </div>
        </section>
    );
}
