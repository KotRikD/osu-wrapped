'use client';

import { type ReleaseStatus, isReleaseBlocked } from '@/entities/site-settings';
import { DataNotesSection } from '@/widgets/credits-modal';
import type { DashboardCallbacks } from '@/widgets/dashboard';
import { ReleaseGateScreen } from '@/widgets/release-countdown';
import { scrollToStatsSection } from '../hooks/use-wrapped-shell-effects';
import { useWrappedShellState } from '../hooks/use-wrapped-shell-state';
import { HeroSection } from '../parts/HeroSection';
import { ReviewSection } from '../parts/ReviewSection';
import { SiteFooter } from '../parts/SiteFooter';
import { SiteHeader } from '../parts/SiteHeader';
import { SponsorBanner } from '../parts/SponsorBanner';
import { WrappedModals } from '../parts/WrappedModals';

export interface HomePageViewProps {
    initialReleaseStatus?: ReleaseStatus | null;
    appVersion?: string;
}

type ShellState = ReturnType<typeof useWrappedShellState>;

function buildDashboardCallbacks(shell: ShellState): DashboardCallbacks {
    return {
        onOpenExperience: () => {
            if (!shell.demoMode && shell.activeReview) {
                shell.fetchGlobal(shell.activeReview.mode).catch(() => undefined);
            }
            shell.setExperienceOpen(true);
        },
        onOpenRecap: () => {
            shell.setRecapInitialLayout('portrait');
            shell.setRecapModalMode('download');
        },
        onOpenShare: () => {
            shell.setRecapInitialLayout('portrait');
            shell.setRecapModalMode('share');
        },
        onRefreshWrapped: shell.handleRefreshWrapped,
        onOpenModBreakdown: () => shell.setActiveModal({ kind: 'mod-breakdown' }),
        onOpenClubLegend: () => shell.setActiveModal({ kind: 'club-legend' }),
        onSelectMaps: (selection) => shell.setActiveModal({ kind: 'selected-maps', selection }),
        onWatchReplay: (target) => shell.setActiveModal({ kind: 'replay', target }),
        onWatchBeatmap: (target) => shell.setActiveModal({ kind: 'beatmap', target })
    };
}

function ShellMainContent({ shell }: { shell: ShellState }) {
    const { wrapLoader, demoMode, mode } = shell;
    const displayError =
        shell.oauthError ?? (!demoMode ? (wrapLoader.error?.message ?? null) : null);

    return (
        <main>
            <HeroSection
                connected={shell.connected}
                liveActive={shell.liveLoading || Boolean(wrapLoader.review)}
                previewPlayer={shell.previewPlayer}
                generatedCount={shell.generatedCount}
                onPrimaryClick={shell.handlePrimaryHeroClick}
                onDemoClick={shell.enterDemo}
            />
            <ReviewSection
                mode={mode}
                demoMode={demoMode}
                statsView={shell.statsView}
                previewPlayer={shell.previewPlayer}
                displayError={displayError}
                wrapLoader={wrapLoader}
                activeReview={shell.activeReview}
                activeGlobal={shell.activeGlobal}
                globalLoading={Boolean(shell.globalLoading[mode])}
                globalError={Boolean(shell.globalErrors[mode])}
                callbacks={buildDashboardCallbacks(shell)}
                onOpenMappingLegend={() => shell.setActiveModal({ kind: 'mapping-legend' })}
                onModeChange={shell.handleModeChange}
                onScopeChange={(nextView) => {
                    shell.setStatsView(nextView);
                    if (nextView === 'global' && !demoMode) {
                        shell.fetchGlobal(mode).catch(() => undefined);
                    }
                }}
                onResumeLiveView={shell.resumeLiveView}
                onEnterDemo={shell.enterDemo}
                onRetryGlobal={() => {
                    shell.setGlobalErrors((prev) => ({ ...prev, [mode]: false }));
                    shell.fetchGlobal(mode, true).catch(() => undefined);
                }}
                onSwitchEssential={() => {
                    wrapLoader
                        .load({
                            mode,
                            detail: 'essential',
                            ...(shell.previewPlayer ? { playerLookup: shell.previewPlayer } : {})
                        })
                        .catch(() => undefined);
                }}
            />
            <DataNotesSection />
        </main>
    );
}

/** Root interactive page coordinating release gate, demo, queue, dashboard, global stats, and admin. */
export function HomePageView({
    initialReleaseStatus = null,
    appVersion = '2.0.0'
}: HomePageViewProps) {
    const shell = useWrappedShellState(initialReleaseStatus);
    const { wrapLoader, release } = shell;

    if (!shell.offlineDemoBypass && (!release || isReleaseBlocked(release))) {
        return (
            <ReleaseGateScreen
                release={release}
                loadError={shell.releaseError}
                oauthErrorMessage={shell.oauthError}
                onRetry={() => {
                    shell.fetchRelease().catch(() => undefined);
                }}
                onEnterOfflineDemo={() => {
                    shell.setOfflineDemoBypass(true);
                    shell.setDemoMode(true);
                }}
            />
        );
    }

    return (
        <>
            <SponsorBanner />
            <SiteHeader
                owner={Boolean(release?.owner)}
                connected={shell.connected}
                queued={wrapLoader.status === 'queued'}
                showLookup={shell.isLocalHost}
                previewPlayer={shell.previewPlayer}
                onOpenAdmin={() => shell.setActiveModal({ kind: 'admin' })}
                onOpenCredits={() => shell.setActiveModal({ kind: 'credits' })}
                onLookupPlayer={() => {
                    const player = window
                        .prompt('Enter an osu! username or numeric user ID.')
                        ?.trim();
                    if (player) {
                        window.location.assign(`/?${new URLSearchParams({ player }).toString()}`);
                    }
                }}
                onBeforeLogout={() => wrapLoader.reset()}
                onLoggedOut={() => {
                    shell.setConnected(false);
                    window.location.href = '/';
                }}
                onLogoutError={(msg) => shell.setOauthError(msg)}
            />
            <aside className="site-notice" role="status" data-site-notice hidden={!release?.notice}>
                {release?.notice ?? ''}
            </aside>
            <ShellMainContent shell={shell} />
            <SiteFooter appVersion={appVersion} />
            <WrappedModals
                release={release}
                activeReview={shell.activeReview}
                activeGlobal={shell.activeGlobal}
                mode={shell.mode}
                activeModal={shell.activeModal}
                experienceOpen={shell.experienceOpen}
                recapModalMode={shell.recapModalMode}
                recapInitialLayout={shell.recapInitialLayout}
                onCloseModal={() => shell.setActiveModal(null)}
                onCloseExperience={() => shell.setExperienceOpen(false)}
                onOpenRecapFromExperience={(modalMode, layout) => {
                    shell.setRecapInitialLayout(layout);
                    shell.setRecapModalMode(modalMode);
                }}
                onExploreNumbersFromExperience={() => scrollToStatsSection(false)}
                onCloseRecap={() => shell.setRecapModalMode(null)}
                onUpdateRelease={shell.setRelease}
            />
        </>
    );
}
