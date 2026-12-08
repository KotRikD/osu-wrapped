import type { RecapLayout } from '@/shared/config';
import { canvasToPngBlob } from '@/shared/lib';
import type { WrappedReview } from '@osu-wrapped/contracts';
import { renderLandscapeRecap } from '../lib/landscape/recap-landscape';
import { renderPortraitRecap } from '../lib/portrait/recap-portrait';
import type { RecapRenderOptions } from './recap-policy';

const recapBlobCache = new WeakMap<WrappedReview, Map<RecapLayout, Promise<Blob>>>();

/** Render either a portrait or landscape recap onto an offscreen canvas and return its PNG Blob. */
export async function createRecapBlob(
    review: WrappedReview,
    options: RecapRenderOptions & { layout?: RecapLayout } = {}
): Promise<Blob> {
    const canvas = document.createElement('canvas');
    if (options.layout === 'landscape') {
        await renderLandscapeRecap(canvas, review, options);
    } else {
        await renderPortraitRecap(canvas, review, options);
    }
    return canvasToPngBlob(canvas);
}

/**
 * Return a cached PNG Blob promise for `(review, layout)` shared across `WrappedSlideshow`
 * and `RecapModal`, evicting automatically if rendering fails or `review` is GC'd.
 */
export function getOrCreateRecapBlob(
    review: WrappedReview,
    layout: RecapLayout,
    renderer: (r: WrappedReview, opts: { layout: RecapLayout }) => Promise<Blob> = createRecapBlob
): Promise<Blob> {
    let byLayout = recapBlobCache.get(review);
    if (!byLayout) {
        byLayout = new Map<RecapLayout, Promise<Blob>>();
        recapBlobCache.set(review, byLayout);
    }
    let task = byLayout.get(layout);
    if (!task) {
        task = renderer(review, { layout }).catch((error) => {
            byLayout.delete(layout);
            throw error;
        });
        byLayout.set(layout, task);
    }
    return task;
}

/** Clear cached blobs for a specific review (primarily for testing). */
export function clearRecapBlobCache(review: WrappedReview): void {
    recapBlobCache.delete(review);
}
