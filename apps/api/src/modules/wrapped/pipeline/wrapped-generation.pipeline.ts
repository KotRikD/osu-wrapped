import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type {
    WrappedJobCheck,
    WrappedJobPayload,
    WrappedJobSseEvent,
    WrappedJobStage,
    WrappedReview
} from '@osu-wrapped/contracts';
import type { DrizzleDb } from '@osu-wrapped/db';
import { DRIZZLE_DB } from '../../../common/drizzle/drizzle.module.js';
import { APP_CONFIG, type AppConfig } from '../../../common/env/config.js';
import { REDIS_QUEUE_CLIENT } from '../../../common/redis/redis.module.js';
import { SessionCrypto } from '../../auth/session-crypto.js';
import { CommunityService } from '../../community/community.service.js';
import { OsuClientService } from '../../osu-api/osu-client.service.js';
import { OsuCacheRepository } from '../cache/osu-cache.repository.js';
import { createEnrichProgressEmitter } from '../queue/wrapped-queue-progress.helpers.js';
import { WrappedReviewRepository } from '../queue/wrapped-review.repository.js';
import { WRAP_SCHEMA_VERSION, throwIfAborted, wrapJobId } from '../wrapped.constants.js';
import { buildProgressEvent } from './wrapped-contextual.helpers.js';
import {
    attachCommunityStats,
    buildFinalChecks,
    buildReviewSummary,
    loadPlayerCore,
    selectYearScores
} from './wrapped-core.helpers.js';
import { toCompactUpgradeScores } from './wrapped-enrichment.helpers.js';
import {
    createDowngradeChecker,
    emitAndPersistReview,
    loadContextualSnapshots,
    runUpgradePipeline
} from './wrapped-pipeline.helpers.js';
import {
    enrichScoreAttributes,
    enrichScoreBeatmapsets,
    enrichScoreOwners
} from './wrapped-score-enricher.js';

export interface WrappedPipelineHooks {
    onProgress?: (event: WrappedJobSseEvent) => Promise<void>;
    signal?: AbortSignal;
}

@Injectable()
export class WrappedGenerationPipeline {
    constructor(
        @Inject(APP_CONFIG) private readonly config: AppConfig,
        @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
        @Inject(REDIS_QUEUE_CLIENT) private readonly queueRedis: Redis,
        @Inject(OsuClientService) private readonly osuClient: OsuClientService,
        @Inject(OsuCacheRepository) private readonly cacheRepo: OsuCacheRepository,
        @Inject(WrappedReviewRepository) private readonly reviewRepo: WrappedReviewRepository,
        @Inject(CommunityService) private readonly communityService: CommunityService,
        @Inject(SessionCrypto) private readonly sessionCrypto: SessionCrypto
    ) {}

    async execute(
        payload: WrappedJobPayload,
        hooks: WrappedPipelineHooks = {}
    ): Promise<WrappedReview> {
        throwIfAborted(hooks.signal);
        const jobId = wrapJobId(payload.year, payload.userId, payload.mode);
        const isDowngraded = createDowngradeChecker(this.queueRedis, jobId, payload.detail);
        if (payload.upgrade) {
            const existing = await this.reviewRepo.find(payload.year, payload.userId, payload.mode);
            if (
                existing?.schemaVersion === WRAP_SCHEMA_VERSION &&
                existing.essentialsOnly &&
                Array.isArray(existing.upgradeScores)
            ) {
                return runUpgradePipeline({
                    payload,
                    existing,
                    jobId,
                    deps: this.enrichDeps(hooks.signal, isDowngraded),
                    emit: (event) => this.emit(hooks, event),
                    queueRedis: this.queueRedis,
                    reviewRepo: this.reviewRepo,
                    communityService: this.communityService,
                    isDowngraded
                });
            }
        }
        return this.executeFullOrEssential({ payload, jobId, hooks, isDowngraded });
    }

    private emit(hooks: WrappedPipelineHooks, event: WrappedJobSseEvent): Promise<void> {
        return hooks.onProgress ? hooks.onProgress(event) : Promise.resolve();
    }

    private emitStage(
        hooks: WrappedPipelineHooks,
        opts: { jobId: string; stage: WrappedJobStage; message: string; checks?: WrappedJobCheck[] }
    ): Promise<void> {
        return this.emit(hooks, buildProgressEvent({ ...opts, checks: opts.checks ?? [] }));
    }

    private enrichDeps(signal?: AbortSignal, isDowngraded?: () => Promise<boolean>) {
        return {
            osuClient: this.osuClient,
            cacheRepo: this.cacheRepo,
            config: this.config,
            signal,
            isDowngraded
        };
    }

