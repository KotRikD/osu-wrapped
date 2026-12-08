'use client';

import { canViewWrapped } from '@/entities/wrapped-review';
import { parseOAuthLandingParams } from '@/features/auth';
import type { UseWrapLoaderResult } from '@/features/wrap-loader';
import { createCompletionSound, installSecret } from '@/shared/audio';
import {
    getStoredAudioMuted,
    getStoredAudioVolume,
    hasSeenExperience,
    markExperienceSeen
} from '@/shared/lib';
import { type MutableRefObject, useEffect, useRef, useState } from 'react';
import type { GameMode, ReleaseStatus, WrappedReview } from '@osu-wrapped/contracts';

const COUNT_POLL_MS = 60_000;
const GATE_RETRY_MS = 15_000;

export { useGlobalStatsCache, useReleaseAndCount } from './use-release-and-global';

export function scrollToStatsSection(instant = false): void {
    const el = document.querySelector('#inside');
    if (!el) return;
    const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: instant || reduced ? 'instant' : 'smooth', block: 'start' });
}

export function useOAuthAndReleaseEffects(opts: {
    initialReleaseStatus: ReleaseStatus | null;
    offlineDemoBypass: boolean;
    releaseAllowed: boolean;
    demoMode: boolean;
    scrollAfterLoadRef: MutableRefObject<boolean>;
    setPreviewPlayer: (player: string | null) => void;
    setOauthError: (msg: string | null) => void;
    setConnected: (connected: boolean) => void;
    setIsLocalHost: (local: boolean) => void;
    fetchRelease: () => Promise<ReleaseStatus | null>;
    fetchCount: () => Promise<void>;
}): boolean {
    const [landingInitialized, setLandingInitialized] = useState(false);
    const {
        initialReleaseStatus,
        offlineDemoBypass,
        releaseAllowed,
        demoMode,
        scrollAfterLoadRef,
        setPreviewPlayer,
        setOauthError,
        setConnected,
        setIsLocalHost,
        fetchRelease,
        fetchCount
    } = opts;

    useEffect(() => {
        const landing = parseOAuthLandingParams(window.location.search);
        setPreviewPlayer(landing.playerLookup);
        if (landing.errorMessage) setOauthError(landing.errorMessage);
        if (landing.connected) {
            setConnected(true);
            scrollAfterLoadRef.current = true;
        }
        const host = window.location.hostname;
        setIsLocalHost(host === 'localhost' || host === '127.0.0.1');
        setLandingInitialized(true);
        if (!initialReleaseStatus) fetchRelease().catch(() => undefined);
    }, [
        fetchRelease,
        initialReleaseStatus,
        scrollAfterLoadRef,
        setConnected,
        setIsLocalHost,
        setOauthError,
        setPreviewPlayer
    ]);

    useEffect(() => installSecret({ audioUrl: '/sounds/wysi.mp3' }), []);

    useEffect(() => {
        if (offlineDemoBypass || releaseAllowed) return;
        const timer = setInterval(() => {
            if (document.visibilityState !== 'hidden') fetchRelease().catch(() => undefined);
        }, GATE_RETRY_MS);
        return () => clearInterval(timer);
    }, [fetchRelease, offlineDemoBypass, releaseAllowed]);

    useEffect(() => {
        if (demoMode || !releaseAllowed) return;
        fetchCount().catch(() => undefined);
        const timer = setInterval(() => {
            fetchCount().catch(() => undefined);
        }, COUNT_POLL_MS);
        const onVisible = () => {
            if (document.visibilityState === 'visible') fetchCount().catch(() => undefined);
        };
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [demoMode, fetchCount, releaseAllowed]);

    return landingInitialized;
}

export function useWrapCompletionEffect(opts: {
    wrapLoader: UseWrapLoaderResult;
    demoMode: boolean;
    experienceOpen: boolean;
    scrollAfterLoadRef: MutableRefObject<boolean>;
    autoOpenedExperienceRef: MutableRefObject<boolean>;
    setConnected: (connected: boolean) => void;
    setMode: (mode: GameMode) => void;
    setExperienceOpen: (open: boolean) => void;
    fetchRelease: () => Promise<ReleaseStatus | null>;
    fetchGlobal: (mode: GameMode) => Promise<unknown>;
}): void {
    const {
        wrapLoader,
        demoMode,
        experienceOpen,
        scrollAfterLoadRef,
        autoOpenedExperienceRef,
        setConnected,
        setMode,
        setExperienceOpen,
        fetchRelease,
        fetchGlobal
    } = opts;

    const completionSoundRef = useRef<ReturnType<typeof createCompletionSound> | null>(null);
    const handledReviewRef = useRef<WrappedReview | null>(null);
    const experienceOpenRef = useRef(experienceOpen);
    experienceOpenRef.current = experienceOpen;

    useEffect(() => {
        const sound = createCompletionSound();
        completionSoundRef.current = sound;
        document.addEventListener('pointerdown', sound.unlock, { passive: true });
        document.addEventListener('keydown', sound.unlock);
        return () => {
            document.removeEventListener('pointerdown', sound.unlock);
            document.removeEventListener('keydown', sound.unlock);
            completionSoundRef.current = null;
        };
    }, []);

    useEffect(() => {
        if (wrapLoader.error?.status === 401) {
            setConnected(false);
        } else if (wrapLoader.error?.status === 423) {
            fetchRelease().catch(() => undefined);
        }
    }, [fetchRelease, setConnected, wrapLoader.error]);

    useEffect(() => {
        if (wrapLoader.status !== 'ready' || !wrapLoader.review) return;
        const liveReview = wrapLoader.review;
        if (liveReview === handledReviewRef.current) return;
        handledReviewRef.current = liveReview;

        if (canViewWrapped(liveReview) && !experienceOpenRef.current) {
            completionSoundRef.current?.play({
                hidden: typeof document !== 'undefined' && document.hidden,
                demo: demoMode,
                muted: getStoredAudioMuted(),
                volume: getStoredAudioVolume() / 100
            });
        }

        if (demoMode) return;

        setMode(liveReview.mode);
        fetchGlobal(liveReview.mode).catch(() => undefined);

        if (scrollAfterLoadRef.current) {
            scrollAfterLoadRef.current = false;
            scrollToStatsSection(false);
        }
        if (
            !autoOpenedExperienceRef.current &&
            canViewWrapped(liveReview) &&
            !hasSeenExperience(liveReview)
        ) {
            autoOpenedExperienceRef.current = true;
            markExperienceSeen(liveReview);
            setExperienceOpen(true);
        }
    }, [
        autoOpenedExperienceRef,
        demoMode,
        fetchGlobal,
        scrollAfterLoadRef,
        setExperienceOpen,
        setMode,
        wrapLoader.review,
        wrapLoader.status
    ]);
}
