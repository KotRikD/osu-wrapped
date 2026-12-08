import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import type { GameMode, MappingStats, OsuBeatmapOwner } from '@osu-wrapped/contracts';
import {
    type DrizzleDb,
    osuBeatmapAttributesCache,
    osuBeatmapOwnersCache,
    osuBeatmapsetCache
} from '@osu-wrapped/db';
import type { OsekaiMedalRow } from '@osu-wrapped/domain';
import { DRIZZLE_DB } from '../../../common/drizzle/drizzle.module.js';
import { APP_CONFIG, type AppConfig } from '../../../common/env/config.js';
import { REDIS_CACHE_CLIENT } from '../../../common/redis/redis.module.js';
import {
    ATTR_PG_TTL_MS,
    ATTR_REDIS_TTL_SEC,
    type AttributeCacheKey,
    BEATMAPSET_PG_NOT_FOUND_MS,
    BEATMAPSET_PG_OK_MS,
    BEATMAPSET_REDIS_TTL_SEC,
    type CachedAttribute,
    type CachedBeatmapset,
    type CachedUserCore,
    DEFAULT_ATTR_CACHE_VERSION,
    OSEKAI_MEDALS_CACHE_KEY,
    OSEKAI_REDIS_TTL_SEC,
    OWNERS_PG_TTL_MS,
    OWNERS_REDIS_TTL_SEC,
    ResilientRedisCache,
    USER_CORE_REDIS_TTL_SEC,
    USER_MAPPING_REDIS_TTL_SEC,
    beatmapAttrCacheKey,
    beatmapOwnersCacheKey,
    beatmapsetCacheKey,
    formatAttributeLookupKey,
    isPositiveInt,
    userCoreCacheKey,
    userMappingCacheKey
} from '../wrapped.constants.js';
import {
    queryPgAttributes,
    queryPgBeatmapOwners,
    queryPgBeatmapsets,
    readCachedRankedDates,
    writeCachedRankedDates
} from './osu-cache.helpers.js';

export {
    formatAttributeLookupKey,
    type AttributeCacheKey,
    type CachedAttribute,
    type CachedBeatmapset,
    type CachedUserCore
};

@Injectable()
export class OsuCacheRepository {
    private readonly logger = new Logger(OsuCacheRepository.name);
    private readonly cache: ResilientRedisCache;

    constructor(
        @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
        @Inject(REDIS_CACHE_CLIENT) cacheRedis: Redis,
        @Inject(APP_CONFIG) private readonly config: AppConfig
    ) {
        this.cache = new ResilientRedisCache(cacheRedis, this.logger);
    }

    private attrVersion(): string {
        return this.config.attrCacheVersion || DEFAULT_ATTR_CACHE_VERSION;
    }

    private async readThrough<K, V>(opts: {
        keys: ReadonlyArray<K>;
        keyId: (k: K) => string;
        redisKey: (k: K) => string;
        isHit: (v: V | null, k: K) => v is V;
        redisTtlSec: number;
        queryPg: (missing: K[]) => Promise<Array<{ id: string; redisKey: string; value: V }>>;
    }): Promise<Map<string, V>> {
        const result = new Map<string, V>();
        if (!opts.keys.length) return result;
        const hits = await Promise.all(
            opts.keys.map((k) => this.cache.getJson<V>(opts.redisKey(k)))
        );
        const missing: K[] = [];
        opts.keys.forEach((k, i) => {
            const hit = hits[i] ?? null;
            if (opts.isHit(hit, k)) result.set(opts.keyId(k), hit);
            else missing.push(k);
        });
        if (!missing.length) return result;
        const pgRows = await opts.queryPg(missing);
        await Promise.all(
            pgRows.map((row) => {
                result.set(row.id, row.value);
                return this.cache.setJson(row.redisKey, row.value, opts.redisTtlSec);
            })
        );
        return result;
    }

    async getBeatmapsets(ids: number[]): Promise<Map<number, CachedBeatmapset>> {
        const keyed = await this.readThrough<number, CachedBeatmapset>({
            keys: [...new Set(ids.filter(isPositiveInt))],
            keyId: String,
            redisKey: beatmapsetCacheKey,
            isHit: (v, id): v is CachedBeatmapset => Boolean(v && v.beatmapsetId === id),
            redisTtlSec: BEATMAPSET_REDIS_TTL_SEC,
            queryPg: (missing) => queryPgBeatmapsets(this.db, missing)
        });
        return new Map([...keyed].map(([k, v]) => [Number(k), v]));
    }

    async putBeatmapset(entry: CachedBeatmapset): Promise<void> {
        const now = new Date();
        const ttlMs = entry.status === 'ok' ? BEATMAPSET_PG_OK_MS : BEATMAPSET_PG_NOT_FOUND_MS;
        const values = {
            beatmapsetId: entry.beatmapsetId,
            status: entry.status,
            rankedDate: entry.rankedDate ? new Date(entry.rankedDate) : null,
            tagsPayload: entry.tagsByDifficulty,
            fetchedAt: now,
            expiresAt: new Date(now.getTime() + ttlMs)
        };
        await this.db
            .insert(osuBeatmapsetCache)
            .values(values)
            .onConflictDoUpdate({ target: osuBeatmapsetCache.beatmapsetId, set: values });
        await this.cache.setJson(
            beatmapsetCacheKey(entry.beatmapsetId),
            entry,
            BEATMAPSET_REDIS_TTL_SEC
        );
    }

