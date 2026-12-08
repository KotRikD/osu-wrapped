export type StorageReader = Pick<Storage, 'getItem'>;
export type StorageWriter = Pick<Storage, 'setItem'>;

const AUDIO_MUTED_KEY = 'osu-wrapped:audio:muted';
const AUDIO_VOLUME_KEY = 'osu-wrapped:audio:volume';
const seenExperiences = new Set<string>();

function resolveBrowserStorage(): Storage | null {
    if (typeof window === 'undefined') {
        return null;
    }
    try {
        return window.localStorage;
    } catch {
        return null;
    }
}

/** Build the per-user, per-year localStorage key tracking first-run experience playback. */
export function experienceStorageKey(year: number, userId: number): string {
    return `osu-wrapped:experience:${year}:${userId}`;
}

/** Safely read a key from Web Storage without throwing during SSR or restricted contexts. */
export function safeReadStorage(key: string, storage?: StorageReader | null): string | null {
    const target = storage === undefined ? resolveBrowserStorage() : storage;
    if (!target) {
        return null;
    }
    try {
        return target.getItem(key);
    } catch {
        return null;
    }
}

/** Safely write a key to Web Storage without throwing during SSR or quota failures. */
export function safeWriteStorage(
    key: string,
    value: string,
    storage?: StorageWriter | null
): boolean {
    const target = storage === undefined ? resolveBrowserStorage() : storage;
    if (!target) {
        return false;
    }
    try {
        target.setItem(key, value);
        return true;
    } catch {
        return false;
    }
}

/** Return true if the user has already auto-played the 29-slide experience for this year. */
export function hasSeenExperience(
    data: { year: number; user: { id: number }; demo?: boolean },
    storage?: StorageReader | null
): boolean {
    if (data.demo) {
        return false;
    }
    const key = experienceStorageKey(data.year, data.user.id);
    return seenExperiences.has(key) || safeReadStorage(key, storage) !== null;
}

/** Record that the user has seen the 29-slide experience for this year. */
export function markExperienceSeen(
    data: { year: number; user: { id: number }; demo?: boolean },
    storage?: StorageWriter | null
): void {
    if (data.demo) {
        return;
    }
    const key = experienceStorageKey(data.year, data.user.id);
    seenExperiences.add(key);
    safeWriteStorage(key, 'seen', storage);
}

/** Read persisted slideshow mute preference (`false` by default). */
export function getStoredAudioMuted(storage?: StorageReader | null): boolean {
    return safeReadStorage(AUDIO_MUTED_KEY, storage) === '1';
}

/** Persist slideshow mute preference. */
export function setStoredAudioMuted(muted: boolean, storage?: StorageWriter | null): void {
    safeWriteStorage(AUDIO_MUTED_KEY, muted ? '1' : '0', storage);
}

/** Read persisted slideshow volume percentage (`0..100`, defaulting to `100`). */
export function getStoredAudioVolume(storage?: StorageReader | null): number {
    const raw = safeReadStorage(AUDIO_VOLUME_KEY, storage);
    if (raw === null) {
        return 100;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.min(100, Math.max(0, Math.round(parsed))) : 100;
}

/** Persist slideshow volume percentage (`0..100`). */
export function setStoredAudioVolume(volume: number, storage?: StorageWriter | null): void {
    const clamped = Number.isFinite(volume) ? Math.min(100, Math.max(0, Math.round(volume))) : 100;
    safeWriteStorage(AUDIO_VOLUME_KEY, String(clamped), storage);
}
