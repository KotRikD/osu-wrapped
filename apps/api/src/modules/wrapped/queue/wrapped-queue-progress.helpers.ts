import type { Job, JobState, Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import type {
    DetailLevel,
    GameMode,
    WrappedJobCheck,
    WrappedJobPayload,
    WrappedJobProgress,
    WrappedJobStatus,
    WrappedReview
} from '@osu-wrapped/contracts';
import {
    computeAdaptiveRetryAfterSec,
    computeEstimatedWaitSec,
    parseProgressSnapshot
} from '../sse/wrapped-sse.helpers.js';
import {
    WRAP_AVG_DURATION_KEY,
    wrapDowngradeKey,
    wrapJobId,
    wrapProgressKey
} from '../wrapped.constants.js';

export type WrappedJobStatusWithReview = WrappedJobStatus & { review?: WrappedReview };

export function buildTerminalJobStatus(opts: {
    jobId: string;
    mode: GameMode;
    detail: DetailLevel;
    status: 'complete' | 'error';
    progress: WrappedJobProgress | null;
    review?: WrappedReview;
    error?: string;
}): WrappedJobStatusWithReview {
    return {
        jobId: opts.jobId,
        mode: opts.mode,
        detail: opts.detail,
        status: opts.status,
        position: null,
        totalQueued: 0,
        estimatedWaitSec: null,
        progress: opts.progress,
        ...(opts.review ? { result: opts.review, review: opts.review } : {}),
        ...(opts.error ? { error: opts.error } : {})
    };
}

export async function readJobProgress(
    queueRedis: Redis,
    jobId: string,
    jobProgress: unknown
): Promise<WrappedJobProgress | null> {
    try {
        if (queueRedis.status === 'wait') {
            await queueRedis.connect();
        }
        const raw = await queueRedis.get(wrapProgressKey(jobId));
        return parseProgressSnapshot(raw, jobProgress);
    } catch {
        return parseProgressSnapshot(null, jobProgress);
    }
}

export async function computeQueuePosition(
    queue: Queue<WrappedJobPayload, WrappedReview>,
    jobId: string,
    state: JobState | 'unknown'
): Promise<{ position: number; totalQueued: number }> {
    const counts = await queue.getJobCounts(
        'waiting',
        'paused',
        'delayed',
        'prioritized',
        'active'
    );
    const waitingCount = (counts.waiting ?? 0) + (counts.paused ?? 0);
    const totalQueued = Math.max(
        1,
        waitingCount + (counts.delayed ?? 0) + (counts.prioritized ?? 0) + (counts.active ?? 0)
    );
    if (state === 'active') return { position: 0, totalQueued };
    if (state === 'delayed') {
        const delayed = await queue.getDelayed(0, -1);
        const idx = delayed.findIndex((j) => j.id === jobId);
        return { position: waitingCount + (idx >= 0 ? idx + 1 : 1), totalQueued };
    }
    const waiting = await queue.getWaiting(0, -1);
    const idx = waiting.findIndex((j) => j.id === jobId);
    return { position: idx >= 0 ? idx + 1 : 1, totalQueued };
}

export async function hasActiveDowngradeFlag(queueRedis: Redis, jobId: string): Promise<boolean> {
    try {
        if (queueRedis.status === 'wait') {
            await queueRedis.connect();
        }
        return (await queueRedis.get(wrapDowngradeKey(jobId))) === '1';
    } catch {
        return false;
    }
}

export async function resolveEffectiveJobDetail(opts: {
    queueRedis: Redis;
    jobId: string;
    jobDetail?: DetailLevel;
    fallback?: DetailLevel;
}): Promise<DetailLevel> {
    if (opts.jobDetail === 'essential') return 'essential';
    if (await hasActiveDowngradeFlag(opts.queueRedis, opts.jobId)) return 'essential';
    return opts.jobDetail ?? opts.fallback ?? 'full';
}

async function readAvgJobDurationSec(queueRedis: Redis): Promise<number> {
    try {
        if (queueRedis.status === 'wait' && typeof queueRedis.connect === 'function') {
            await queueRedis.connect();
        }
        const raw = await queueRedis.get(WRAP_AVG_DURATION_KEY);
        const parsed = raw ? Number(raw) : Number.NaN;
        return Number.isFinite(parsed) && parsed > 0 ? parsed : 18;
    } catch {
        return 18;
    }
}

export async function buildActiveOrQueuedStatus(opts: {
    queue: Queue<WrappedJobPayload, WrappedReview>;
    queueRedis: Redis;
    job: Job<WrappedJobPayload, WrappedReview>;
    state: JobState | 'unknown';
    mode: GameMode;
    detail: DetailLevel;
    year: number;
    concurrency: number;
}): Promise<WrappedJobStatus> {
    const jobId = opts.job.id ?? wrapJobId(opts.year, opts.job.data.userId, opts.mode);
    const [{ position, totalQueued }, progress, detail, avgDurationSec] = await Promise.all([
        computeQueuePosition(opts.queue, jobId, opts.state),
        readJobProgress(opts.queueRedis, jobId, opts.job.progress),
        resolveEffectiveJobDetail({
            queueRedis: opts.queueRedis,
            jobId,
            jobDetail: opts.job.data?.detail,
            fallback: opts.detail
        }),
        readAvgJobDurationSec(opts.queueRedis)
    ]);
    const status = opts.state === 'active' ? 'active' : 'queued';
    return {
        jobId,
        mode: opts.job.data?.mode ?? opts.mode,
        detail,
        status,
        position,
        totalQueued,
        estimatedWaitSec: computeEstimatedWaitSec(
            status,
            position,
            opts.concurrency,
            avgDurationSec
        ),
        progress,
        retryAfterSec: computeAdaptiveRetryAfterSec(status, position)
    };
}

export function createEnrichProgressEmitter(
    emitChecks: (checks: WrappedJobCheck[]) => Promise<void>
): {
    updateSets: (checked: number, total: number) => void;
    updateAttrs: (checked: number, total: number) => void;
} {
    let setsChecked = 0;
    let setsTotal = 0;
    let attrsChecked = 0;
    let attrsTotal = 0;
    let lastEmittedAt = 0;

    const flush = (force: boolean) => {
        const now = Date.now();
        if (!force && now - lastEmittedAt < 750) return;
        lastEmittedAt = now;
        const checks: WrappedJobCheck[] = [];
        if (setsTotal > 0) {
            checks.push({
                name: 'Beatmap metadata & tags',
                complete: setsChecked >= setsTotal,
                checked: setsChecked,
                total: setsTotal
            });
        }
        if (attrsTotal > 0) {
            checks.push({
                name: 'Mod-adjusted attributes',
                complete: attrsChecked >= attrsTotal,
                checked: attrsChecked,
                total: attrsTotal
            });
        }
        emitChecks(checks).catch(() => undefined);
    };

    return {
        updateSets: (checked, total) => {
            setsChecked = checked;
            setsTotal = total;
            flush(checked === total);
        },
        updateAttrs: (checked, total) => {
            attrsChecked = checked;
            attrsTotal = total;
            flush(checked === total);
        }
    };
}
