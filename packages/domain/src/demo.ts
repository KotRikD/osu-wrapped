import type { GameMode } from '@osu-wrapped/contracts';
import { cloneData, tryParseUrl } from './runtime-helpers.js';

export interface DemoModeSnapshot<TGlobal = Record<string, unknown>> {
    user?: { avatar?: string | null; [key: string]: unknown };
    globalStats?: TGlobal;
    [key: string]: unknown;
}

export interface DemoSnapshotBundle {
    snapshotAt?: string;
    modes: Partial<Record<GameMode, DemoModeSnapshot>> & { osu: DemoModeSnapshot };
}

export interface DemoImageManifest {
    assets: Record<string, string>;
    artists?: Record<string, string>;
}

export interface DemoAudioManifest {
    assets: Record<string, string>;
}

export interface PreviewAudioPlayer {
    preload: string;
    currentTime: number;
    load(): void;
    pause(): void;
    removeAttribute(name: string): void;
}

const VALID_BEATMAP_COVER_PATH_RE = /^\/beatmaps\/[1-9]\d*\/covers\/[^/]+\.(?:jpg|jpeg|png|webp)$/i;
const VALID_BEATMAP_COVER_2X_PATH_RE = /^\/beatmaps\/[1-9]\d*\/covers\/cover@2x\.(?:jpg|jpeg|png)$/;
const VALID_DEMO_IMAGE_PATH_RE = /^\/(?:osu-wrapped\/)?images\/demo\/[a-z0-9.-]+$/;

/** Clone a mode review from a demo snapshot bundle and strip the user avatar. */
export function demo<TSnapshot extends DemoSnapshotBundle>(
    snapshot: TSnapshot,
    mode: GameMode = 'osu'
): Omit<DemoModeSnapshot, 'user'> & { user: Record<string, unknown> } {
    const source = snapshot.modes[mode] || snapshot.modes.osu;
    const data = cloneData(source);
    if (data.user && typeof data.user === 'object') {
        delete data.user.avatar;
    }
    return data as Omit<DemoModeSnapshot, 'user'> & { user: Record<string, unknown> };
}

/** Clone the global stats payload for a mode from a demo snapshot bundle. */
export function demoGlobal<TSnapshot extends DemoSnapshotBundle>(
    snapshot: TSnapshot,
    mode: GameMode = 'osu'
): unknown {
    const source = snapshot.modes[mode] || snapshot.modes.osu;
    return cloneData(source.globalStats);
}

/** Resolve a remote or API-proxied image URL against a bundled demo image manifest. */
export function demoAsset(value: string, manifest: DemoImageManifest): string;
export function demoAsset<T>(value: T, manifest: DemoImageManifest): T;
export function demoAsset(value: unknown, manifest: DemoImageManifest): unknown {
    if (typeof value !== 'string') {
        return value;
    }
    const normalized = value.replaceAll('&amp;', '&');
    const direct = manifest.assets[normalized];
    if (direct) {
        return direct;
    }
    const url = tryParseUrl(normalized, 'https://demo.invalid');
    if (url && url.origin === 'https://demo.invalid') {
        const path = url.pathname.replace('/api/osu-wrapped/', '/api/');
        let source: string | null = null;
        if (path === '/api/cover') {
            source = url.searchParams.get('url');
        } else if (path === '/api/avatar') {
            source = 'https://a.ppy.sh/' + url.searchParams.get('id');
        } else if (path === '/api/medal-image') {
            source = 'https://assets.ppy.sh/medals/web/' + url.searchParams.get('file');
        }
        if (source && manifest.assets[source]) {
            return manifest.assets[source];
        }
    }
    return value;
}

