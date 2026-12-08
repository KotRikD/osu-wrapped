import type { UseWrapLoaderResult } from '@/features/wrap-loader';
import type { MouseEvent } from 'react';
import type { GameMode, WrappedReview } from '@osu-wrapped/contracts';
import { scrollToStatsSection } from '../hooks/use-wrapped-shell-effects';

export interface WrappedShellActionsInput {
    wrapLoader: UseWrapLoaderResult;
    mode: GameMode;
    demoMode: boolean;
    statsView: 'user' | 'global';
    connected: boolean;
    previewPlayer: string | null;
    activeReview: WrappedReview | null;
    liveLoading: boolean;
    setDemoMode: (demo: boolean) => void;
    setOauthError: (msg: string | null) => void;
    setStatsView: (view: 'user' | 'global') => void;
    setMode: (mode: GameMode) => void;
    fetchGlobal: (mode: GameMode, force?: boolean) => Promise<unknown>;
}

/** Build event handlers for demo switching, mode changes, refreshes, and hero CTA clicks. */
export function createWrappedShellActions(opts: WrappedShellActionsInput) {
    const {
        wrapLoader,
        mode,
        demoMode,
        statsView,
        connected,
        previewPlayer,
        activeReview,
        liveLoading,
        setDemoMode,
        setOauthError,
        setStatsView,
        setMode,
        fetchGlobal
    } = opts;

    const enterDemo = () => {
        setDemoMode(true);
        setOauthError(null);
        scrollToStatsSection();
    };

    const resumeLiveView = () => {
        setDemoMode(false);
        setStatsView('user');
        if (wrapLoader.review) {
            setMode(wrapLoader.review.mode);
            scrollToStatsSection();
            return;
        }
        scrollToStatsSection();
        if (!liveLoading && !wrapLoader.error) {
            wrapLoader
                .load({
                    mode,
                    detail: 'full',
                    ...(previewPlayer ? { playerLookup: previewPlayer } : {})
                })
                .catch(() => undefined);
        }
    };

    const handleModeChange = (nextMode: GameMode) => {
        setMode(nextMode);
        if (statsView === 'global' && !demoMode) fetchGlobal(nextMode).catch(() => undefined);
        if (!demoMode && (wrapLoader.review || liveLoading || connected)) {
            wrapLoader
                .load({
                    mode: nextMode,
                    detail: 'full',
                    ...(previewPlayer ? { playerLookup: previewPlayer } : {})
                })
                .catch(() => undefined);
        }
    };

    const handleRefreshWrapped = (upgrade: boolean) => {
        if (demoMode || liveLoading || !activeReview) return;
        const msg = upgrade
            ? 'Load full stats? You will rejoin the queue for community tags and mod-adjusted beatmap stats. Your current stats will be hidden until your full Wrapped is ready. Choose Cancel to keep viewing your current stats.'
            : 'Refresh your Wrapped? Your cached results for this game mode will be replaced. You will have to wait in the queue again while your Wrapped is regenerated. Are you sure you want to continue?';
        if (!window.confirm(msg)) return;
        setStatsView('user');
        wrapLoader.refresh(activeReview.mode, upgrade).catch(() => undefined);
    };

    const handlePrimaryHeroClick = (event: MouseEvent<HTMLAnchorElement>) => {
        if (liveLoading || wrapLoader.review || connected) {
            event.preventDefault();
            resumeLiveView();
        }
    };

    return {
        enterDemo,
        resumeLiveView,
        handleModeChange,
        handleRefreshWrapped,
        handlePrimaryHeroClick
    };
}
