'use client';

import {
    type ReleaseStatus as ReleaseContract,
    mergeSiteSettingsIntoRelease
} from '@/entities/site-settings';
import { loadDemoGlobal } from '@/entities/wrapped-review';
import { apiClient } from '@/shared/api';
import { useCallback, useRef, useState } from 'react';
import type { GameMode, GlobalStatsResponse, ReleaseStatus } from '@osu-wrapped/contracts';

export function useReleaseAndCount(
    initialReleaseStatus: ReleaseStatus | null,
    demoMode: boolean,
    setConnected: (connected: boolean) => void
) {
    const [release, setRelease] = useState<ReleaseContract | null>(initialReleaseStatus);
    const [releaseError, setReleaseError] = useState(false);
    const [generatedCount, setGeneratedCount] = useState<number | null>(null);

    const fetchRelease = useCallback(async () => {
        try {
            const next = await apiClient.getRelease();
            setRelease(next);
            setReleaseError(false);
            if (next.authenticated) setConnected(true);
            return next;
        } catch {
            setReleaseError(true);
            return null;
        }
    }, [setConnected]);

    const fetchCount = useCallback(async () => {
        if (
            demoMode ||
            (typeof document !== 'undefined' && document.visibilityState === 'hidden')
        ) {
            return;
        }
        try {
            const res = await apiClient.getCount();
            setRelease((prev) => mergeSiteSettingsIntoRelease(prev, res));
            if (typeof res.count === 'number' && Number.isSafeInteger(res.count)) {
                setGeneratedCount(res.count);
            }
        } catch {
            // Non-fatal counter update
        }
    }, [demoMode]);

    return { release, setRelease, releaseError, generatedCount, fetchRelease, fetchCount };
}

export function useGlobalStatsCache(demoMode: boolean) {
    const [globalCache, setGlobalCache] = useState<Partial<Record<GameMode, GlobalStatsResponse>>>(
        {}
    );
    const [globalLoading, setGlobalLoading] = useState<Partial<Record<GameMode, boolean>>>({});
    const [globalErrors, setGlobalErrors] = useState<Partial<Record<GameMode, boolean>>>({});
    const cacheRef = useRef<Partial<Record<GameMode, GlobalStatsResponse>>>({});
    const inFlightRef = useRef<Partial<Record<GameMode, boolean>>>({});

    const fetchGlobal = useCallback(
        async (targetMode: GameMode, force = false) => {
            if (demoMode) return loadDemoGlobal(targetMode);
            if (!force && cacheRef.current[targetMode]) return cacheRef.current[targetMode] ?? null;
            if (inFlightRef.current[targetMode]) return null;

            inFlightRef.current[targetMode] = true;
            setGlobalLoading((prev) => ({ ...prev, [targetMode]: true }));
            setGlobalErrors((prev) => ({ ...prev, [targetMode]: false }));
            try {
                const stats = await apiClient.getGlobalStats(targetMode);
                cacheRef.current[targetMode] = stats;
                setGlobalCache((prev) => ({ ...prev, [targetMode]: stats }));
                return stats;
            } catch {
                setGlobalErrors((prev) => ({ ...prev, [targetMode]: true }));
                return null;
            } finally {
                inFlightRef.current[targetMode] = false;
                setGlobalLoading((prev) => ({ ...prev, [targetMode]: false }));
            }
        },
        [demoMode]
    );

    return { globalCache, globalLoading, globalErrors, setGlobalErrors, fetchGlobal };
}
