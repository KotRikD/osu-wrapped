'use client';

import type { UseRecapCardResult } from '@/features/recap-card';
import { RecapSharePanel } from '@/features/recap-share';
import type { RecapLayout } from '@/shared/config';
import type { ReactNode } from 'react';
import type { WrappedReview } from '@osu-wrapped/contracts';

function RecapPreviewBox(opts: {
    layout: RecapLayout;
    pngUrl: string | null;
    failed: boolean;
    onExpand: () => void;
}) {
    let content: ReactNode;
    if (opts.pngUrl) {
        content = (
            <button
                type="button"
                className="recap-preview-expand"
                aria-label={`Expand ${opts.layout} recap card`}
                title="Click to expand and zoom"
                onClick={opts.onExpand}
            >
                <img src={opts.pngUrl} alt={`${opts.layout} recap card preview`} />
            </button>
        );
    } else if (opts.failed) {
        content = 'Preview unavailable.';
    } else {
        content = `Preparing ${opts.layout} preview…`;
    }
    return (
        <div className="recap-choice-preview" aria-live="polite">
            {content}
        </div>
    );
}

export interface RecapDialogBodyProps {
    titleId: string;
    mode: 'download' | 'share';
    layout: RecapLayout;
    review: WrappedReview;
    card: UseRecapCardResult;
    onSelectLayout: (next: RecapLayout) => void;
    onExpand: () => void;
    onClose: () => void;
}

export function RecapDialogBody({
    titleId,
    mode,
    layout,
    review,
    card,
    onSelectLayout,
    onExpand,
    onClose
}: RecapDialogBodyProps) {
    return (
        <>
            <h2 id={titleId}>
                {mode === 'download' ? 'Download your recap card' : 'Share your Wrapped'}
            </h2>
            <div className="recap-layout-picker" role="group" aria-label="Recap card layout">
                {(['portrait', 'landscape'] as const).map((variant) => (
                    <button
                        key={variant}
                        type="button"
                        data-recap-layout={variant}
                        aria-pressed={layout === variant}
                        onClick={() => {
                            if (layout !== variant) onSelectLayout(variant);
                        }}
                    >
                        {variant === 'portrait' ? 'Portrait' : 'Landscape'}
                    </button>
                ))}
            </div>
            <RecapPreviewBox
                layout={layout}
                pngUrl={card.pngUrl}
                failed={card.failed}
                onExpand={onExpand}
            />
            <RecapSharePanel
                mode={mode}
                layout={layout}
                review={review}
                pngBlob={card.pngBlob}
                pngUrl={card.pngUrl}
                statusMessage={card.statusMessage}
                onStatusChange={card.setStatusMessage}
                onClose={onClose}
            />
        </>
    );
}
