import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, lt, or, sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import { createHmac } from 'node:crypto';
import type { ClubCommunityStats, GameMode, WrappedReview } from '@osu-wrapped/contracts';
import {
    type DrizzleDb,
    clubAssignments,
    mappingClubAssignments,
    wrappedGenerationEvents
} from '@osu-wrapped/db';
import {
    CLUBS,
    CLUB_ORDER,
    CLUB_RULES_VERSION,
    MAPPING_CLUB_RULES_VERSION,
    assignMappingClub
} from '@osu-wrapped/domain';
import { DRIZZLE_DB } from '../../common/drizzle/drizzle.module.js';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import { REDIS_CACHE_CLIENT } from '../../common/redis/redis.module.js';
import {
    CACHE_TTL_SECONDS,
    MAPPING_CLUB_IDS,
    MIN_SECRET_LENGTH,
    ONE_DAY_MS,
    type StatsMeta,
    aggregateClubStats,
    formatSafeDbError,
    isPositiveInt,
    isValidMode
} from './community.helpers.js';

@Injectable()
export class CommunityService {
    private readonly logger = new Logger(CommunityService.name);

    constructor(
        @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
        @Inject(REDIS_CACHE_CLIENT) private readonly cacheRedis: Redis,
        @Inject(APP_CONFIG) private readonly config: AppConfig
    ) {}

    private hasSecret(): boolean {
        return (
            typeof this.config.clubTrackingSecret === 'string' &&
            this.config.clubTrackingSecret.length >= MIN_SECRET_LENGTH
        );
    }

    private canTrackReview(review: WrappedReview): boolean {
        return (
            this.hasSecret() &&
            review.demo !== true &&
            isPositiveInt(review.user?.id) &&
            review.year === this.config.wrappedYear
        );
    }

    private hashUser(namespace: string, userId: number): string {
        return createHmac('sha256', this.config.clubTrackingSecret)
            .update(`${namespace}:${userId}`)
            .digest('hex');
    }

    private async ensureCacheConnected(): Promise<void> {
        if (this.cacheRedis.status === 'wait') {
            await this.cacheRedis.connect();
        }
    }

    private async readCachedStats(
        cacheKey: string,
        label: string,
        meta: StatsMeta,
        queryRows: () => Promise<Array<{ clubId: string; count: number }>>
    ): Promise<ClubCommunityStats> {
        try {
            await this.ensureCacheConnected();
            const raw = await this.cacheRedis.get(cacheKey);
            if (raw) {
                return JSON.parse(raw) as ClubCommunityStats;
            }
        } catch {
            // Fall back to PostgreSQL when cache Redis is unavailable
        }
        try {
            const stats = aggregateClubStats(await queryRows(), meta);
            await this.ensureCacheConnected()
                .then(() =>
                    this.cacheRedis.set(cacheKey, JSON.stringify(stats), 'EX', CACHE_TTL_SECONDS)
                )
                .catch(() => undefined);
            return stats;
        } catch (err) {
            this.logger.warn(`Failed reading ${label} counts (${formatSafeDbError(err)})`);
            return { status: 'unavailable' };
        }
    }

    private async runClubWrite(
        label: string,
        fn: (now: Date, oneDayAgo: Date) => Promise<ClubCommunityStats>
    ): Promise<ClubCommunityStats> {
        try {
            const now = new Date();
            return await fn(now, new Date(now.getTime() - ONE_DAY_MS));
        } catch (err) {
            this.logger.warn(`Failed recording ${label} (${formatSafeDbError(err)})`);
            return { status: 'unavailable' };
        }
    }

    async readPlaystyleCounts(year: number, mode: GameMode): Promise<ClubCommunityStats> {
        if (!isPositiveInt(year) || !isValidMode(mode)) {
            return { status: 'unavailable' };
        }
        return this.readCachedStats(
            `community:playstyle:${year}:${mode}:${CLUB_RULES_VERSION}`,
            'playstyle club',
            { orderedIds: CLUB_ORDER, year, mode, rulesVersion: CLUB_RULES_VERSION },
            () => {
                const { year: yr, mode: md, rulesVersion, clubId } = clubAssignments;
                const where = and(eq(yr, year), eq(md, mode), eq(rulesVersion, CLUB_RULES_VERSION));
                return this.db
                    .select({ clubId, count: sql<number>`count(*)::int` })
                    .from(clubAssignments)
                    .where(where)
                    .groupBy(clubId);
            }
        );
    }

