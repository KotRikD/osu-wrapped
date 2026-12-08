import { HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Redis } from 'ioredis';
import {
    type WrappedJobProgress,
    WrappedJobProgressSchema,
    type WrappedJobSseEvent,
    type WrappedJobStatus,
    type WrappedReview
} from '@osu-wrapped/contracts';

export const SSE_HEARTBEAT_INTERVAL_MS = 15_000;
export const WRAPPED_SSE_HEARTBEAT_MS = Symbol('WRAPPED_SSE_HEARTBEAT_MS');

const TERMINAL_SSE_TYPES = new Set<string>(['complete', 'error']);

export type WrappedJobStatusWithReview = WrappedJobStatus & { review?: WrappedReview };

export function computeAdaptiveRetryAfterSec(
    status: 'queued' | 'active',
    position: number | null
): number {
    if (status === 'active') return 3;
    const pos = position ?? 1;
    if (pos <= 5) return 5;
    if (pos <= 15) return 10;
    if (pos <= 30) return 20;
    return 30;
}

export function computeEstimatedWaitSec(
    status: 'queued' | 'active',
    position: number | null,
    concurrency: number,
    avgJobDurationSec = 18
): number {
    const avg = Math.min(180, Math.max(3, Math.round(avgJobDurationSec)));
    if (status === 'active') return Math.max(3, Math.round(avg * 0.5));
    const width = Math.max(1, concurrency);
    const wave = Math.ceil(Math.max(1, position ?? 1) / width);
    return Math.max(3, wave * avg);
}

export function parseProgressSnapshot(
    raw: string | null,
    jobProgress: unknown
): WrappedJobProgress | null {
    if (raw) {
        try {
            const parsed = WrappedJobProgressSchema.safeParse(JSON.parse(raw));
            if (parsed.success) return parsed.data;
        } catch {
            // Fall through to BullMQ job.progress fallback
        }
    }
    if (jobProgress && typeof jobProgress === 'object') {
        const parsed = WrappedJobProgressSchema.safeParse(jobProgress);
        if (parsed.success) return parsed.data;
    }
    return null;
}

export function toInitialSseEvent(status: WrappedJobStatusWithReview): WrappedJobSseEvent {
    if (status.status === 'complete') {
        const review = status.review ?? status.result;
        if (review) {
            return { type: 'complete', jobId: status.jobId, review };
        }
        return {
            type: 'error',
            jobId: status.jobId,
            message: 'Wrapped result unavailable. Please retry.'
        };
    }
    if (status.status === 'error') {
        return {
            type: 'error',
            jobId: status.jobId,
            message: status.error || 'Could not generate your Wrapped. Please try again shortly.'
        };
    }
    if (status.status === 'active' && status.progress) {
        return {
            type: 'progress',
            jobId: status.jobId,
            stage: status.progress.stage,
            ...(status.progress.message ? { message: status.progress.message } : {}),
            checks: status.progress.checks,
            position: status.position,
            totalQueued: status.totalQueued,
            estimatedWaitSec: status.estimatedWaitSec
        };
    }
    return {
        type: 'queued',
        jobId: status.jobId,
        position: status.position ?? 0,
        totalQueued: status.totalQueued,
        estimatedWaitSec: status.estimatedWaitSec,
        ...(status.progress ? { progress: status.progress } : {})
    };
}

function applySseHeaders(res: Response): void {
    res.status(HttpStatus.OK);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
    }
}

function parseSseEventType(rawMessage: string): string | null {
    try {
        const parsed = JSON.parse(rawMessage) as { type?: unknown };
        return typeof parsed?.type === 'string' ? parsed.type : null;
    } catch {
        return null;
    }
}

export interface StreamJobEventsOptions {
    req: Request;
    res: Response;
    queueRedis: Redis;
    channel: string;
    initialEvent: WrappedJobSseEvent;
    recheckStatus?: () => Promise<WrappedJobStatusWithReview>;
    heartbeatMs?: number;
}

async function runPostSubscribeRecheck(opts: {
    recheckStatus?: () => Promise<WrappedJobStatusWithReview>;
    res: Response;
    isClosed: () => boolean;
    cleanup: () => void;
}): Promise<boolean> {
    if (!opts.recheckStatus || opts.isClosed()) {
        return opts.isClosed();
    }
    try {
        const latest = await opts.recheckStatus();
        if (opts.isClosed() || opts.res.writableEnded) {
            return true;
        }
        if (latest.status === 'complete' || latest.status === 'error') {
            opts.res.write(`data: ${JSON.stringify(toInitialSseEvent(latest))}\n\n`);
            opts.cleanup();
            return true;
        }
    } catch {
        // Keep Pub/Sub subscription and heartbeat active on transient recheck errors
    }
    return opts.isClosed();
}

export async function streamWrappedJobEvents(options: StreamJobEventsOptions): Promise<void> {
    const { req, res, queueRedis, channel, initialEvent } = options;
    const heartbeatMs = Math.max(10, options.heartbeatMs ?? SSE_HEARTBEAT_INTERVAL_MS);

    applySseHeaders(res);
    res.write(`data: ${JSON.stringify(initialEvent)}\n\n`);

    if (TERMINAL_SSE_TYPES.has(initialEvent.type) || req.destroyed || res.writableEnded) {
        if (!res.writableEnded) res.end();
        return;
    }

    const subscriber = queueRedis.duplicate();
    let closed = false;
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    const onMessage = (msgChannel: string, message: string): void => {
        if (closed || msgChannel !== channel) return;
        const eventType = parseSseEventType(message);
        if (!eventType) return;
        if (!res.writableEnded) {
            res.write(`data: ${message}\n\n`);
        }
        if (TERMINAL_SSE_TYPES.has(eventType)) {
            cleanup();
        }
    };

    const cleanup = (): void => {
        if (closed) return;
        closed = true;
        if (heartbeat) {
            clearInterval(heartbeat);
            heartbeat = null;
        }
        req.off?.('close', cleanup);
        res.off?.('close', cleanup);
        subscriber.off?.('message', onMessage);
        subscriber.unsubscribe(channel).catch(() => undefined);
        try {
            subscriber.disconnect();
        } catch {
            // Ignore disconnect errors on already-closed clients
        }
        if (!res.writableEnded) {
            res.end();
        }
    };

    subscriber.on?.('error', () => undefined);
    req.on?.('close', cleanup);
    res.on?.('close', cleanup);
    subscriber.on('message', onMessage);

    try {
        if (subscriber.status === 'wait' && typeof subscriber.connect === 'function') {
            await subscriber.connect();
        }
        if (closed) return;
        await subscriber.subscribe(channel);
    } catch {
        cleanup();
        return;
    }

    if (
        closed ||
        req.destroyed ||
        res.writableEnded ||
        (await runPostSubscribeRecheck({
            recheckStatus: options.recheckStatus,
            res,
            isClosed: () => closed || Boolean(req.destroyed) || res.writableEnded,
            cleanup
        }))
    ) {
        cleanup();
        return;
    }

    heartbeat = setInterval(() => {
        if (!closed && !res.writableEnded) {
            res.write(': ping\n\n');
        }
    }, heartbeatMs);
}
