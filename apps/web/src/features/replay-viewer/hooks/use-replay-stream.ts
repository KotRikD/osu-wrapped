'use client';

import { apiClient } from '@/shared/api';
import { type RefObject, useEffect, useState } from 'react';
import type { GameMode } from '@osu-wrapped/contracts';

export const REPLAY_VIEWER_ORIGIN = 'https://www.replayviewer.com';
const REPLAY_TIMEOUT_MS = 45_000;

export interface ReplayTarget {
    scoreId: number;
    title: string;
    globalMode?: GameMode;
}

/** Stream replay bytes from the BFF and transfer them cleanly into the ReplayViewer iframe. */
export function useReplayStream(
    target: ReplayTarget | null,
    frameRef: RefObject<HTMLIFrameElement | null>
): string {
    const [status, setStatus] = useState('Downloading replay…');

    useEffect(() => {
        if (!target) return;
        setStatus('Downloading replay…');

        const controller = new AbortController();
        let ready = false;
        let bytes: ArrayBuffer | null = null;
        let sent = false;
        let active = true;

        const sendReplay = () => {
            if (!ready || !bytes || sent || !frameRef.current?.contentWindow) return;
            sent = true;
            setStatus('Processing replay in ReplayViewer…');
            frameRef.current.contentWindow.postMessage(
                { type: 'replayviewer:load', osr: bytes, skin: 'YUGEN' },
                REPLAY_VIEWER_ORIGIN,
                [bytes]
            );
            bytes = null;
        };

        const deadline = setTimeout(() => {
            controller.abort();
            if (active) setStatus('The replay viewer timed out. Close the panel and try again.');
        }, REPLAY_TIMEOUT_MS);

        const onMessage = (event: MessageEvent) => {
            if (
                event.origin !== REPLAY_VIEWER_ORIGIN ||
                event.source !== frameRef.current?.contentWindow
            ) {
                return;
            }
            const msg = event.data as { type?: unknown; message?: unknown } | null;
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'replayviewer:ready') {
                ready = true;
                sendReplay();
            } else if (msg.type === 'replayviewer:loaded') {
                clearTimeout(deadline);
                if (active) setStatus('Replay ready. Use the viewer controls to play.');
            } else if (msg.type === 'replayviewer:error') {
                clearTimeout(deadline);
                if (active) {
                    const detail = String(msg.message ?? 'Unknown error').slice(0, 240);
                    setStatus(`ReplayViewer could not load this replay: ${detail}`);
                }
            }
        };

        window.addEventListener('message', onMessage);
        const endpoint = target.globalMode ? 'global-replay' : 'replay';
        apiClient
            .fetchReplayBytes(endpoint, target.scoreId, target.globalMode, controller.signal)
            .then((buffer) => {
                if (!active) return;
                bytes = buffer;
                setStatus('Waiting for ReplayViewer…');
                sendReplay();
            })
            .catch((error: unknown) => {
                if (!active) return;
                clearTimeout(deadline);
                if (error instanceof Error && error.name === 'AbortError') {
                    setStatus('Replay loading timed out. Please try again.');
                    return;
                }
                setStatus(error instanceof Error ? error.message : 'Replay unavailable.');
            });

        const frame = frameRef.current;
        return () => {
            active = false;
            controller.abort();
            clearTimeout(deadline);
            window.removeEventListener('message', onMessage);
            if (frame) frame.src = 'about:blank';
        };
    }, [frameRef, target]);

    return status;
}
