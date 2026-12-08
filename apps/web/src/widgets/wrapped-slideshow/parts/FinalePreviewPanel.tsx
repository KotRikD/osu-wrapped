'use client';

import { useRecapCard } from '@/features/recap-card';
import type { RecapLayout } from '@/shared/config';
import { type KeyboardEvent, type RefObject, useLayoutEffect, useRef } from 'react';
import type { WrappedReview } from '@osu-wrapped/contracts';

function FinaleArtworkContent(opts: {
    source: string | null;
    failed: boolean;
    recapLayout: RecapLayout;
    introActive: boolean;
    username: string;
    year: number;
    imgRef: RefObject<HTMLImageElement | null>;
    onExpandPreview: (source: string) => void;
}) {
    if (opts.source) {
        return (
            <button
                type="button"
                className="story-recap-expand"
                aria-label={`Expand ${opts.recapLayout} recap card`}
                disabled={opts.introActive}
                title={
                    opts.introActive ? 'Available after the ending animation' : 'Click to expand'
                }
                onClick={() => opts.source && opts.onExpandPreview(opts.source)}
            >
                <img
                    ref={opts.imgRef}
                    src={opts.source}
                    alt={`${opts.username}’s ${opts.year} ${opts.recapLayout} recap card preview`}
                />
            </button>
        );
    }
    if (opts.failed) return 'Use Save recap card to try generating your card again.';
    return (
        <div className="story-recap-loading" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>Preparing your {opts.recapLayout} card…</span>
        </div>
    );
}

export function FinalePreviewPanel(props: {
    review: WrappedReview;
    introActive: boolean;
    recapLayout: RecapLayout;
    onFlipLayout: () => void;
    onExpandPreview: (source: string) => void;
}) {
    const { review, introActive, recapLayout, onFlipLayout, onExpandPreview } = props;
    const artworkRef = useRef<HTMLDivElement | null>(null);
    const navRef = useRef<HTMLDivElement | null>(null);
    const imgRef = useRef<HTMLImageElement | null>(null);
    const card = useRecapCard({ enabled: !introActive, layout: recapLayout, review });

    useLayoutEffect(() => {
        const artwork = artworkRef.current;
        const nav = navRef.current;
        const img = imgRef.current;
        if (!artwork || !nav || !img) return;
        const inset = Math.max(0, (artwork.clientHeight - img.offsetHeight) / 2);
        nav.style.transform = `translateY(${-inset}px)`;
    }, [card.pngUrl, recapLayout]);

    const handleNavKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            event.stopPropagation();
            onFlipLayout();
        }
    };

    return (
        <div className="story-recap-preview" aria-live="polite">
            <div
                ref={artworkRef}
                className="story-recap-artwork"
                aria-busy={!card.pngUrl && !card.failed}
            >
                <FinaleArtworkContent
                    source={card.pngUrl}
                    failed={card.failed}
                    recapLayout={recapLayout}
                    introActive={introActive}
                    username={review.user.username}
                    year={review.year}
                    imgRef={imgRef}
                    onExpandPreview={onExpandPreview}
                />
            </div>
            <div ref={navRef} className="story-recap-navigation" onKeyDown={handleNavKeyDown}>
                <button
                    type="button"
                    data-recap-prev
                    aria-label="Previous recap layout"
                    onClick={onFlipLayout}
                >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="m15 5-7 7 7 7" />
                    </svg>
                </button>
                <span data-recap-label>
                    {recapLayout === 'portrait' ? 'Portrait' : 'Landscape'}
                </span>
                <button
                    type="button"
                    data-recap-next
                    aria-label="Next recap layout"
                    onClick={onFlipLayout}
                >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="m9 5 7 7-7 7" />
                    </svg>
                </button>
            </div>
        </div>
    );
}
