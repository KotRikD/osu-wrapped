import { Processor, WorkerHost } from '@nestjs/bullmq';
import { HttpException, Inject, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { type Job, UnrecoverableError } from 'bullmq';
import type { Redis } from 'ioredis';
import {
    type WrappedJobPayload,
    WrappedJobPayloadSchema,
    type WrappedJobProgress,
    type WrappedJobSseEvent,
    type WrappedReview
} from '@osu-wrapped/contracts';
import { APP_CONFIG, type AppConfig } from '../../../common/env/config.js';
import { REDIS_QUEUE_CLIENT } from '../../../common/redis/redis.module.js';
import {
    WRAPPED_GENERATION_QUEUE,
    WRAP_AVG_DURATION_KEY,
    WRAP_AVG_DURATION_TTL_SEC,
    WRAP_PROGRESS_REDIS_TTL_SEC,
    wrapEventsChannel,
    wrapJobId,
    wrapProgressKey
} from '../wrapped.constants.js';
import { WrappedGenerationPipeline } from './wrapped-generation.pipeline.js';

function classifyError(err: unknown): {
    message: string;
    statusCode?: number;
    unrecoverable: boolean;
} {
    if (err instanceof UnrecoverableError) {
        return { message: err.message, statusCode: 400, unrecoverable: true };
    }
    if (err instanceof HttpException) {
        const statusCode = err.getStatus();
        const unrecoverable = statusCode === 400 || statusCode === 404;
        return { message: err.message, statusCode, unrecoverable };
    }
    return {
        message: 'Could not generate your Wrapped. Please try again shortly.',
        unrecoverable: false
    };
}

@Processor(WRAPPED_GENERATION_QUEUE, { concurrency: 2 })
export class WrappedGenerationProcessor extends WorkerHost implements OnApplicationBootstrap {
    private readonly logger = new Logger(WrappedGenerationProcessor.name);

    constructor(
        @Inject(WrappedGenerationPipeline) private readonly pipeline: WrappedGenerationPipeline,
        @Inject(REDIS_QUEUE_CLIENT) private readonly queueRedis: Redis,
        @Inject(APP_CONFIG) private readonly config: AppConfig
    ) {
        super();
    }

    onApplicationBootstrap(): void {
        try {
            this.worker.concurrency = this.config.wrapWorkerConcurrency;
        } catch {
            // Worker instance is not attached when invoked directly in unit tests.
        }
    }

    private async ensureQueueConnected(): Promise<void> {
        if (this.queueRedis.status === 'wait' && typeof this.queueRedis.connect === 'function') {
            await this.queueRedis.connect().catch(() => undefined);
        }
    }

    private async publishEvent(
        job: Job<WrappedJobPayload>,
        jobId: string,
        event: WrappedJobSseEvent
    ): Promise<void> {
        await this.ensureQueueConnected();
        if (event.type === 'progress') {
            const progress: WrappedJobProgress = {
                stage: event.stage,
                ...(event.message ? { message: event.message } : {}),
                checks: event.checks ?? []
            };
            await this.queueRedis
                .set(
                    wrapProgressKey(jobId),
                    JSON.stringify(progress),
                    'EX',
                    WRAP_PROGRESS_REDIS_TTL_SEC
                )
                .catch(() => undefined);
            await job.updateProgress(progress).catch(() => undefined);
        } else if (event.type === 'complete') {
            const progress: WrappedJobProgress = {
                stage: 'persist',
                message: 'Your Wrapped is ready!',
                checks: []
            };
            await this.queueRedis
                .set(
                    wrapProgressKey(jobId),
                    JSON.stringify(progress),
                    'EX',
                    WRAP_PROGRESS_REDIS_TTL_SEC
                )
                .catch(() => undefined);
        }
        await this.queueRedis
            .publish(wrapEventsChannel(jobId), JSON.stringify(event))
            .catch(() => undefined);
    }

    private async recordDurationEwma(durationMs: number): Promise<void> {
        const sampleSec = Math.min(180, Math.max(2, durationMs / 1000));
        try {
            await this.ensureQueueConnected();
            const raw = await this.queueRedis.get(WRAP_AVG_DURATION_KEY);
            const prev = raw ? Number(raw) : Number.NaN;
            const next =
                Number.isFinite(prev) && prev > 0 ? prev * 0.7 + sampleSec * 0.3 : sampleSec;
            await this.queueRedis.set(
                WRAP_AVG_DURATION_KEY,
                next.toFixed(1),
                'EX',
                WRAP_AVG_DURATION_TTL_SEC
            );
        } catch {
            // Best-effort EWMA update for wait-time estimation
        }
    }

    async process(job: Job<WrappedJobPayload>): Promise<WrappedReview> {
        const parsed = WrappedJobPayloadSchema.safeParse(job.data);
        if (!parsed.success) {
            throw new UnrecoverableError('Invalid Wrapped job payload.');
        }
        const payload = parsed.data;
        const jobId = job.id ?? wrapJobId(payload.year, payload.userId, payload.mode);
        const startedAt = Date.now();
        this.logger.log(`Processing job ${jobId} (mode=${payload.mode}, detail=${payload.detail})`);

        try {
            const review = await this.pipeline.execute(payload, {
                onProgress: (event) => this.publishEvent(job, jobId, event)
            });
            const elapsedMs = Date.now() - startedAt;
            await this.recordDurationEwma(elapsedMs);
            this.logger.log(`Completed job ${jobId} in ${elapsedMs}ms`);
            return review;
        } catch (err) {
            const { message, statusCode, unrecoverable } = classifyError(err);
            const maxAttempts = job.opts?.attempts ?? 1;
            const isFinalAttempt = unrecoverable || job.attemptsMade + 1 >= maxAttempts;
            if (isFinalAttempt) {
                await this.ensureQueueConnected();
                const errorEvent: WrappedJobSseEvent = {
                    type: 'error',
                    jobId,
                    message,
                    ...(statusCode ? { statusCode } : {})
                };
                await this.queueRedis
                    .publish(wrapEventsChannel(jobId), JSON.stringify(errorEvent))
                    .catch(() => undefined);
            }
            const errName = err instanceof Error ? err.name : 'UnknownError';
            this.logger.warn(`Job ${jobId} failed (${errName})`);
            if (unrecoverable) {
                throw new UnrecoverableError(message);
            }
            throw err;
        }
    }
}
