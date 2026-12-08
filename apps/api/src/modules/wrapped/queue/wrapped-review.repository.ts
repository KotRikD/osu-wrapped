import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, gt } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import type { GameMode, UpgradeScoreEntry, WrappedReview } from '@osu-wrapped/contracts';
import { type DrizzleDb, wrappedReviews } from '@osu-wrapped/db';
import { DRIZZLE_DB } from '../../../common/drizzle/drizzle.module.js';
import { APP_CONFIG, type AppConfig } from '../../../common/env/config.js';
import { REDIS_CACHE_CLIENT } from '../../../common/redis/redis.module.js';
import {
    ResilientRedisCache,
    WRAP_RESULT_REDIS_TTL_SEC,
    wrappedReviewCacheKey
} from '../wrapped.constants.js';

export interface StoredWrappedReview {
    year: number;
    userId: number;
    mode: GameMode;
    schemaVersion: string;
    essentialsOnly: boolean;
    payload: WrappedReview;
    upgradeScores: UpgradeScoreEntry[] | null;
    generatedAt: Date;
    expiresAt: Date;
    updatedAt: Date;
}

interface SerializedWrappedReview {
    year: number;
    userId: number;
    mode: GameMode;
    schemaVersion: string;
    essentialsOnly: boolean;
    payload: WrappedReview;
    upgradeScores: UpgradeScoreEntry[] | null;
    generatedAt: string;
    expiresAt: string;
    updatedAt: string;
}

function stripUpgradeScores(review: WrappedReview): WrappedReview {
    const copy = { ...review } as WrappedReview & { upgradeScores?: unknown };
    delete copy.upgradeScores;
    return copy;
}

function serializeRow(row: StoredWrappedReview): SerializedWrappedReview {
    return {
        year: row.year,
        userId: row.userId,
        mode: row.mode,
        schemaVersion: row.schemaVersion,
        essentialsOnly: row.essentialsOnly,
        payload: stripUpgradeScores(row.payload),
        upgradeScores: row.upgradeScores ?? null,
        generatedAt: row.generatedAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        updatedAt: row.updatedAt.toISOString()
    };
}

function deserializeRow(raw: SerializedWrappedReview): StoredWrappedReview | null {
    const expiresAtMs = Date.parse(raw.expiresAt);
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
        return null;
    }
    return {
        year: raw.year,
        userId: raw.userId,
        mode: raw.mode,
        schemaVersion: raw.schemaVersion,
        essentialsOnly: raw.essentialsOnly,
        payload: stripUpgradeScores(raw.payload),
        upgradeScores: Array.isArray(raw.upgradeScores) ? raw.upgradeScores : null,
        generatedAt: new Date(raw.generatedAt),
        expiresAt: new Date(expiresAtMs),
        updatedAt: new Date(raw.updatedAt)
    };
}

function redisTtlFor(expiresAt: Date): number {
    const remainingSec = Math.floor((expiresAt.getTime() - Date.now()) / 1000);
    return Math.max(1, Math.min(WRAP_RESULT_REDIS_TTL_SEC, remainingSec));
}

@Injectable()
export class WrappedReviewRepository {
    private readonly logger = new Logger(WrappedReviewRepository.name);
    private readonly cache: ResilientRedisCache;

    constructor(
        @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
        @Inject(REDIS_CACHE_CLIENT) cacheRedis: Redis,
        @Inject(APP_CONFIG) private readonly config: AppConfig
    ) {
        this.cache = new ResilientRedisCache(cacheRedis, this.logger);
    }

    defaultTtlMs(): number {
        return Math.max(1, this.config.wrapCacheTtlHours) * 3600 * 1000;
    }

    async find(year: number, userId: number, mode: GameMode): Promise<StoredWrappedReview | null> {
        const key = wrappedReviewCacheKey(year, userId, mode);
        const cached = await this.cache.getJson<SerializedWrappedReview>(key);
        if (cached) {
            const hydrated = deserializeRow(cached);
            if (hydrated) {
                return hydrated;
            }
        }

        const rows = await this.db
            .select({
                year: wrappedReviews.year,
                userId: wrappedReviews.userId,
                mode: wrappedReviews.mode,
                schemaVersion: wrappedReviews.schemaVersion,
                essentialsOnly: wrappedReviews.essentialsOnly,
                payload: wrappedReviews.payload,
                upgradeScores: wrappedReviews.upgradeScores,
                generatedAt: wrappedReviews.generatedAt,
                expiresAt: wrappedReviews.expiresAt,
                updatedAt: wrappedReviews.updatedAt
            })
            .from(wrappedReviews)
            .where(
                and(
                    eq(wrappedReviews.year, year),
                    eq(wrappedReviews.userId, userId),
                    eq(wrappedReviews.mode, mode),
                    gt(wrappedReviews.expiresAt, new Date())
                )
            )
            .limit(1);

        const row = rows[0];
        if (!row) {
            return null;
        }
        const stored: StoredWrappedReview = {
            year: Number(row.year),
            userId: Number(row.userId),
            mode: row.mode,
            schemaVersion: row.schemaVersion,
            essentialsOnly: row.essentialsOnly === true,
            payload: stripUpgradeScores(row.payload),
            upgradeScores: Array.isArray(row.upgradeScores) ? row.upgradeScores : null,
            generatedAt: new Date(row.generatedAt),
            expiresAt: new Date(row.expiresAt),
            updatedAt: new Date(row.updatedAt)
        };
        await this.cache.setJson(key, serializeRow(stored), redisTtlFor(stored.expiresAt));
        return stored;
    }

    async save(row: StoredWrappedReview): Promise<void> {
        const cleanPayload = stripUpgradeScores(row.payload);
        const upgradeScores = row.upgradeScores ?? null;
        await this.db
            .insert(wrappedReviews)
            .values({
                year: row.year,
                userId: row.userId,
                mode: row.mode,
                schemaVersion: row.schemaVersion,
                essentialsOnly: row.essentialsOnly,
                payload: cleanPayload,
                upgradeScores,
                generatedAt: row.generatedAt,
                expiresAt: row.expiresAt,
                updatedAt: row.updatedAt
            })
            .onConflictDoUpdate({
                target: [wrappedReviews.year, wrappedReviews.userId, wrappedReviews.mode],
                set: {
                    schemaVersion: row.schemaVersion,
                    essentialsOnly: row.essentialsOnly,
                    payload: cleanPayload,
                    upgradeScores,
                    generatedAt: row.generatedAt,
                    expiresAt: row.expiresAt,
                    updatedAt: row.updatedAt
                }
            });
        await this.cache.setJson(
            wrappedReviewCacheKey(row.year, row.userId, row.mode),
            serializeRow({ ...row, payload: cleanPayload, upgradeScores }),
            redisTtlFor(row.expiresAt)
        );
    }

    async invalidate(year: number, userId: number, mode: GameMode): Promise<void> {
        await this.db
            .delete(wrappedReviews)
            .where(
                and(
                    eq(wrappedReviews.year, year),
                    eq(wrappedReviews.userId, userId),
                    eq(wrappedReviews.mode, mode)
                )
            );
        await this.cache.del(wrappedReviewCacheKey(year, userId, mode));
    }
}
