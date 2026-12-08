'use client';

import type { RecapLayout } from '@/shared/config';
import { type RefObject, useEffect, useMemo, useState } from 'react';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { buildRecapFilename, copyPngToClipboard, copyTextToClipboard } from '../lib/share-utils';

export interface UseShareActionsOptions {
    review: WrappedReview;
    layout: RecapLayout;
    pngBlob: Blob | null;
    pngUrl: string | null;
    message: string;
    textareaRef: RefObject<HTMLTextAreaElement | null>;
    onStatusChange: (message: string) => void;
}

/** Manage recap PNG download, clipboard copy, and native Web Share availability. */
export function useShareActions(opts: UseShareActionsOptions) {
    const [canNativeShare, setCanNativeShare] = useState(false);
    const filename = useMemo(
        () => buildRecapFilename(opts.review, opts.layout),
        [opts.layout, opts.review]
    );
    const file = useMemo(
        () => (opts.pngBlob ? new File([opts.pngBlob], filename, { type: 'image/png' }) : null),
        [filename, opts.pngBlob]
    );

    useEffect(() => {
        if (!file || typeof navigator === 'undefined') {
            setCanNativeShare(false);
            return;
        }
        try {
            setCanNativeShare(Boolean(navigator.canShare?.({ files: [file] })));
        } catch {
            setCanNativeShare(false);
        }
    }, [file]);

    const onCopyMessage = async () => {
        if (await copyTextToClipboard(opts.message)) {
            opts.onStatusChange('Message copied.');
            return;
        }
        opts.textareaRef.current?.focus();
        opts.textareaRef.current?.select();
        opts.onStatusChange('Select and copy the message above.');
    };

    const onCopyImage = async () => {
        if (!opts.pngBlob) return;
        const result = await copyPngToClipboard(opts.pngBlob);
        if (result === 'copied') opts.onStatusChange('Image copied! Paste it into your post.');
        else if (result === 'unsupported') {
            opts.onStatusChange(
                'Image copying is unavailable in this browser. Download the card to attach it instead.'
            );
        } else {
            opts.onStatusChange(
                'Could not copy the image. Download the card to attach it instead.'
            );
        }
    };

    const onDownload = () => {
        if (!opts.pngUrl || !file) return;
        const anchor = document.createElement('a');
        anchor.href = opts.pngUrl;
        anchor.download = file.name;
        anchor.click();
    };

    const onNativeShare = async () => {
        if (!file || typeof navigator === 'undefined' || !navigator.share) return;
        try {
            await navigator.share({ files: [file], title: 'My osu! Wrapped', text: opts.message });
            opts.onStatusChange('Share sheet closed.');
        } catch (error) {
            if ((error as { name?: string })?.name !== 'AbortError') {
                opts.onStatusChange(
                    'Could not share directly. Download the card and attach it to your post.'
                );
            }
        }
    };

    return { canNativeShare, onCopyMessage, onCopyImage, onDownload, onNativeShare };
}
