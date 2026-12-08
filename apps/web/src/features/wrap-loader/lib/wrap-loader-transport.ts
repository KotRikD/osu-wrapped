import {
    type WrappedJobStatus,
    type WrappedReview,
    WrappedReviewSchema
} from '@osu-wrapped/contracts';
import {
    type EventSourceLike,
    MAX_TRANSIENT_POLL_ERRORS,
    TERMINAL_HTTP_STATUSES,
    type WrapLoaderClient,
    type WrapLoaderError,
    errorFromSseFrame,
    isAbortError,
    mergeJobFromSseFrame,
    parseSsePayload,
    toWrapLoaderError
} from './wrap-loader-helpers';

export interface TransportCallbacks {
    isCurrent: () => boolean;
    getCurrentJob: () => WrappedJobStatus | null;
    onQueuedUpdate: (job: WrappedJobStatus, transport?: 'sse' | 'polling') => void;
    onReady: (review: WrappedReview) => void;
    onError: (error: WrapLoaderError) => void;
}

export interface ActiveTransport {
    stop: () => void;
}

/** Start polling `client.getJobStatus` on a timer until terminal completion or fatal error. */
export function startJobPolling(
    client: WrapLoaderClient,
    initialJob: WrappedJobStatus,
    signal: AbortSignal,
    options: { pollIntervalMs?: number; callbacks: TransportCallbacks }
): ActiveTransport {
    const { callbacks, pollIntervalMs } = options;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let transientErrors = 0;

    const clearTimer = () => {
        if (pollTimer !== null) {
            clearTimeout(pollTimer);
            pollTimer = null;
        }
    };

    const stop = () => {
        stopped = true;
        clearTimer();
    };

    const schedule = (job: WrappedJobStatus) => {
        if (stopped || !callbacks.isCurrent()) return;
        const delayMs =
            pollIntervalMs ?? Math.max(1000, Math.min(30_000, (job.retryAfterSec ?? 2) * 1000));
        pollTimer = setTimeout(() => {
            pollTimer = null;
            runPoll(job).catch(() => undefined);
        }, delayMs);
    };

    const handlePollOutcome = (next: WrappedJobStatus & { review?: WrappedReview }) => {
        if (next.status === 'complete') {
            const resolved = next.review ?? next.result;
            if (resolved) {
                callbacks.onReady(WrappedReviewSchema.parse(resolved));
            } else {
                callbacks.onError({ message: 'Wrapped result unavailable. Please retry.' });
            }
            return;
        }
        if (next.status === 'error') {
            callbacks.onError({
                message: next.error || 'Could not generate your Wrapped. Please try again.',
                ...(next.retryAfterSec !== undefined ? { retryAfterSec: next.retryAfterSec } : {})
            });
            return;
        }
        callbacks.onQueuedUpdate(next, 'polling');
        schedule(next);
    };

    const runPoll = async (fallbackJob: WrappedJobStatus) => {
        if (stopped || !callbacks.isCurrent()) return;
        try {
            const next = await client.getJobStatus(fallbackJob.jobId, signal);
            if (stopped || !callbacks.isCurrent()) return;
            transientErrors = 0;
            handlePollOutcome(next);
        } catch (error) {
            if (stopped || isAbortError(error) || !callbacks.isCurrent()) return;
            const loaderErr = toWrapLoaderError(error);
            transientErrors += 1;
            const fatal =
                TERMINAL_HTTP_STATUSES.has(loaderErr.status ?? 0) ||
                transientErrors >= MAX_TRANSIENT_POLL_ERRORS;
            if (!fatal) {
                schedule(callbacks.getCurrentJob() ?? fallbackJob);
                return;
            }
            callbacks.onError(loaderErr);
        }
    };

    schedule(initialJob);
    return { stop };
}

/** Fetch final status when an SSE `complete` frame omits the `review` payload. */
export async function fetchCompletedStatus(
    client: WrapLoaderClient,
    job: WrappedJobStatus,
    signal: AbortSignal,
    callbacks: TransportCallbacks
): Promise<ActiveTransport | null> {
    try {
        const next = await client.getJobStatus(job.jobId, signal);
        if (!callbacks.isCurrent()) return null;
        const resolved = next.review ?? next.result;
        if (next.status === 'complete' && resolved) {
            callbacks.onReady(WrappedReviewSchema.parse(resolved));
            return null;
        }
        if (next.status === 'error') {
            callbacks.onError({
                message: next.error || 'Could not generate your Wrapped. Please try again.'
            });
            return null;
        }
        callbacks.onQueuedUpdate(next, 'polling');
        return startJobPolling(client, next, signal, { callbacks });
    } catch (error) {
        if (!isAbortError(error) && callbacks.isCurrent()) {
            callbacks.onError(toWrapLoaderError(error));
        }
        return null;
    }
}

/** Open an SSE stream for a queued job and transparently fall back to polling on error. */
export function startJobSse(
    client: WrapLoaderClient,
    initialJob: WrappedJobStatus,
    signal: AbortSignal,
    options: {
        createEventSource: (url: string) => EventSourceLike;
        pollIntervalMs?: number;
        callbacks: TransportCallbacks;
    }
): ActiveTransport {
    const { createEventSource, pollIntervalMs, callbacks } = options;
    let source: EventSourceLike | null = createEventSource(
        client.getJobEventsUrl(initialJob.jobId)
    );
    let fallbackPoll: ActiveTransport | null = null;
    let stopped = false;

    const stop = () => {
        stopped = true;
        if (source) {
            source.close();
            source = null;
        }
        fallbackPoll?.stop();
        fallbackPoll = null;
    };

    source.addEventListener('message', (event) => {
        if (stopped || !callbacks.isCurrent()) return;
        const frame = parseSsePayload(event.data);
        if (!frame) return;
        const current = callbacks.getCurrentJob() ?? initialJob;

        if (frame.type === 'queued' || frame.type === 'progress') {
            callbacks.onQueuedUpdate(mergeJobFromSseFrame(current, frame), 'sse');
            return;
        }
        if (frame.type === 'complete') {
            source?.close();
            source = null;
            const parsed = WrappedReviewSchema.safeParse(frame.review);
            if (parsed.success) {
                callbacks.onReady(parsed.data);
            } else {
                fetchCompletedStatus(client, current, signal, callbacks)
                    .then((poll) => {
                        if (!stopped) fallbackPoll = poll;
                    })
                    .catch(() => undefined);
            }
            return;
        }
        if (frame.type === 'error') {
            callbacks.onError(errorFromSseFrame(frame));
        }
    });

    source.addEventListener('error', () => {
        if (stopped || !callbacks.isCurrent() || !source) return;
        source.close();
        source = null;
        const current = callbacks.getCurrentJob() ?? initialJob;
        callbacks.onQueuedUpdate(current, 'polling');
        fallbackPoll = startJobPolling(client, current, signal, { pollIntervalMs, callbacks });
    });

    return { stop };
}
