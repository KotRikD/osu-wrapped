export interface LoadSafeImageOptions {
    fallbackSrc?: string;
    timeoutMs?: number;
    ImageImpl?: typeof Image;
}

function isSafeCanvasImageUrl(src: string): boolean {
    if (!src) return false;
    if (src.startsWith('/') && !src.startsWith('//')) return true;
    try {
        const parsed = new URL(src);
        return parsed.protocol === 'https:';
    } catch {
        return false;
    }
}

function loadSingleImage(
    src: string,
    timeoutMs: number,
    ImageImpl: typeof Image
): Promise<HTMLImageElement | null> {
    if (!isSafeCanvasImageUrl(src)) return Promise.resolve(null);
    return new Promise((resolve) => {
        const img = new ImageImpl();
        let settled = false;
        const finish = (result: HTMLImageElement | null) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            img.onload = null;
            img.onerror = null;
            resolve(result);
        };
        const timer = setTimeout(() => {
            img.src = '';
            finish(null);
        }, timeoutMs);

        img.referrerPolicy = 'no-referrer';
        if (!src.startsWith('/')) {
            img.crossOrigin = 'anonymous';
        }
        img.onload = () => finish(img);
        img.onerror = () => finish(null);
        img.src = src;
    });
}

/** Load an image safely for Canvas 2D without tainting, trying an optional fallback URL. */
export async function loadSafeImage(
    src: string | null | undefined,
    options: LoadSafeImageOptions = {}
): Promise<HTMLImageElement | null> {
    const ImageImpl = options.ImageImpl ?? globalThis.Image;
    const timeoutMs = options.timeoutMs ?? 12_000;
    if (!ImageImpl) return null;

    if (src) {
        const loaded = await loadSingleImage(src, timeoutMs, ImageImpl);
        if (loaded) return loaded;
    }
    if (options.fallbackSrc && options.fallbackSrc !== src) {
        return loadSingleImage(options.fallbackSrc, timeoutMs, ImageImpl);
    }
    return null;
}

/** Encode a rendered Canvas into a PNG Blob. */
export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
    return new Promise((resolve, reject) => {
        try {
            canvas.toBlob(
                (blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))),
                'image/png'
            );
        } catch (error) {
            reject(error instanceof Error ? error : new Error('PNG export failed'));
        }
    });
}