    async recordPlaystyleClub(review: WrappedReview): Promise<ClubCommunityStats | null> {
        if (
            !this.canTrackReview(review) ||
            !isValidMode(review.mode) ||
            !review.club?.id ||
            !Object.hasOwn(CLUBS, review.club.id)
        ) {
            return null;
        }
        const participantHash = this.hashUser('osu-wrapped', review.user.id);
        const clubId = review.club.id;
        return this.runClubWrite('playstyle club', async (now, oneDayAgo) => {
            const t = clubAssignments;
            await this.db
                .insert(t)
                .values({
                    participantHash,
                    year: review.year,
                    mode: review.mode,
                    clubId,
                    rulesVersion: CLUB_RULES_VERSION,
                    updatedAt: now
                })
                .onConflictDoUpdate({
                    target: [t.participantHash, t.year, t.mode],
                    set: {
                        clubId: sql`excluded.club_id`,
                        rulesVersion: sql`excluded.rules_version`,
                        updatedAt: now
                    },
                    setWhere: or(
                        sql`${t.clubId} IS DISTINCT FROM excluded.club_id`,
                        sql`${t.rulesVersion} IS DISTINCT FROM excluded.rules_version`,
                        lt(t.updatedAt, oneDayAgo)
                    )
                });
            return this.readPlaystyleCounts(review.year, review.mode);
        });
    }

    async readMappingCounts(year: number): Promise<ClubCommunityStats> {
        if (!isPositiveInt(year)) {
            return { status: 'unavailable' };
        }
        return this.readCachedStats(
            `community:mapping:${year}:${MAPPING_CLUB_RULES_VERSION}`,
            'mapping club',
            {
                orderedIds: MAPPING_CLUB_IDS,
                year,
                mode: 'all',
                rulesVersion: MAPPING_CLUB_RULES_VERSION
            },
            () => {
                const t = mappingClubAssignments;
                const where = and(eq(t.year, year), eq(t.rulesVersion, MAPPING_CLUB_RULES_VERSION));
                return this.db
                    .select({ clubId: t.clubId, count: sql<number>`count(*)::int` })
                    .from(t)
                    .where(where)
                    .groupBy(t.clubId);
            }
        );
    }

    async recordMappingClub(review: WrappedReview): Promise<ClubCommunityStats | null> {
        const club = this.canTrackReview(review) ? assignMappingClub(review.mapping) : null;
        if (!club) {
            return null;
        }
        const participantHash = this.hashUser('osu-wrapped-mapping', review.user.id);
        return this.runClubWrite('mapping club', async (now, oneDayAgo) => {
            const t = mappingClubAssignments;
            await this.db
                .insert(t)
                .values({
                    participantHash,
                    year: review.year,
                    clubId: club.id,
                    rulesVersion: MAPPING_CLUB_RULES_VERSION,
                    updatedAt: now
                })
                .onConflictDoUpdate({
                    target: [t.participantHash, t.year],
                    set: {
                        clubId: sql`excluded.club_id`,
                        rulesVersion: sql`excluded.rules_version`,
                        updatedAt: now
                    },
                    setWhere: or(
                        sql`${t.clubId} IS DISTINCT FROM excluded.club_id`,
                        sql`${t.rulesVersion} IS DISTINCT FROM excluded.rules_version`,
                        lt(t.updatedAt, oneDayAgo)
                    )
                });
            return this.readMappingCounts(review.year);
        });
    }

    async recordGenerationEvent(year: number, userId: number, mode: GameMode): Promise<void> {
        if (
            !this.hasSecret() ||
            !isPositiveInt(year) ||
            !isPositiveInt(userId) ||
            !isValidMode(mode)
        ) {
            return;
        }
        try {
            const t = wrappedGenerationEvents;
            await this.db
                .insert(t)
                .values({
                    year,
                    participantHash: this.hashUser('osu-wrapped-generation', userId),
                    mode
                })
                .onConflictDoNothing({ target: [t.year, t.participantHash, t.mode] });
        } catch (err) {
            this.logger.warn(`Failed recording generation event (${formatSafeDbError(err)})`);
        }
    }

    async getGeneratedCount(year: number = this.config.wrappedYear): Promise<number> {
        const rows = await this.db
            .select({ count: sql<number>`count(*)::int` })
            .from(wrappedGenerationEvents)
            .where(eq(wrappedGenerationEvents.year, year));
        const count = Number(rows[0]?.count ?? 0);
        return Number.isSafeInteger(count) && count >= 0 ? count : 0;
    }
}