    private async loadAndEnrichScores(opts: {
        payload: WrappedJobPayload;
        jobId: string;
        hooks: WrappedPipelineHooks;
        isDowngraded: () => Promise<boolean>;
    }) {
        const { payload, jobId, hooks, isDowngraded } = opts;
        const deps = this.enrichDeps(hooks.signal, isDowngraded);
        await this.emitStage(hooks, {
            jobId,
            stage: 'core',
            message: 'Fetching player profile and top plays...'
        });
        const { user, best } = await loadPlayerCore(
            payload,
            {
                queueRedis: this.queueRedis,
                sessionCrypto: this.sessionCrypto,
                cacheRepo: this.cacheRepo,
                osuClient: this.osuClient
            },
            hooks.signal
        );
        const selected = selectYearScores(best, payload.year);
        await this.emitStage(hooks, {
            jobId,
            stage: 'enrich',
            message: 'Enriching mapper credits, map dates, and tags...'
        });
        const {
            scores: withOwners,
            total: ownerTotal,
            rankedDateSetIds,
            attemptedSetIds
        } = await enrichScoreOwners(selected, deps);
        const alreadyDowngraded = await isDowngraded();
        const progress = createEnrichProgressEmitter((checks) =>
            this.emitStage(hooks, {
                jobId,
                stage: 'enrich',
                message: 'Enriching mapper credits, map dates, and tags...',
                checks
            })
        );

        const [setsResult, attrsResult, contextual] = await Promise.all([
            enrichScoreBeatmapsets({
                scores: withOwners,
                mode: payload.mode,
                includeSkillsets: !alreadyDowngraded,
                deps,
                skipBatchSetIds: attemptedSetIds,
                onProgress: progress.updateSets
            }),
            alreadyDowngraded
                ? Promise.resolve({ scores: withOwners, total: 0 })
                : enrichScoreAttributes({
                      scores: withOwners,
                      mode: payload.mode,
                      deps,
                      onProgress: progress.updateAttrs
                  }),
            loadContextualSnapshots({
                db: this.db,
                osuClient: this.osuClient,
                cacheRepo: this.cacheRepo,
                payload,
                achievements: user.user_achievements,
                userProfile: user,
                signal: hooks.signal
            })
        ]);

        const finalDowngraded = await isDowngraded();
        const enriched = setsResult.scores.map((score, idx) => {
            const attrScore = attrsResult.scores[idx];
            return !finalDowngraded && attrScore?.wrappedAttributes
                ? { ...score, wrappedAttributes: attrScore.wrappedAttributes }
                : score;
        });

        return {
            isEssential: finalDowngraded,
            user,
            enriched,
            ownerTotal,
            totalSets: finalDowngraded
                ? setsResult.totalSets + rankedDateSetIds.size
                : setsResult.totalSets,
            attrTotal: finalDowngraded ? 0 : attrsResult.total,
            contextual
        };
    }

    private async executeFullOrEssential(opts: {
        payload: WrappedJobPayload;
        jobId: string;
        hooks: WrappedPipelineHooks;
        isDowngraded: () => Promise<boolean>;
    }): Promise<WrappedReview> {
        const { payload, jobId, hooks, isDowngraded } = opts;
        const core = await this.loadAndEnrichScores(opts);
        const { popularBeatmapsets, mappingResult, medalResult } = core.contextual;
        const isEssential = core.isEssential || (await isDowngraded());
        const review = buildReviewSummary({
            user: core.user,
            scores: core.enriched,
            mode: payload.mode,
            year: payload.year,
            detail: isEssential ? 'essential' : 'full',
            popularBeatmapsets,
            mapping: mappingResult.stats,
            medal: medalResult
        });
        const checks = buildFinalChecks({
            isEssential,
            ownerTotal: core.ownerTotal,
            totalSets: core.totalSets,
            attrTotal: isEssential ? 0 : core.attrTotal,
            mappingResult,
            review
        });
        await attachCommunityStats(review, this.communityService);
        return emitAndPersistReview({
            emit: (event) => this.emit(hooks, event),
            jobId,
            computeMessage: 'Computing Wrapped summary...',
            persistMessage: 'Saving Wrapped summary...',
            checks,
            reviewRepo: this.reviewRepo,
            communityService: this.communityService,
            queueRedis: this.queueRedis,
            payload,
            review,
            essentialsOnly: isEssential,
            upgradeScores: isEssential ? toCompactUpgradeScores(core.enriched, payload.year) : null
        });
    }
}
