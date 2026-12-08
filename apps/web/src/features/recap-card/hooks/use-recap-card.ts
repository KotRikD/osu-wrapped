'use client';

import type { RecapLayout } from '@/shared/config';
import { useEffect, useRef, useState } from 'react';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { getOrCreateRecapBlob } from '../model/recap-cache';

export interface UseRecapCardOptions {
    enabled: boolean;
    layout: RecapLayout;
    review: WrappedReview;
}

export interface UseRecapCardResult {
    pngBlob: Blob | null;
    pngUrl: string | null;
    failed: boolean;
    statusMessage: string;
    setStatusMessage: (message: string) => void;
}

/**
 * Shared hook generating and decoding a PNG recap card preview backed by the cross-widget
 * `recapBlobCache`, revoking object URLs cleanly on layout change or unmount.
 */
export function useRecapCard({ enabled, layout, review }: UseRecapCardOptions): UseRecapCardResult {
    const generationRef = useRef(0);
    const [pngBlob, setPngBlob] = useState<Blob | null>(null);
    const [pngUrl, setPngUrl] = useState<string | null>(null);
    const [failed, setFailed] = useState(false);
    const [statusMessage, setStatusMessage] = useState('Preparing your card…');

    useEffect(() => {
        if (!enabled) {
            generationRef.current++;
            return;
        }
        const generation = ++generationRef.current;
        setPngBlob(null);
        setPngUrl(null);
        setFailed(false);
        setStatusMessage('Preparing your card…');

        let activeUrl: string | null = null;
        let cancelled = false;

        getOrCreateRecapBlob(review, layout)
            .then(async (blob) => {
                if (cancelled || generation !== generationRef.current) return;
                const nextUrl = URL.createObjectURL(blob);
                activeUrl = nextUrl;
                const probe = new Image();
                probe.src = nextUrl;
                if (typeof probe.decode === 'function') await probe.decode();
                if (cancelled || generation !== generationRef.current) {
                    URL.revokeObjectURL(nextUrl);
                    activeUrl = null;
                    return;
                }
                setPngBlob(blob);
                setPngUrl(nextUrl);
                setStatusMessage(`Your ${layout} card is ready.`);
            })
            .catch(() => {
                if (activeUrl) {
                    URL.revokeObjectURL(activeUrl);
                    activeUrl = null;
                }
                if (cancelled || generation !== generationRef.current) return;
                setFailed(true);
                setStatusMessage('Could not prepare the card. Close this panel and try again.');
            });

        return () => {
            cancelled = true;
            if (activeUrl) URL.revokeObjectURL(activeUrl);
        };
    }, [enabled, layout, review]);

    return { pngBlob, pngUrl, failed, statusMessage, setStatusMessage };
}
