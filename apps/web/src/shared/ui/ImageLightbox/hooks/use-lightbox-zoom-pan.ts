'use client';

import {
    type MouseEvent,
    type PointerEvent,
    type KeyboardEvent as ReactKeyboardEvent,
    type RefObject,
    type WheelEvent,
    useCallback,
    useEffect,
    useRef,
    useState
} from 'react';

interface Point {
    x: number;
    y: number;
}

interface Size {
    width: number;
    height: number;
}

function summarizeGesture(
    pointers: Map<number, Point>
): { x: number; y: number; d: number } | null {
    const points = [...pointers.values()];
    if (points.length > 1) {
        const a = points[0]!;
        const b = points[1]!;
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
    }
    if (points.length === 1) {
        return { x: points[0]!.x, y: points[0]!.y, d: 0 };
    }
    return null;
}

function updateZoomScroll(opts: {
    viewport: HTMLDivElement;
    image: HTMLImageElement;
    baseSize: Size;
    oldZoom: number;
    nextZoom: number;
    focusX: number;
    focusY: number;
}): void {
    const { viewport, image, baseSize, oldZoom, nextZoom, focusX, focusY } = opts;
    const oldW = baseSize.width * oldZoom;
    const oldH = baseSize.height * oldZoom;
    const px =
        (viewport.scrollLeft + focusX - Math.max(0, (viewport.clientWidth - oldW) / 2)) / oldW;
    const py =
        (viewport.scrollTop + focusY - Math.max(0, (viewport.clientHeight - oldH) / 2)) / oldH;
    const nextW = baseSize.width * nextZoom;
    const nextH = baseSize.height * nextZoom;
    image.style.width = `${nextW}px`;
    image.style.height = `${nextH}px`;
    viewport.scrollLeft = px * nextW + Math.max(0, (viewport.clientWidth - nextW) / 2) - focusX;
    viewport.scrollTop = py * nextH + Math.max(0, (viewport.clientHeight - nextH) / 2) - focusY;
}

function buildPanHandlers(opts: {
    viewportRef: RefObject<HTMLDivElement | null>;
    zoom: number;
    applyZoom: (targetZoom: number, focusX?: number, focusY?: number) => void;
    pointersRef: RefObject<Map<number, Point>>;
    prevGestureRef: RefObject<{ x: number; y: number; d: number } | null>;
}) {
    const { viewportRef, zoom, applyZoom, pointersRef, prevGestureRef } = opts;
    return {
        onWheel: (event: WheelEvent<HTMLDivElement>) => {
            event.preventDefault();
            const rect = event.currentTarget.getBoundingClientRect();
            applyZoom(
                zoom * Math.exp(-event.deltaY * 0.002),
                event.clientX - rect.left,
                event.clientY - rect.top
            );
        },
        onDoubleClick: (event: MouseEvent<HTMLDivElement>) => {
            const rect = event.currentTarget.getBoundingClientRect();
            applyZoom(zoom > 1 ? 1 : 2, event.clientX - rect.left, event.clientY - rect.top);
        },
        onKeyDown: (event: ReactKeyboardEvent<HTMLDialogElement>) => {
            if (['+', '=', '-', '0'].includes(event.key)) {
                event.preventDefault();
                event.stopPropagation();
                if (event.key === '0') applyZoom(1);
                else if (event.key === '-') applyZoom(zoom / 1.25);
                else applyZoom(zoom * 1.25);
            } else if (event.key !== 'Escape') {
                event.stopPropagation();
            }
        },
        onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            prevGestureRef.current = summarizeGesture(pointersRef.current);
        },
        onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
            if (!pointersRef.current.has(event.pointerId)) return;
            pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            const current = summarizeGesture(pointersRef.current);
            const prev = prevGestureRef.current;
            const viewport = viewportRef.current;
            if (current && prev && viewport) {
                if (current.d && prev.d) {
                    const rect = viewport.getBoundingClientRect();
                    applyZoom(
                        (zoom * current.d) / prev.d,
                        current.x - rect.left,
                        current.y - rect.top
                    );
                }
                viewport.scrollLeft -= current.x - prev.x;
                viewport.scrollTop -= current.y - prev.y;
            }
            prevGestureRef.current = current;
        },
        releasePointer: (event: PointerEvent<HTMLDivElement>) => {
            pointersRef.current.delete(event.pointerId);
            prevGestureRef.current = summarizeGesture(pointersRef.current);
        }
    };
}

export function useLightboxZoomPan(opts: {
    open: boolean;
    source: string | null;
    viewportRef: RefObject<HTMLDivElement | null>;
    imageRef: RefObject<HTMLImageElement | null>;
}) {
    const { open, source, viewportRef, imageRef } = opts;
    const [zoom, setZoom] = useState(1);
    const [baseSize, setBaseSize] = useState<Size>({ width: 0, height: 0 });
    const [viewportSize, setViewportSize] = useState<Size>({ width: 0, height: 0 });
    const fittedRef = useRef<Size>({ width: 0, height: 0 });
    const pointersRef = useRef(new Map<number, Point>());
    const prevGestureRef = useRef<{ x: number; y: number; d: number } | null>(null);

    const applyZoom = useCallback(
        (targetZoom: number, focusX?: number, focusY?: number) => {
            const viewport = viewportRef.current;
            const image = imageRef.current;
            const clamped = Math.max(1, Math.min(5, targetZoom));
            setZoom(clamped);
            if (!viewport || !image || !baseSize.width) return;
            updateZoomScroll({
                viewport,
                image,
                baseSize,
                oldZoom: zoom,
                nextZoom: clamped,
                focusX: focusX ?? viewport.clientWidth / 2,
                focusY: focusY ?? viewport.clientHeight / 2
            });
        },
        [baseSize, imageRef, viewportRef, zoom]
    );

    const fitImage = useCallback(() => {
        const viewport = viewportRef.current;
        const image = imageRef.current;
        if (!viewport || !image || !image.naturalWidth) return;
        const rect = viewport.getBoundingClientRect();
        if (
            rect.width === fittedRef.current.width &&
            rect.height === fittedRef.current.height &&
            baseSize.width > 0
        ) {
            return;
        }
        fittedRef.current = { width: rect.width, height: rect.height };
        setViewportSize({ width: viewport.clientWidth, height: viewport.clientHeight });
        const scale = Math.min(
            viewport.clientWidth / image.naturalWidth,
            viewport.clientHeight / image.naturalHeight
        );
        const nextBase = {
            width: image.naturalWidth * scale,
            height: image.naturalHeight * scale
        };
        setBaseSize(nextBase);
        image.style.width = `${nextBase.width * zoom}px`;
        image.style.height = `${nextBase.height * zoom}px`;
    }, [baseSize.width, imageRef, viewportRef, zoom]);

    useEffect(() => {
        if (!open || !source) return;
        setZoom(1);
        fittedRef.current = { width: 0, height: 0 };
        setBaseSize({ width: 0, height: 0 });
        setViewportSize({ width: 0, height: 0 });
    }, [open, source]);

    useEffect(() => {
        if (!open) return;
        const viewport = viewportRef.current;
        if (!viewport || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(fitImage);
        observer.observe(viewport, { box: 'border-box' });
        return () => observer.disconnect();
    }, [fitImage, open, viewportRef]);

    return {
        zoom,
        baseSize,
        viewportSize,
        applyZoom,
        fitImage,
        ...buildPanHandlers({ viewportRef, zoom, applyZoom, pointersRef, prevGestureRef })
    };
}
