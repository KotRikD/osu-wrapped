import { InjectQueue } from '@nestjs/bullmq';
import { ConflictException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import {
    type DetailLevel,
    GAME_MODES,
    type GameMode,
    type WrappedJobPayload,
    type WrappedJobStatus,
    type WrappedReview
} from '@osu-wrapped/contracts';
import { APP_CONFIG, type AppConfig } from '../../../common/env/config.js';
import { REDIS_QUEUE_CLIENT } from '../../../common/redis/redis.module.js';
import { ReleaseGateService } from '../../admin/release-gate.service.js';
import { SiteSettingsService } from '../../admin/site-settings.service.js';
import type { AuthSession } from '../../auth/session-crypto.js';
import { CommunityService } from '../../community/community.service.js';
import { OsuClientService } from '../../osu-api/osu-client.service.js';
import type { WrappedJobStatusWithReview } from '../sse/wrapped-sse.helpers.js';
import {
    WRAPPED_GENERATION_QUEUE,
    WRAP_SCHEMA_VERSION,
    isPositiveInt,
    wrapJobId
} from '../wrapped.constants.js';
import { enqueueOrAttachWrappedJob, resolveBullJobStatus } from './wrapped-queue-status.helpers.js';
import {
    assertWrappedGateOpen,
    enforceRefreshCooldown,
    grantLookupAccess,
    parseWrappedJobId,
    refreshReviewCommunityPercentages,
    resolveWrapTarget,
    verifyLookupGrant
} from './wrapped-queue.helpers.js';
import { type StoredWrappedReview, WrappedReviewRepository } from './wrapped-review.repository.js';

const REMOVABLE_STATES = new Set<string>(['waiting', 'delayed', 'paused', 'prioritized']);

function isUpgradableReview(existing: StoredWrappedReview | null): boolean {
    return Boolean(
        existing &&
        existing.schemaVersion === WRAP_SCHEMA_VERSION &&
        existing.essentialsOnly &&
        Array.isArray(existing.upgradeScores)
    );
}

export interface RequestWrapParams {
    session: AuthSession;
    mode?: GameMode;
    detail: DetailLevel;
    player?: string;
    playerLookup?: string;
}

export type RequestWrapOutcome =
    { kind: 'complete'; review: WrappedReview } | { kind: 'queued'; job: WrappedJobStatus };

@Injectable()
export class WrappedQueueService {
    constructor(
        @InjectQueue(WRAPPED_GENERATION_QUEUE)
        private readonly queue: Queue<WrappedJobPayload, WrappedReview>,
        @Inject(REDIS_QUEUE_CLIENT) private readonly queueRedis: Redis,
        @Inject(APP_CONFIG) private readonly config: AppConfig,
        @Inject(WrappedReviewRepository) private readonly reviewRepo: WrappedReviewRepository,
        @Inject(SiteSettingsService) private readonly siteSettings: SiteSettingsService,
        @Inject(ReleaseGateService) private readonly releaseGate: ReleaseGateService,
        @Inject(CommunityService) private readonly communityService: CommunityService,
        @Inject(OsuClientService) private readonly osuClient: OsuClientService
    ) {}

    assertJobOwnership(
        jobId: string,
        userId: number
    ): { year: number; userId: number; mode: GameMode } {
        const parsed = parseWrappedJobId(jobId);
        if (parsed.userId !== userId) {
            throw new ForbiddenException('You do not have access to this job.');
        }
        return parsed;
    }

    private async assertJobAccess(
        jobId: string,
        viewerUserId: number
    ): Promise<{ year: number; userId: number; mode: GameMode }> {
        try {
            return this.assertJobOwnership(jobId, viewerUserId);
        } catch (err) {
            if (err instanceof ForbiddenException) {
                const granted = await verifyLookupGrant({
                    queueRedis: this.queueRedis,
                    config: this.config,
                    jobId,
                    viewerUserId
                });
                if (granted) return granted;
            }
            throw err;
        }
    }

    async requestWrap(params: RequestWrapParams): Promise<RequestWrapOutcome> {
        const { targetUserId, mode, isLookup } = await resolveWrapTarget({
            session: params.session,
            mode: params.mode,
            rawLookup: params.playerLookup ?? params.player,
            config: this.config,
            osuClient: this.osuClient
        });
        const settings = await assertWrappedGateOpen({
            session: params.session,
            config: this.config,
            siteSettings: this.siteSettings,
            releaseGate: this.releaseGate
        });
        const year = this.config.wrappedYear;
        const existingReview = await this.reviewRepo.find(year, targetUserId, mode);
        if (
            existingReview &&
            existingReview.schemaVersion === WRAP_SCHEMA_VERSION &&
            (params.detail === 'essential' || !existingReview.essentialsOnly)
        ) {
            return {
                kind: 'complete',
                review: await refreshReviewCommunityPercentages(
                    existingReview.payload,
                    this.communityService
                )
            };
        }

        const jobId = wrapJobId(year, targetUserId, mode);
        const upgrade = params.detail === 'full' && isUpgradableReview(existingReview);

        const job = await enqueueOrAttachWrappedJob({
            queue: this.queue,
            queueRedis: this.queueRedis,
            jobId,
            year,
            mode,
            detail: params.detail,
            concurrency: this.config.wrapWorkerConcurrency,
            generationPaused: settings.generationPaused,
            buildPayload: () => ({
                year,
                userId: targetUserId,
                mode,
                detail: params.detail,
                ...(upgrade ? { upgrade: true } : {})
            })
        });
        if (isLookup && targetUserId !== params.session.userId) {
            await grantLookupAccess(this.queueRedis, jobId, params.session.userId);
        }
        return { kind: 'queued', job };
    }

    async getJobStatus(jobId: string, userId: number): Promise<WrappedJobStatusWithReview> {
        const parsed = await this.assertJobAccess(jobId, userId);
        return resolveBullJobStatus({
            queue: this.queue,
            queueRedis: this.queueRedis,
            jobId,
            parsed,
            reviewRepo: this.reviewRepo,
            communityService: this.communityService,
            concurrency: this.config.wrapWorkerConcurrency
        });
    }

    async refreshWrap(params: {
        session: AuthSession;
        mode: GameMode;
        upgrade: boolean;
    }): Promise<WrappedJobStatus> {
        const settings = await assertWrappedGateOpen({
            session: params.session,
            config: this.config,
            siteSettings: this.siteSettings,
            releaseGate: this.releaseGate
        });
        if (settings.generationPaused) {
            throw new ConflictException(
                'New Wraps are temporarily paused. Existing jobs can finish. Please try again later.'
            );
        }

        const year = this.config.wrappedYear;
        const userId = params.session.userId;
        const { mode, upgrade } = params;
        const canUpgrade =
            upgrade && isUpgradableReview(await this.reviewRepo.find(year, userId, mode));

        if (!canUpgrade) {
            await enforceRefreshCooldown({
                queueRedis: this.queueRedis,
                userId,
                mode,
                cooldownMinutes: this.config.wrapRefreshCooldownMinutes
            });
            await this.reviewRepo.invalidate(year, userId, mode);
        }

        return enqueueOrAttachWrappedJob({
            queue: this.queue,
            queueRedis: this.queueRedis,
            jobId: wrapJobId(year, userId, mode),
            year,
            mode,
            detail: 'full',
            concurrency: this.config.wrapWorkerConcurrency,
            generationPaused: false,
            buildPayload: () =>
                canUpgrade
                    ? { year, userId, mode, detail: 'full', upgrade: true }
                    : { year, userId, mode, detail: 'full', fresh: true, upgrade: false }
        });
    }

    async removeWaitingJobsForUser(userId: number): Promise<void> {
        if (!isPositiveInt(userId)) return;
        const year = this.config.wrappedYear;
        await Promise.all(
            GAME_MODES.map(async (mode) => {
                try {
                    const job = await this.queue.getJob(wrapJobId(year, userId, mode));
                    if (job && REMOVABLE_STATES.has(await job.getState())) {
                        await job.remove();
                    }
                } catch {
                    // Ignore race when job transitions to active during sign-out cleanup
                }
            })
        );
    }
}
