'use client';

import type { RecapLayout } from '@/shared/config';
import { useEffect, useRef, useState } from 'react';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { useShareActions } from '../hooks/use-share-actions';
import {
    buildBlueskyShareUrl,
    buildDefaultShareMessage,
    buildTwitterShareUrl,
    downloadReviewJson
} from '../lib/share-utils';

export interface RecapSharePanelProps {
    mode: 'download' | 'share';
    layout: RecapLayout;
    review: WrappedReview;
    pngBlob: Blob | null;
    pngUrl: string | null;
    statusMessage: string;
    onStatusChange: (message: string) => void;
    onClose: () => void;
}

function ShareSocialLinks({ message }: { message: string }) {
    return (
        <>
            <p>Copy or download your card, then post directly:</p>
            <div className="card-share-platforms">
                <a href={buildTwitterShareUrl(message)} target="_blank" rel="noopener noreferrer">
                    Twitter / X
                </a>
                <a href={buildBlueskyShareUrl(message)} target="_blank" rel="noopener noreferrer">
                    Bluesky
                </a>
            </div>
        </>
    );
}

/** Social message editor, PNG/JSON export actions, clipboard copy, and Web Share controls. */
export function RecapSharePanel({
    mode,
    layout,
    review,
    pngBlob,
    pngUrl,
    statusMessage,
    onStatusChange,
    onClose
}: RecapSharePanelProps) {
    const [message, setMessage] = useState(() => buildDefaultShareMessage(review));
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const actions = useShareActions({
        review,
        layout,
        pngBlob,
        pngUrl,
        message,
        textareaRef,
        onStatusChange
    });

    useEffect(() => {
        setMessage(buildDefaultShareMessage(review));
    }, [review]);

    return (
        <>
            {mode === 'share' ? (
                <>
                    <label htmlFor="card-share-message">Your message</label>
                    <textarea
                        ref={textareaRef}
                        id="card-share-message"
                        rows={5}
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                    />
                </>
            ) : null}

            <div className="card-share-actions">
                {mode === 'share' ? (
                    <>
                        <button type="button" data-copy onClick={actions.onCopyMessage}>
                            Copy message
                        </button>
                        <button
                            type="button"
                            data-copy-image
                            disabled={!pngBlob}
                            onClick={actions.onCopyImage}
                        >
                            Copy image
                        </button>
                    </>
                ) : null}
                <button type="button" data-download disabled={!pngUrl} onClick={actions.onDownload}>
                    Download card
                </button>
                <button
                    type="button"
                    data-export-json
                    onClick={() => {
                        downloadReviewJson(review);
                        onStatusChange('JSON review exported.');
                    }}
                >
                    Export JSON
                </button>
                {mode === 'share' && actions.canNativeShare ? (
                    <button type="button" data-native onClick={actions.onNativeShare}>
                        Share card…
                    </button>
                ) : null}
            </div>

            {mode === 'share' ? <ShareSocialLinks message={message} /> : null}
            <p data-status role="status">
                {statusMessage}
            </p>
            <button type="button" data-close onClick={onClose}>
                Close
            </button>
        </>
    );
}
