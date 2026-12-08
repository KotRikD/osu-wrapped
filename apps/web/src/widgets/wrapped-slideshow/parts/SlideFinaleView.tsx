'use client';

import type { RecapLayout } from '@/features/recap-card';
import { DownloadArrowIcon, ExternalArrowIcon } from '@/shared/ui';
import type { WrappedReview } from '@osu-wrapped/contracts';
import type { SlideDefinition } from '../model/slide-types';
import { FinalePreviewPanel } from './FinalePreviewPanel';
import { HeartDecoration } from './SlideGlobalDecorations';
import { SlideMultilineText } from './SlidePrimitives';

export interface SlideFinaleViewProps {
    slide: Extract<SlideDefinition, { kind: 'final' }>;
    review: WrappedReview;
    introActive: boolean;
    reducedMotion: boolean;
    recapLayout: RecapLayout;
    onFlipLayout: () => void;
    onExpandPreview: (source: string) => void;
    onSave: (layout: RecapLayout) => void;
    onShare: (layout: RecapLayout) => void;
    onReview: () => void;
}

export function SlideFinaleView(props: SlideFinaleViewProps) {
    const {
        slide,
        review,
        introActive,
        recapLayout,
        onFlipLayout,
        onExpandPreview,
        onSave,
        onShare,
        onReview
    } = props;

    return (
        <>
            <div>
                <span className="story-eyebrow">{slide.eyebrow}</span>
                <h2>
                    <SlideMultilineText text={slide.title} />
                </h2>
                <div className="story-body">
                    <HeartDecoration />
                    <p>
                        {slide.mappingOnly ? (
                            <>
                                Every new pattern starts
                                <br />
                                with one idea.
                            </>
                        ) : (
                            <>
                                Every new best starts
                                <br />
                                with one more try.
                            </>
                        )}
                    </p>
                    <div className="story-finish">
                        <button type="button" data-story-save onClick={() => onSave(recapLayout)}>
                            <DownloadArrowIcon size={14} />
                            <span>Save recap card</span>
                        </button>
                        <button
                            type="button"
                            data-story-share
                            className="card-share-icon"
                            title="Share card"
                            aria-label="Share recap card"
                            onClick={() => onShare(recapLayout)}
                        >
                            <svg
                                viewBox="0 0 24 24"
                                width="18"
                                height="18"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                            >
                                <circle cx="18" cy="5" r="3" />
                                <circle cx="6" cy="12" r="3" />
                                <circle cx="18" cy="19" r="3" />
                                <path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" />
                            </svg>
                        </button>
                        <button type="button" data-story-review onClick={onReview}>
                            <span>Explore my numbers</span>
                            <ExternalArrowIcon size={14} />
                        </button>
                    </div>
                </div>
                <p className="story-footnote">{slide.note}</p>
            </div>

            <FinalePreviewPanel
                review={review}
                introActive={introActive}
                recapLayout={recapLayout}
                onFlipLayout={onFlipLayout}
                onExpandPreview={onExpandPreview}
            />
        </>
    );
}
