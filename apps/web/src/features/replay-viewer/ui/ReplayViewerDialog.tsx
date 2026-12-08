'use client';

import { ExternalArrowIcon, ModalDialog } from '@/shared/ui';
import { useRef } from 'react';
import {
    REPLAY_VIEWER_ORIGIN,
    type ReplayTarget,
    useReplayStream
} from '../hooks/use-replay-stream';

export type { ReplayTarget };

export interface ReplayViewerDialogProps {
    target: ReplayTarget | null;
    onClose: () => void;
}

/** Modal dialog embedding ReplayViewer and streaming `/api/replay` or `/api/global-replay` bytes. */
export function ReplayViewerDialog({ target, onClose }: ReplayViewerDialogProps) {
    const frameRef = useRef<HTMLIFrameElement | null>(null);
    const status = useReplayStream(target, frameRef);

    const scoreUrl = target
        ? `https://osu.ppy.sh/scores/${encodeURIComponent(String(target.scoreId))}`
        : '';

    return (
        <ModalDialog
            open={target !== null}
            onClose={onClose}
            title={target ? `Watch replay: ${target.title}` : 'Watch replay'}
        >
            {target ? (
                <>
                    <p className="replay-note">
                        Powered by ReplayViewer. The selected replay file is shared with this
                        third-party viewer; your osu! login token stays on our server.
                        Lazer-specific mods may not be supported.
                    </p>
                    <p className="replay-status" role="status">
                        {status}
                    </p>
                    <a
                        className="replay-score-link"
                        href={scoreUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <span>Open original score</span>
                        <ExternalArrowIcon size={13} />
                    </a>
                    <iframe
                        ref={frameRef}
                        src={`${REPLAY_VIEWER_ORIGIN}/?embed`}
                        title={`ReplayViewer for ${target.title}`}
                        referrerPolicy="no-referrer"
                        sandbox="allow-scripts allow-same-origin allow-downloads allow-pointer-lock"
                        allow="autoplay; fullscreen"
                    />
                </>
            ) : null}
        </ModalDialog>
    );
}
