'use client';

import { useRecapCard } from '@/features/recap-card';
import type { RecapLayout } from '@/shared/config';
import { useDialogSession } from '@/shared/lib';
import { ImageLightbox } from '@/shared/ui';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { RecapDialogBody } from '../parts/RecapDialogBody';

export interface RecapModalProps {
    open: boolean;
    mode: 'download' | 'share';
    review: WrappedReview;
    initialLayout?: RecapLayout;
    onClose: () => void;
}

/** Modal dialog for generating, toggling, zooming, downloading, and sharing PNG recap cards. */
export function RecapModal({
    open,
    mode,
    review,
    initialLayout = 'portrait',
    onClose
}: RecapModalProps) {
    const dialogRef = useRef<HTMLDialogElement | null>(null);
    const titleId = useId();
    const [layout, setLayout] = useState<RecapLayout>(initialLayout);
    const [lightboxOpen, setLightboxOpen] = useState(false);
    const card = useRecapCard({ enabled: open, layout, review });

    useEffect(() => {
        if (open) setLayout(initialLayout);
        else setLightboxOpen(false);
    }, [initialLayout, open]);

    const handleClose = useCallback(() => {
        setLightboxOpen(false);
        onClose();
    }, [onClose]);

    const { dialogProps } = useDialogSession({ open, dialogRef, onClose: handleClose });

    return (
        <>
            <dialog
                ref={dialogRef}
                className={`card-share-dialog${mode === 'download' ? ' card-download-dialog' : ''}`}
                aria-labelledby={titleId}
                {...dialogProps}
            >
                {open ? (
                    <RecapDialogBody
                        titleId={titleId}
                        mode={mode}
                        layout={layout}
                        review={review}
                        card={card}
                        onSelectLayout={setLayout}
                        onExpand={() => setLightboxOpen(true)}
                        onClose={handleClose}
                    />
                ) : null}
            </dialog>
            <ImageLightbox
                open={lightboxOpen}
                source={card.pngUrl}
                alt={`${layout} recap card`}
                onClose={() => setLightboxOpen(false)}
            />
        </>
    );
}
