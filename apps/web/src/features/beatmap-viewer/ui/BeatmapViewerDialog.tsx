'use client';

import { ExternalArrowIcon, ModalDialog } from '@/shared/ui';
import { useEffect, useRef } from 'react';

export interface BeatmapViewerTarget {
    beatmapId: number;
    title: string;
}

export interface BeatmapViewerDialogProps {
    target: BeatmapViewerTarget | null;
    onClose: () => void;
}

/** Modal dialog embedding JoSu! Beatmap Viewer for a selected beatmap difficulty. */
export function BeatmapViewerDialog({ target, onClose }: BeatmapViewerDialogProps) {
    const frameRef = useRef<HTMLIFrameElement | null>(null);
    const source = target ? `https://preview.tryz.id.vn/?b=${target.beatmapId}` : '';

    useEffect(() => {
        const frame = frameRef.current;
        return () => {
            if (frame) {
                frame.src = 'about:blank';
            }
        };
    }, [target]);

    return (
        <ModalDialog
            open={target !== null}
            onClose={onClose}
            title={target ? `Watch beatmap: ${target.title}` : 'Watch beatmap'}
            className="beatmap-viewer-dialog"
            closeAriaLabel="Close beatmap viewer"
        >
            {target ? (
                <>
                    <p className="replay-note">
                        Previewing the most-played difficulty in the selected gamemode. Powered by
                        JoSu! Beatmap Viewer.
                    </p>
                    <a
                        className="replay-score-link"
                        href={source}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <span>Open viewer in a new tab</span>
                        <ExternalArrowIcon size={13} />
                    </a>
                    <iframe
                        ref={frameRef}
                        src={source}
                        title={`Beatmap preview: ${target.title}`}
                        referrerPolicy="no-referrer"
                        sandbox="allow-scripts allow-same-origin allow-pointer-lock"
                        allow="autoplay; fullscreen"
                        allowFullScreen
                    />
                </>
            ) : null}
        </ModalDialog>
    );
}
