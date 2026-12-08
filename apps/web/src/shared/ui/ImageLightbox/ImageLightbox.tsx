'use client';

import { useDialogSession } from '@/shared/lib';
import { useRef } from 'react';
import { useLightboxZoomPan } from './hooks/use-lightbox-zoom-pan';
import { LightboxToolbar } from './parts/LightboxToolbar';

export interface ImageLightboxProps {
    open: boolean;
    source: string | null;
    alt?: string;
    onClose: () => void;
}

/** Full-screen zoomable lightbox for inspecting high-resolution PNG recap cards. */
export function ImageLightbox({ open, source, alt = 'Recap card', onClose }: ImageLightboxProps) {
    const dialogRef = useRef<HTMLDialogElement | null>(null);
    const viewportRef = useRef<HTMLDivElement | null>(null);
    const imageRef = useRef<HTMLImageElement | null>(null);
    const closeBtnRef = useRef<HTMLButtonElement | null>(null);

    const active = Boolean(open && source);
    const pan = useLightboxZoomPan({ open: active, source, viewportRef, imageRef });
    const { dialogProps } = useDialogSession({
        open: active,
        dialogRef,
        onClose,
        initialFocusRef: closeBtnRef
    });

    const canvasW = Math.max(pan.viewportSize.width, pan.baseSize.width * pan.zoom);
    const canvasH = Math.max(pan.viewportSize.height, pan.baseSize.height * pan.zoom);

    return (
        <dialog
            ref={dialogRef}
            className="recap-image-viewer"
            aria-label="Expanded recap card"
            onKeyDown={pan.onKeyDown}
            {...dialogProps}
        >
            {active && source ? (
                <>
                    <LightboxToolbar
                        zoom={pan.zoom}
                        closeBtnRef={closeBtnRef}
                        onZoomOut={() => pan.applyZoom(pan.zoom / 1.25)}
                        onZoomFit={() => pan.applyZoom(1)}
                        onZoomIn={() => pan.applyZoom(pan.zoom * 1.25)}
                        onClose={onClose}
                    />
                    <div
                        ref={viewportRef}
                        className={`recap-zoom-viewport${pan.zoom > 1 ? ' is-zoomed' : ''}`}
                        tabIndex={0}
                        aria-label="Recap card. Use plus and minus to zoom, or drag to move."
                        onWheel={pan.onWheel}
                        onDoubleClick={pan.onDoubleClick}
                        onPointerDown={pan.onPointerDown}
                        onPointerMove={pan.onPointerMove}
                        onPointerUp={pan.releasePointer}
                        onPointerCancel={pan.releasePointer}
                        onLostPointerCapture={pan.releasePointer}
                    >
                        <div
                            className="recap-zoom-canvas"
                            style={
                                pan.baseSize.width > 0
                                    ? { width: `${canvasW}px`, height: `${canvasH}px` }
                                    : undefined
                            }
                        >
                            <img
                                ref={imageRef}
                                src={source}
                                alt={alt}
                                draggable={false}
                                onLoad={pan.fitImage}
                            />
                        </div>
                    </div>
                </>
            ) : null}
        </dialog>
    );
}
