import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Job, JobsOptions, Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import type {
    DetailLevel,
    GameMode,
    WrappedJobPayload,
    WrappedJobStatus,
    WrappedReview
} from '@osu-wrapped/contracts';
import type { CommunityService } from '../../community/community.service.js';
import {
    WRAP_DOWNGRADE_REDIS_TTL_SEC,
    WRAP_SCHEMA_VERSION,
    wrapDowngradeKey,
    wrapProgressKey
} from '../wrapped.constants.js';
import {
    type WrappedJobStatusWithReview,
    buildActiveOrQueuedStatus,
    buildTerminalJobStatus,
    readJobProgress,
    resolveEffectiveJobDetail
} from './wrapped-queue-progress.helpers.js';
import { refreshReviewCommunityPercentages } from './wrapped-queue.helpers.js';
import type { WrappedReviewRepository } from './wrapped-review.repository.js';

export type { WrappedJobStatusWithReview };

const IN_FLIGHT_STATES = new Set<string>([
    'waiting',
    'active',
    'delayed',
    'prioritized',
    'waiting-children',
    'paused'
]);
const FINISHED_STATES = new Set<string>(['completed', 'failed']);
const DEFAULT_JOB_OPTS: JobsOptions = {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 3600 }
};

async function setDowngradeFlag(queueRedis: Redis, jobId: string): Promise<void> {
    if (queueRedis.status === 'wait') {
        await queueRedis.connect();
    }
    await queueRedis.set(wrapDowngradeKey(jobId), '1', 'EX', WRAP_DOWNGRADE_REDIS_TTL_SEC);
}

async function clearDowngradeFlag(queueRedis: Redis, jobId: string): Promise<void> {
    if (queueRedis.status === 'wait') {
        await queueRedis.connect().catch(() => undefined);
    }
    await queueRedis.del(wrapDowngradeKey(jobId)).catch(() => undefined);
}

async function applyEssentialDowngrade(opts: {
    queueRedis: Redis;
    job: Job<WrappedJobPayload, WrappedReview>;
    state: string;
    jobId: string;
    requestedDetail: DetailLevel;
}): Promise<void> {
    if (opts.job.data?.detail !== 'full' || opts.requestedDetail !== 'essential') {
        return;
    }
    if (opts.state === 'active') {
        await setDowngradeFlag(opts.queueRedis, opts.jobId);
        return;
    }
    const nextData: WrappedJobPayload = { ...opts.job.data, detail: 'essential' };
    try {
        await opts.job.updateData(nextData);
        opts.job.data = nextData;
        if ((await opts.job.getState()) === 'active') {
            await setDowngradeFlag(opts.queueRedis, opts.jobId);
        }
    } catch {
        await setDowngradeFlag(opts.queueRedis, opts.jobId);
    }
}

export async function enqueueOrAttachWrappedJob(opts: {
    queue: Queue<WrappedJobPayload, WrappedReview>;
    queueRedis: Redis;
    jobId: string;
    year: number;
    mode: GameMode;
    detail: DetailLevel;
    concurrency: number;
    generationPaused: boolean;
    buildPayload: () => WrappedJobPayload;
}): Promise<WrappedJobStatus> {
    const existingJob = await opts.queue.getJob(opts.jobId);
    const existingState = existingJob ? await existingJob.getState() : 'unknown';

    if (existingJob && IN_FLIGHT_STATES.has(existingState)) {
        await applyEssentialDowngrade({
            queueRedis: opts.queueRedis,
            job: existingJob,
            state: existingState,
            jobId: opts.jobId,
            requestedDetail: opts.detail
        });
        return buildActiveOrQueuedStatus({
            queue: opts.queue,
            queueRedis: opts.queueRedis,
            job: existingJob,
            state: existingState,
            mode: opts.mode,
            detail: opts.detail,
            year: opts.year,
            concurrency: opts.concurrency
        });
    }

    if (opts.generationPaused) {
        throw new ConflictException(
            'New Wraps are temporarily paused. Existing jobs can finish. Please try again later.'
        );
    }

    if (existingJob && FINISHED_STATES.has(existingState)) {
        try {
            await existingJob.remove();
            if (
                opts.queueRedis.status === 'wait' &&
                typeof opts.queueRedis.connect === 'function'
            ) {
                await opts.queueRedis.connect().catch(() => undefined);
            }
            await opts.queueRedis.del(wrapProgressKey(opts.jobId)).catch(() => undefined);
        } catch {
            // Ignore if job transitioned to active concurrently
        }
    }
    await clearDowngradeFlag(opts.queueRedis, opts.jobId);

    const job = await opts.queue.add('generate', opts.buildPayload(), {
        ...DEFAULT_JOB_OPTS,
        jobId: opts.jobId
    });
    return buildActiveOrQueuedStatus({
        queue: opts.queue,
        queueRedis: opts.queueRedis,
        job,
        state: await job.getState(),
        mode: opts.mode,
        detail: opts.detail,
        year: opts.year,
        concurrency: opts.concurrency
    });
}

export async function resolveBullJobStatus(opts: {
    queue: Queue<WrappedJobPayload, WrappedReview>;
    queueRedis: Redis;
    jobId: string;
    parsed: { year: number; userId: number; mode: GameMode };
    reviewRepo: WrappedReviewRepository;
    communityService: CommunityService;
    concurrency: number;
}): Promise<WrappedJobStatusWithReview> {
    const job = await opts.queue.getJob(opts.jobId);
    if (!job) {
        const stored = await opts.reviewRepo.find(
            opts.parsed.year,
            opts.parsed.userId,
            opts.parsed.mode
        );
        if (!stored || stored.schemaVersion !== WRAP_SCHEMA_VERSION) {
            throw new NotFoundException('Wrapped job not found.');
        }
        const review = await refreshReviewCommunityPercentages(
            stored.payload,
            opts.communityService
        );
        return buildTerminalJobStatus({
            jobId: opts.jobId,
            mode: opts.parsed.mode,
            detail: stored.essentialsOnly ? 'essential' : 'full',
            status: 'complete',
            progress: null,
            review
        });
    }

    const state = await job.getState();
    const mode = job.data?.mode ?? opts.parsed.mode;
    const detail = await resolveEffectiveJobDetail({
        queueRedis: opts.queueRedis,
        jobId: opts.jobId,
        jobDetail: job.data?.detail
    });
    if (state === 'completed') {
        const progress = await readJobProgress(opts.queueRedis, opts.jobId, job.progress);
        const hasReturn =
            job.returnvalue && typeof job.returnvalue === 'object' && 'user' in job.returnvalue;
        const review = hasReturn
            ? job.returnvalue
            : (await opts.reviewRepo.find(opts.parsed.year, opts.parsed.userId, opts.parsed.mode))
                  ?.payload;
        return buildTerminalJobStatus({
            jobId: opts.jobId,
            mode,
            detail: review?.essentialsOnly ? 'essential' : detail,
            status: 'complete',
            progress,
            review
        });
    }
    if (state === 'failed') {
        return buildTerminalJobStatus({
            jobId: opts.jobId,
            mode,
            detail,
            status: 'error',
            progress: await readJobProgress(opts.queueRedis, opts.jobId, job.progress),
            error: job.failedReason || 'Could not generate your Wrapped. Please try again shortly.'
        });
    }
    return buildActiveOrQueuedStatus({
        queue: opts.queue,
        queueRedis: opts.queueRedis,
        job,
        state,
        mode: opts.parsed.mode,
        detail,
        year: opts.parsed.year,
        concurrency: opts.concurrency
    });
}
