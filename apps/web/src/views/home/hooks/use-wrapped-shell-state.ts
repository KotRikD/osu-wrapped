'use client';

import { loadDemoGlobal, loadDemoReview } from '@/entities/wrapped-review';
import { type UseWrapLoaderResult, useWrapLoader } from '@/features/wrap-loader';
import type { RecapLayout } from '@/shared/config';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameMode, ReleaseStatus } from '@osu-wrapped/contracts';
import type { ActiveModal } from '../model/modal-state';
import { createWrappedShellActions } from '../model/shell-actions';
import {
    useGlobalStatsCache,
    useOAuthAndReleaseEffects,
    useReleaseAndCount,
    useWrapCompletionEffect
} from './use-wrapped-shell-effects';

function useOverlayState() {
    const [activeModal, setActiveModal] = useState<ActiveModal | null>(null);
    const [experienceOpen, setExperienceOpen] = useState(false);
    const [recapModalMode, setRecapModalMode] = useState<'download' | 'share' | null>(null);
    const [recapInitialLayout, setRecapInitialLayout] = useState<RecapLayout>('portrait');

    return {
        activeModal,
        setActiveModal,
        experienceOpen,
        setExperienceOpen,
        recapModalMode,
        setRecapModalMode,
        recapInitialLayout,
        setRecapInitialLayout
    };
}

function useInitialAutoLoad(opts: {
    landingInitialized: boolean;
    release: ReleaseStatus | null;
    connected: boolean;
    previewPlayer: string | null;
    loadWrap: UseWrapLoaderResult['load'];
}) {
    const initialLoadDoneRef = useRef(false);
    const { landingInitialized, release, connected, previewPlayer, loadWrap } = opts;
    useEffect(() => {
        if (!landingInitialized || initialLoadDoneRef.current || !release?.allowed) return;
        if (!release.authenticated && !connected) return;
        initialLoadDoneRef.current = true;
        loadWrap({
            detail: 'full',
            ...(previewPlayer ? { playerLookup: previewPlayer } : {})
        }).catch(() => undefined);
    }, [connected, landingInitialized, loadWrap, previewPlayer, release]);
}

export function useWrappedShellState(initialReleaseStatus: ReleaseStatus | null = null) {
    const wrapLoader = useWrapLoader();
    const overlays = useOverlayState();
    const [offlineDemoBypass, setOfflineDemoBypass] = useState(false);
    const [connected, setConnected] = useState(Boolean(initialReleaseStatus?.authenticated));
    const [previewPlayer, setPreviewPlayer] = useState<string | null>(null);
    const [oauthError, setOauthError] = useState<string | null>(null);
    const [isLocalHost, setIsLocalHost] = useState(false);
    const [mode, setMode] = useState<GameMode>('osu');
    const [demoMode, setDemoMode] = useState(false);
    const [statsView, setStatsView] = useState<'user' | 'global'>('user');

    const autoOpenedExperienceRef = useRef(false);
    const scrollAfterLoadRef = useRef(false);
    const releaseState = useReleaseAndCount(initialReleaseStatus, demoMode, setConnected);
    const globalState = useGlobalStatsCache(demoMode);

    const landingInitialized = useOAuthAndReleaseEffects({
        initialReleaseStatus,
        offlineDemoBypass,
        releaseAllowed: Boolean(releaseState.release?.allowed),
        demoMode,
        scrollAfterLoadRef,
        setPreviewPlayer,
        setOauthError,
        setConnected,
        setIsLocalHost,
        fetchRelease: releaseState.fetchRelease,
        fetchCount: releaseState.fetchCount
    });

    useInitialAutoLoad({
        landingInitialized,
        release: releaseState.release,
        connected,
        previewPlayer,
        loadWrap: wrapLoader.load
    });

    useWrapCompletionEffect({
        wrapLoader,
        demoMode,
        experienceOpen: overlays.experienceOpen,
        scrollAfterLoadRef,
        autoOpenedExperienceRef,
        setConnected,
        setMode,
        setExperienceOpen: overlays.setExperienceOpen,
        fetchRelease: releaseState.fetchRelease,
        fetchGlobal: globalState.fetchGlobal
    });

    const demoReview = useMemo(() => (demoMode ? loadDemoReview(mode) : null), [demoMode, mode]);
    const demoGlobal = useMemo(() => (demoMode ? loadDemoGlobal(mode) : null), [demoMode, mode]);
    const activeReview = demoMode ? demoReview : wrapLoader.review;
    const activeGlobal = demoMode ? demoGlobal : (globalState.globalCache[mode] ?? null);
    const liveLoading = wrapLoader.status === 'loading' || wrapLoader.status === 'queued';
    const actions = createWrappedShellActions({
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
        fetchGlobal: globalState.fetchGlobal
    });

    return {
        wrapLoader,
        ...overlays,
        ...releaseState,
        ...globalState,
        ...actions,
        offlineDemoBypass,
        setOfflineDemoBypass,
        connected,
        setConnected,
        previewPlayer,
        oauthError,
        setOauthError,
        isLocalHost,
        mode,
        demoMode,
        setDemoMode,
        statsView,
        setStatsView,
        activeReview,
        activeGlobal,
        liveLoading
    };
}
