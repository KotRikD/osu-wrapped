import type { RecapLayout } from '@/shared/config';
import type { WrappedReview } from '@osu-wrapped/contracts';

export const DEFAULT_SHARE_ORIGIN = 'https://wrapped.kotworks.cyou';

/** Resolve a valid HTTP/HTTPS origin for share links, defaulting to the production domain. */
export function resolveShareOrigin(origin?: string | null): string {
    const raw =
        origin ?? (typeof window !== 'undefined' && window.location ? window.location.origin : '');
    if (raw) {
        try {
            const parsed = new URL(raw);
            if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                return parsed.origin;
            }
        } catch {
            // Fall through to canonical domain
        }
    }
    return DEFAULT_SHARE_ORIGIN;
}

/** Build the default prefilled social share text for a Wrapped review. */
export function buildDefaultShareMessage(
    review: Pick<WrappedReview, 'year'>,
    origin?: string | null
): string {
    return `My ${review.year} osu! Wrapped is here! My year in rhythm, one beat at a time.\n\nGet yours now at: ${resolveShareOrigin(origin)}`;
}

/** Build a Twitter/X web intent URL containing the user's share message. */
export function buildTwitterShareUrl(message: string): string {
    const target = new URL('https://twitter.com/intent/tweet');
    target.searchParams.set('text', message);
    return target.href;
}

/** Build a Bluesky compose intent URL containing the user's share message. */
export function buildBlueskyShareUrl(message: string): string {
    const target = new URL('https://bsky.app/intent/compose');
    target.searchParams.set('text', message);
    return target.href;
}

/** Build the PNG download filename for a portrait or landscape recap card. */
export function buildRecapFilename(
    review: Pick<WrappedReview, 'year' | 'mode'>,
    layout: RecapLayout
): string {
    return `osu-wrapped-${review.year}-${layout}.png`;
}

/** Build the JSON export filename for a Wrapped review. */
export function buildReviewJsonFilename(review: Pick<WrappedReview, 'year' | 'mode'>): string {
    return `osu-wrapped-${review.year}-${review.mode}.json`;
}

/** Trigger a client download for any generated Blob without leaking object URLs. */
export function downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Export the active Wrapped review as a formatted JSON file. */
export function downloadReviewJson(review: WrappedReview): void {
    const json = JSON.stringify(review, null, 2);
    downloadBlob(new Blob([json], { type: 'application/json' }), buildReviewJsonFilename(review));
}

/** Copy plain text via the Async Clipboard API, returning false when unavailable or denied. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        return false;
    }
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
}

/** Copy a PNG Blob via ClipboardItem when supported by the browser. */
export async function copyPngToClipboard(blob: Blob): Promise<'copied' | 'unsupported' | 'failed'> {
    if (
        typeof navigator === 'undefined' ||
        !navigator.clipboard?.write ||
        typeof ClipboardItem === 'undefined'
    ) {
        return 'unsupported';
    }
    try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        return 'copied';
    } catch {
        return 'failed';
    }
}