    getBeatmapsetRankedDates = (ids: number[]): Promise<Map<number, string | null>> =>
        readCachedRankedDates(this.cache, ids);

    putBeatmapsetRankedDates = (entries: Map<number, string | null>): Promise<void> =>
        writeCachedRankedDates(this.cache, entries);

    async getBeatmapOwners(ids: number[]): Promise<Map<number, OsuBeatmapOwner[]>> {
        const keyed = await this.readThrough<number, OsuBeatmapOwner[]>({
            keys: [...new Set(ids.filter(isPositiveInt))],
            keyId: String,
            redisKey: beatmapOwnersCacheKey,
            isHit: (v): v is OsuBeatmapOwner[] => Array.isArray(v),
            redisTtlSec: OWNERS_REDIS_TTL_SEC,
            queryPg: (missing) => queryPgBeatmapOwners(this.db, missing)
        });
        return new Map([...keyed].map(([k, v]) => [Number(k), v]));
    }

    async putBeatmapOwners(entries: Map<number, OsuBeatmapOwner[]>): Promise<void> {
        if (!entries.size) return;
        const now = new Date();
        const expiresAt = new Date(now.getTime() + OWNERS_PG_TTL_MS);
        const values = [...entries.entries()].map(([beatmapId, owners]) => ({
            beatmapId,
            owners,
            fetchedAt: now,
            expiresAt
        }));
        const t = osuBeatmapOwnersCache;
        await this.db
            .insert(t)
            .values(values)
            .onConflictDoUpdate({
                target: t.beatmapId,
                set: {
                    owners: sql`excluded.owners`,
                    fetchedAt: sql`excluded.fetched_at`,
                    expiresAt: sql`excluded.expires_at`
                }
            });
        await Promise.all(
            values.map((r) =>
                this.cache.setJson(
                    beatmapOwnersCacheKey(r.beatmapId),
                    r.owners,
                    OWNERS_REDIS_TTL_SEC
                )
            )
        );
    }

    async getAttributes(keys: AttributeCacheKey[]): Promise<Map<string, CachedAttribute>> {
        const deduped = new Map(keys.map((k) => [formatAttributeLookupKey(k), k]));
        const version = this.attrVersion();
        return this.readThrough<AttributeCacheKey, CachedAttribute>({
            keys: [...deduped.values()],
            keyId: formatAttributeLookupKey,
            redisKey: (k) => beatmapAttrCacheKey(version, k.beatmapId, k.mode, k.modsKey),
            isHit: (v): v is CachedAttribute => Boolean(v && typeof v.unsupported === 'boolean'),
            redisTtlSec: ATTR_REDIS_TTL_SEC,
            queryPg: (missing) => queryPgAttributes(this.db, version, missing)
        });
    }

    async putAttribute(key: AttributeCacheKey, value: CachedAttribute): Promise<void> {
        const version = this.attrVersion();
        const now = new Date();
        const expiresAt = new Date(now.getTime() + ATTR_PG_TTL_MS);
        const t = osuBeatmapAttributesCache;
        const row = {
            beatmapId: key.beatmapId,
            mode: key.mode,
            modsKey: key.modsKey,
            cacheVersion: version,
            unsupported: value.unsupported,
            attributes: value.attributes,
            fetchedAt: now,
            expiresAt
        };
        await this.db
            .insert(t)
            .values(row)
            .onConflictDoUpdate({
                target: [t.beatmapId, t.mode, t.modsKey, t.cacheVersion],
                set: {
                    unsupported: value.unsupported,
                    attributes: value.attributes,
                    fetchedAt: now,
                    expiresAt
                }
            });
        await this.cache.setJson(
            beatmapAttrCacheKey(version, key.beatmapId, key.mode, key.modsKey),
            value,
            ATTR_REDIS_TTL_SEC
        );
    }

    getUserCore = (userId: number, mode: GameMode): Promise<CachedUserCore | null> =>
        this.cache.getJson<CachedUserCore>(userCoreCacheKey(userId, mode));

    putUserCore = (userId: number, mode: GameMode, value: CachedUserCore): Promise<void> =>
        this.cache.setJson(userCoreCacheKey(userId, mode), value, USER_CORE_REDIS_TTL_SEC);

    getUserMapping = (userId: number): Promise<MappingStats | null> =>
        this.cache.getJson<MappingStats>(userMappingCacheKey(userId));

    putUserMapping = (userId: number, value: MappingStats): Promise<void> =>
        this.cache.setJson(userMappingCacheKey(userId), value, USER_MAPPING_REDIS_TTL_SEC);

    getOsekaiMedals = (): Promise<{ rows: OsekaiMedalRow[]; updatedAt: string } | null> =>
        this.cache.getJson<{ rows: OsekaiMedalRow[]; updatedAt: string }>(OSEKAI_MEDALS_CACHE_KEY);

    putOsekaiMedals = (rows: OsekaiMedalRow[], updatedAt: string): Promise<void> =>
        this.cache.setJson(OSEKAI_MEDALS_CACHE_KEY, { rows, updatedAt }, OSEKAI_REDIS_TTL_SEC);
}
