'use client';

import type { RefObject } from 'react';
import { CloseIcon } from '../../UiIcons';

export interface LightboxToolbarProps {
    zoom: number;
    closeBtnRef: RefObject<HTMLButtonElement | null>;
    onZoomOut: () => void;
    onZoomFit: () => void;
    onZoomIn: () => void;
    onClose: () => void;
}

export function LightboxToolbar({
    zoom,
    closeBtnRef,
    onZoomOut,
    onZoomFit,
    onZoomIn,
    onClose
}: LightboxToolbarProps) {
    return (
        <div className="recap-zoom-toolbar" role="group" aria-label="Recap zoom controls">
            <button type="button" aria-label="Zoom out" disabled={zoom <= 1} onClick={onZoomOut}>
                −
            </button>
            <button type="button" aria-label="Reset zoom to fit" onClick={onZoomFit}>
                {Math.round(zoom * 100)}% (Fit)
            </button>
            <button type="button" aria-label="Zoom in" disabled={zoom >= 5} onClick={onZoomIn}>
                +
            </button>
            <button
                ref={closeBtnRef}
                type="button"
                aria-label="Close expanded recap card"
                onClick={onClose}
            >
                <span>Close</span>
                <CloseIcon size={14} />
            </button>
        </div>
    );
}
