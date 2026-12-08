export interface SlideImagePoolOptions {
    ImageImpl?: typeof Image;
    timeout?: number;
    concurrency?: number;
}

export interface SlideImagePool {
    prepare(index: number): void;
    dispose(): void;
}

interface PoolEntry {
    src: string;
    image?: HTMLImageElement;
    timer?: ReturnType<typeof setTimeout>;
    stop?: (() => void) | null;
}

function loadPoolImage(
    entry: PoolEntry,
    ImageImpl: typeof Image,
    timeout: number,
    onDone: () => void
): void {
    const image = new ImageImpl();
    entry.image = image;
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    let settled = false;
    const done = () => {
        if (settled) return;
        settled = true;
        if (entry.timer !== undefined) clearTimeout(entry.timer);
        image.onload = null;
        image.onerror = null;
        entry.stop = null;
        onDone();
    };
    entry.stop = done;
    entry.timer = setTimeout(done, timeout);
    image.onload = () => {
        if (typeof image.decode === 'function') {
            Promise.resolve()
                .then(() => image.decode())
                .catch(() => undefined)
                .then(done);
        } else {
            done();
        }
    };
    image.onerror = done;
    image.src = entry.src;
}

/** Preload and decode images for the current and nearby slides with bounded concurrency. */
export function createSlideImagePool(
    sources: ReadonlyArray<ReadonlyArray<string>>,
    options: SlideImagePoolOptions = {}
): SlideImagePool {
    const ImageImpl = options.ImageImpl ?? globalThis.Image;
    const timeout = options.timeout ?? 6000;
    const concurrency = options.concurrency ?? 3;

    const entries = new Map<string, PoolEntry>();
    const queue: PoolEntry[] = [];
    let active = 0;
    let disposed = false;

    function pump() {
        while (!disposed && active < concurrency && queue.length > 0) {
            const entry = queue.shift();
            if (!entry || !ImageImpl) continue;
            active++;
            loadPoolImage(entry, ImageImpl, timeout, () => {
                active--;
                pump();
            });
        }
    }

    return {
        prepare(index) {
            if (disposed) return;
            const nearby = [index, index + 1, index + 2, index + 3, index - 1];
            for (const i of nearby) {
                for (const src of sources[i] ?? []) {
                    if (!src || entries.has(src)) continue;
                    const entry: PoolEntry = { src };
                    entries.set(src, entry);
                    queue.push(entry);
                }
            }
            pump();
        },
        dispose() {
            disposed = true;
            queue.length = 0;
            for (const entry of entries.values()) {
                entry.stop?.();
            }
            entries.clear();
        }
    };
}

export interface SecretPlaybackOptions {
    isPaused(): boolean;
    pause(): void;
    resume(): void;
    isOpen(): boolean;
}

export interface SecretPlaybackHandle {
    readonly active: boolean;
    start(): void;
    finish(): void;
}

/** Preserve slideshow pause state across a foreground `secret()` easter-egg playback. */
export function createSecretPlayback(options: SecretPlaybackOptions): SecretPlaybackHandle {
    let active = false;
    let shouldResume = false;

    return {
        get active() {
            return active;
        },
        start() {
            if (active || !options.isOpen()) return;
            active = true;
            shouldResume = !options.isPaused();
            if (shouldResume) options.pause();
        },
        finish() {
            if (!active) return;
            active = false;
            const restore = shouldResume;
            shouldResume = false;
            if (restore && options.isOpen() && options.isPaused()) {
                options.resume();
            }
        }
    };
}
