import type { Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type {
    GameMode,
    OsuScore,
    OsuUserProfile,
    OsuWrappedAttributes
} from '@osu-wrapped/contracts';
import type { OsuBeatmapsetCacheStatus } from '@osu-wrapped/db';

export const WRAPPED_GENERATION_QUEUE = 'wrapped-generation';
export const WRAP_SCHEMA_VERSION = '2026-v2';
export const DEFAULT_ATTR_CACHE_VERSION = 'v1';

export const BEATMAPSET_REDIS_TTL_SEC = 6 * 3600;
export const BEATMAPSET_PG_OK_MS = 7 * 24 * 3600 * 1000;
export const BEATMAPSET_PG_NOT_FOUND_MS = 6 * 3600 * 1000;
export const OWNERS_REDIS_TTL_SEC = 6 * 3600;
export const OWNERS_PG_TTL_MS = 14 * 24 * 3600 * 1000;
export const ATTR_REDIS_TTL_SEC = 12 * 3600;
export const ATTR_PG_TTL_MS = 30 * 24 * 3600 * 1000;
export const USER_CORE_REDIS_TTL_SEC = 5 * 60;
export const USER_MAPPING_REDIS_TTL_SEC = 15 * 60;
export const WRAP_RESULT_REDIS_TTL_SEC = 3600;
export const WRAP_PROGRESS_REDIS_TTL_SEC = 3600;
export const WRAP_DOWNGRADE_REDIS_TTL_SEC = 3600;
export const WRAP_AVG_DURATION_KEY = 'wrap:avg_duration_sec';
export const WRAP_AVG_DURATION_TTL_SEC = 24 * 3600;
export const NON_DIFFICULTY_MODS = new Set([
    'CL',
    'NM',
    'HD',
    'SD',
    'PF',
    'NF',
    'SO',
    'V2',
    'MR',
    'FI',
    'AT',
    'CN',
    'RX',
    'AP'
]);
export const OSEKAI_REDIS_TTL_SEC = 12 * 3600;
export const OSEKAI_MEDALS_CACHE_KEY = 'ext:osekai:medals';
export const OSEKAI_MEDALS_URL = 'https://osekai.net/medals/api/medals.php';

export interface CachedBeatmapset {
    beatmapsetId: number;
    status: OsuBeatmapsetCacheStatus;
    rankedDate: string | null;
    tagsByDifficulty: Record<string, string[]>;
}

export interface CachedBeatmapsetRankedDate {
    rankedDate: string | null;
}

export interface AttributeCacheKey {
    beatmapId: number;
    mode: GameMode;
    modsKey: string;
}

export interface CachedAttribute {
    unsupported: boolean;
    attributes: OsuWrappedAttributes | null;
}

export interface CachedUserCore {
    user: OsuUserProfile;
    best: OsuScore[];
}

export const formatAttributeLookupKey = (k: AttributeCacheKey): string =>
    `${k.beatmapId}:${k.mode}:${k.modsKey}`;
export const wrapJobId = (year: number, userId: number, mode: GameMode): string =>
    `wrap-${year}-${userId}-${mode}`;
export const wrapEventsChannel = (jobId: string): string => `wrap:events:${jobId}`;
export const wrapProgressKey = (jobId: string): string => `wrap:progress:${jobId}`;
export const wrapDowngradeKey = (jobId: string): string => `wrap:downgrade:${jobId}`;
export const beatmapsetCacheKey = (id: number): string => `osu:bms:${id}`;
export const beatmapsetRankedDateCacheKey = (id: number): string => `osu:bms_date:${id}`;
export const beatmapOwnersCacheKey = (id: number): string => `osu:bm_owners:${id}`;
export const beatmapAttrCacheKey = (
    v: string,
    id: number,
    mode: GameMode,
    modsKey: string
): string => `osu:bm_attr:${v}:${id}:${mode}:${modsKey}`;
export const userCoreCacheKey = (userId: number, mode: GameMode): string =>
    `osu:core:${userId}:${mode}`;
export const userMappingCacheKey = (userId: number): string => `osu:mapping:${userId}`;
export const wrappedReviewCacheKey = (year: number, userId: number, mode: GameMode): string =>
    `wrap:result:${year}:${userId}:${mode}`;

export const isPositiveInt = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

export function normalizeTagsPayload(raw: unknown): Record<string, string[]> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(raw)) {
        if (Array.isArray(v)) out[k] = v.filter((tag): tag is string => typeof tag === 'string');
    }
    return out;
}

export function throwIfAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
        throw signal.reason instanceof Error
            ? signal.reason
            : new DOMException('Aborted', 'AbortError');
    }
}

export async function runPooled<T>(
    items: ReadonlyArray<T>,
    concurrency: number,
    worker: (item: T) => Promise<void>,
    signal?: AbortSignal
): Promise<void> {
    if (!items.length) return;
    let cursor = 0;
    const width = Math.min(Math.max(1, concurrency), items.length);
    await Promise.all(
        Array.from({ length: width }, async () => {
            while (cursor < items.length) {
                throwIfAborted(signal);
                await worker(items[cursor++]!);
            }
        })
    );
}

const DISCONNECTED_REDIS_STATUSES = new Set(['close', 'end', 'reconnecting', 'connecting']);

export class ResilientRedisCache {
    private outageLogged = false;

    constructor(
        private readonly redis: Redis,
        private readonly logger: Logger
    ) {}

    private logOutageOnce(operation: string, err: unknown): void {
        if (this.outageLogged) return;
        this.outageLogged = true;
        const reason = err instanceof Error ? err.name : 'UnknownError';
        this.logger.warn(
            `Cache Redis unavailable during ${operation}; falling back to PostgreSQL (${reason})`
        );
    }

    private async ensureReady(): Promise<boolean> {
        if (DISCONNECTED_REDIS_STATUSES.has(this.redis.status)) return false;
        if (this.redis.status === 'wait') await this.redis.connect();
        return true;
    }

    async getJson<T>(key: string): Promise<T | null> {
        try {
            if (!(await this.ensureReady())) return null;
            const raw = await this.redis.get(key);
            this.outageLogged = false;
            return raw ? (JSON.parse(raw) as T) : null;
        } catch (err) {
            this.logOutageOnce('get', err);
            return null;
        }
    }

    async setJson(key: string, value: unknown, ttlSec: number): Promise<void> {
        try {
            if (!(await this.ensureReady())) return;
            await this.redis.set(key, JSON.stringify(value), 'EX', Math.max(1, Math.floor(ttlSec)));
            this.outageLogged = false;
        } catch (err) {
            this.logOutageOnce('set', err);
        }
    }

    async del(key: string): Promise<void> {
        try {
            if (!(await this.ensureReady())) return;
            await this.redis.del(key);
            this.outageLogged = false;
        } catch (err) {
            this.logOutageOnce('del', err);
        }
    }
}
