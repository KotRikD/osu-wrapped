import { and, eq, gt, inArray } from 'drizzle-orm';
import {
    type DrizzleDb,
    osuBeatmapAttributesCache,
    osuBeatmapOwnersCache,
    osuBeatmapsetCache
} from '@osu-wrapped/db';
import {
    type AttributeCacheKey,
    type CachedAttribute,
    type CachedBeatmapset,
    beatmapAttrCacheKey,
    beatmapOwnersCacheKey,
    beatmapsetCacheKey,
    formatAttributeLookupKey,
    normalizeTagsPayload
} from '../wrapped.constants.js';

export async function queryPgBeatmapsets(db: DrizzleDb, missing: number[]) {
    const t = osuBeatmapsetCache;
    const rows = await db
        .select()
        .from(t)
        .where(and(inArray(t.beatmapsetId, missing), gt(t.expiresAt, new Date())));
    return rows.map((row) => {
        const id = Number(row.beatmapsetId);
        return {
            id: String(id),
            redisKey: beatmapsetCacheKey(id),
            value: {
                beatmapsetId: id,
                status: row.status,
                rankedDate: row.rankedDate ? new Date(row.rankedDate).toISOString() : null,
                tagsByDifficulty: normalizeTagsPayload(row.tagsPayload)
            } satisfies CachedBeatmapset
        };
    });
}

export async function queryPgBeatmapOwners(db: DrizzleDb, missing: number[]) {
    const t = osuBeatmapOwnersCache;
    const rows = await db
        .select()
        .from(t)
        .where(and(inArray(t.beatmapId, missing), gt(t.expiresAt, new Date())));
    return rows.map((row) => ({
        id: String(Number(row.beatmapId)),
        redisKey: beatmapOwnersCacheKey(Number(row.beatmapId)),
        value: Array.isArray(row.owners) ? row.owners : []
    }));
}

export async function queryPgAttributes(
    db: DrizzleDb,
    version: string,
    missing: AttributeCacheKey[]
) {
    const t = osuBeatmapAttributesCache;
    const missingSet = new Set(missing.map(formatAttributeLookupKey));
    const ids = [...new Set(missing.map((k) => k.beatmapId))];
    const rows = await db
        .select()
        .from(t)
        .where(
            and(inArray(t.beatmapId, ids), eq(t.cacheVersion, version), gt(t.expiresAt, new Date()))
        );
    return rows
        .map((row) => {
            const k: AttributeCacheKey = {
                beatmapId: Number(row.beatmapId),
                mode: row.mode,
                modsKey: row.modsKey
            };
            return {
                id: formatAttributeLookupKey(k),
                redisKey: beatmapAttrCacheKey(version, k.beatmapId, k.mode, k.modsKey),
                value: {
                    unsupported: row.unsupported === true,
                    attributes: row.attributes ?? null
                } satisfies CachedAttribute
            };
        })
        .filter((item) => missingSet.has(item.id));
}