/** Rewrite remote osu! asset and proxy URLs inside markup using a demo image manifest. */
export function demoMarkup(markup: string, manifest: DemoImageManifest, enabled = true): string {
    return enabled
        ? markup.replace(
              /(?:https:\/\/(?:assets\.ppy\.sh|a\.ppy\.sh)\/[^\s"'<>()[\]]+|\/api(?:\/osu-wrapped)?\/(?:cover|avatar|medal-image)\?[^\s"'<>()[\]]+)/g,
              (value) => demoAsset(value, manifest)
          )
        : markup;
}

/** Resolve frozen demo artist portrait URLs safely (only explicit demo records). */
export function demoArtistAsset(
    artist:
        | { name?: string | null; demoImage?: string | null; cover?: string | null }
        | null
        | undefined,
    manifest: DemoImageManifest
): string {
    const frozen =
        artist?.name && manifest.artists && Object.hasOwn(manifest.artists, artist.name)
            ? manifest.artists[artist.name]
            : demoAsset(artist?.demoImage || artist?.cover || '', manifest);
    if (typeof frozen !== 'string') {
        return '';
    }
    if (VALID_DEMO_IMAGE_PATH_RE.test(frozen)) {
        return frozen;
    }
    const url = tryParseUrl(frozen);
    return url &&
        url.protocol === 'https:' &&
        ['assets.ppy.sh', 'osu.ppy.sh'].includes(url.hostname) &&
        !url.username &&
        !url.password
        ? url.href
        : '';
}

/** Resolve a bundled demo audio file path for a frozen preview URL. */
export function demoAudio(value: unknown, manifest: DemoAudioManifest): string | null {
    return typeof value === 'string' && Object.hasOwn(manifest.assets, value)
        ? manifest.assets[value]
        : null;
}

/** Return a validated saved beatmap cover path from the demo manifest when available. */
export function savedBeatmapCover(value: string, manifest?: DemoImageManifest): string;
export function savedBeatmapCover<T>(value: T, manifest?: DemoImageManifest): T;
export function savedBeatmapCover(value: unknown, manifest?: DemoImageManifest): unknown {
    if (typeof value !== 'string' || !manifest) {
        return value;
    }
    const url = tryParseUrl(value);
    if (
        !url ||
        url.origin !== 'https://assets.ppy.sh' ||
        url.username ||
        url.password ||
        !VALID_BEATMAP_COVER_PATH_RE.test(url.pathname)
    ) {
        return value;
    }
    const saved = manifest.assets[value];
    return saved && !saved.endsWith('/unavailable.svg') ? saved : value;
}

/** Downsize a validated osu! cover@2x URL to cover when not already saved in manifest. */
export function beatmapThumbnail(value: string, manifest?: DemoImageManifest): string;
export function beatmapThumbnail<T>(value: T, manifest?: DemoImageManifest): T;
export function beatmapThumbnail(value: unknown, manifest?: DemoImageManifest): unknown {
    const saved = savedBeatmapCover(value, manifest);
    if (saved !== value || typeof value !== 'string') {
        return saved;
    }
    const url = tryParseUrl(value);
    if (
        url &&
        url.origin === 'https://assets.ppy.sh' &&
        !url.username &&
        !url.password &&
        VALID_BEATMAP_COVER_2X_PATH_RE.test(url.pathname)
    ) {
        return url.href.replace('cover@2x.', 'cover.');
    }
    return value;
}

/** Validate an artist fallback cover URL against allowed osu! HTTPS origins. */
export function artistCover(value: unknown, manifest?: DemoImageManifest): string {
    if (typeof value !== 'string') {
        return '';
    }
    const url = tryParseUrl(value);
    return url &&
        url.protocol === 'https:' &&
        ['assets.ppy.sh', 'osu.ppy.sh'].includes(url.hostname) &&
        !url.username &&
        !url.password
        ? savedBeatmapCover(url.href, manifest)
        : '';
}

/** Preload unique demo preview audio streams and reuse/dispose them cleanly. */
export function createDemoPreviewPool<T extends PreviewAudioPlayer = PreviewAudioPlayer>(
    slides: ReadonlyArray<{ preview?: string | null }>,
    makeAudio: (source: string) => T
): { get(source: string | null | undefined): T | undefined; dispose(): void } {
    const players = new Map<string, T>();
    for (const source of new Set(
        slides.map((slide) => slide.preview).filter((s): s is string => Boolean(s))
    )) {
        const audio = makeAudio(source);
        audio.preload = 'auto';
        audio.load();
        players.set(source, audio);
    }
    return {
        get(source) {
            if (!source) {
                return undefined;
            }
            const audio = players.get(source);
            if (audio) {
                audio.currentTime = 0;
            }
            return audio;
        },
        dispose() {
            for (const audio of players.values()) {
                audio.pause();
                audio.removeAttribute('src');
                audio.load();
            }
            players.clear();
        }
    };
}
