import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';
import { lt } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import { GAME_MODES } from '@osu-wrapped/contracts';
import {
    type DrizzleDb,
    osuBeatmapAttributesCache,
    osuBeatmapOwnersCache,
    osuBeatmapsetCache,
    wrappedReviews
} from '@osu-wrapped/db';
import { DRIZZLE_DB } from '../../common/drizzle/drizzle.module.js';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import { REDIS_CACHE_CLIENT } from '../../common/redis/redis.module.js';
import { GlobalService } from '../global/global.service.js';
import { MEDIA_DISK_TTL_MS, pruneMediaDiskCache } from '../media/media-disk-cache.js';
import { OsuClientService } from '../osu-api/osu-client.service.js';
import { fetchOsekaiMedalsDirect } from '../wrapped/pipeline/wrapped-enrichment.helpers.js';
import {
    OSEKAI_MEDALS_CACHE_KEY,
    OSEKAI_REDIS_TTL_SEC,
    ResilientRedisCache
} from '../wrapped/wrapped.constants.js';
import {
    buildPopularBeatmapsetsByMode,
    buildRankedMappersSnapshot,
    scanRankedBeatmapsetsCatalogue
} from './snapshots-catalogue.helpers.js';
import { SNAPSHOT_JOB_NAMES, WRAPPED_SNAPSHOTS_QUEUE } from './snapshots.constants.js';

export interface CleanupExpiredSummary {
    deletedReviews: number;
    deletedBeatmapsets: number;
    deletedOwners: number;
    deletedAttributes: number;
    prunedMediaFiles: number;
}

@Processor(WRAPPED_SNAPSHOTS_QUEUE)
export class SnapshotsProcessor extends WorkerHost {
    private readonly logger = new Logger(SnapshotsProcessor.name);
    private readonly cache: ResilientRedisCache;

    constructor(
        @Inject(APP_CONFIG) private readonly config: AppConfig,
        @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
        @Inject(REDIS_CACHE_CLIENT) cacheRedis: Redis,
        @Inject(OsuClientService) private readonly osuClient: OsuClientService,
        @Inject(GlobalService) private readonly globalService: GlobalService
    ) {
        super();
        this.cache = new ResilientRedisCache(cacheRedis, this.logger);
    }

    async process(job: Job): Promise<unknown> {
        switch (job.name) {
            case SNAPSHOT_JOB_NAMES.REFRESH_GLOBAL_TOP_PLAYS:
                await this.globalService.refreshAllTopPlays();
                return { ok: true };
            case SNAPSHOT_JOB_NAMES.REFRESH_OSEKAI_MEDALS:
                return this.refreshOsekaiMedals();
            case SNAPSHOT_JOB_NAMES.REFRESH_RANKED_MAPPERS:
                return this.refreshRankedMappers();
            case SNAPSHOT_JOB_NAMES.REFRESH_POPULAR_BEATMAPSETS:
                return this.refreshPopularBeatmapsets();
            case SNAPSHOT_JOB_NAMES.CLEANUP_EXPIRED:
                return this.cleanupExpired();
            default:
                throw new UnrecoverableError(`Unknown snapshot job: ${job.name}`);
        }
    }

    private async refreshOsekaiMedals(): Promise<{ count: number }> {
        const rows = await fetchOsekaiMedalsDirect();
        const year = this.config.wrappedYear;
        await this.globalService.saveSnapshot('osekai_medals', year, 'all', rows);
        await this.cache.setJson(
            OSEKAI_MEDALS_CACHE_KEY,
            { rows, updatedAt: new Date().toISOString() },
            OSEKAI_REDIS_TTL_SEC
        );
        return { count: rows.length };
    }

    private async refreshRankedMappers(): Promise<{ totalSets: number }> {
        const year = this.config.wrappedYear;
        const rows = await scanRankedBeatmapsetsCatalogue(this.osuClient, year);
        const snapshot = buildRankedMappersSnapshot(rows, year);
        await this.globalService.saveSnapshot('ranked_mappers', year, 'all', snapshot);
        return { totalSets: snapshot.totalSets };
    }

    private async refreshPopularBeatmapsets(): Promise<{ modes: number }> {
        const year = this.config.wrappedYear;
        const rows = await scanRankedBeatmapsetsCatalogue(this.osuClient, year);
        const byMode = buildPopularBeatmapsetsByMode(rows, year);
        for (const mode of GAME_MODES) {
            await this.globalService.saveSnapshot('popular_mapsets', year, mode, byMode[mode]);
        }
        return { modes: GAME_MODES.length };
    }

    private async cleanupExpired(): Promise<CleanupExpiredSummary> {
        const now = new Date();
        const [reviewsRes, beatmapsetsRes, ownersRes, attributesRes, prunedMediaFiles] =
            await Promise.all([
                this.db.delete(wrappedReviews).where(lt(wrappedReviews.expiresAt, now)),
                this.db.delete(osuBeatmapsetCache).where(lt(osuBeatmapsetCache.expiresAt, now)),
                this.db
                    .delete(osuBeatmapOwnersCache)
                    .where(lt(osuBeatmapOwnersCache.expiresAt, now)),
                this.db
                    .delete(osuBeatmapAttributesCache)
                    .where(lt(osuBeatmapAttributesCache.expiresAt, now)),
                pruneMediaDiskCache(this.config.mediaCacheDir, MEDIA_DISK_TTL_MS)
            ]);

        return {
            deletedReviews: reviewsRes.rowCount ?? 0,
            deletedBeatmapsets: beatmapsetsRes.rowCount ?? 0,
            deletedOwners: ownersRes.rowCount ?? 0,
            deletedAttributes: attributesRes.rowCount ?? 0,
            prunedMediaFiles
        };
    }
}
