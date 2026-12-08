import { ApiError, type WrapJobOutcome } from '@/shared/api';
import {
    type GameMode,
    type WrappedJobRequest,
    type WrappedJobStage,
    type WrappedJobStatus,
    type WrappedReview
} from '@osu-wrapped/contracts';

export type WrapLoaderStatus = 'idle' | 'loading' | 'queued' | 'ready' | 'error';
export type WrapLoaderTransport = 'sse' | 'polling' | null;

export interface WrapLoaderError {
    message: string;
    status?: number;
    retryAfterSec?: number;
}

export interface WrapLoaderState {
    status: WrapLoaderStatus;
    review: WrappedReview | null;
    job: WrappedJobStatus | null;
    transport: WrapLoaderTransport;
    error: WrapLoaderError | null;
    refreshing: boolean;
}

export interface EventSourceLike {
    addEventListener(type: string, listener: (event: { data?: string }) => void): void;
    removeEventListener?(type: string, listener: (event: { data?: string }) => void): void;
    close(): void;
}

export interface WrapLoaderClient {
    requestWrap(body: WrappedJobRequest, signal?: AbortSignal): Promise<WrapJobOutcome>;
    getJobStatus(
        jobId: string,
        signal?: AbortSignal
    ): Promise<WrappedJobStatus & { review?: WrappedReview }>;
    getJobEventsUrl(jobId: string): string;
    refreshWrap(
        body: { mode: GameMode; upgrade: boolean },
        signal?: AbortSignal
    ): Promise<WrappedJobStatus>;
}

export const INITIAL_WRAP_LOADER_STATE: WrapLoaderState = {
    status: 'idle',
    review: null,
    job: null,
    transport: null,
    error: null,
    refreshing: false
};

export const TERMINAL_HTTP_STATUSES = new Set([400, 401, 403, 404, 409, 423, 429]);
export const MAX_TRANSIENT_POLL_ERRORS = 3;

const VALID_STAGES = new Set<WrappedJobStage>(['core', 'enrich', 'compute', 'persist']);

/** Check if an error is a cancelled AbortError. */
export function isAbortError(error: unknown): boolean {
    return error instanceof Error && error.name === 'AbortError';
}

/** Convert an API or runtime error into structured user-facing WrapLoaderError state. */
export function toWrapLoaderError(error: unknown): WrapLoaderError {
    if (error instanceof ApiError) {
        const hasRetryText =
            error.retryAfterSec === undefined ||
            error.message.includes(String(error.retryAfterSec));
        const message = hasRetryText
            ? error.message
            : `${error.message} Try again in ${error.retryAfterSec}s.`;
        return {
            message,
            status: error.status,
            ...(error.retryAfterSec !== undefined ? { retryAfterSec: error.retryAfterSec } : {})
        };
    }
    if (error instanceof Error && error.message) {
        return { message: error.message };
    }
    return { message: 'Unable to load your Wrapped right now. Please try again.' };
}

/** Parse a JSON payload from an EventSource message frame safely. */
export function parseSsePayload(rawData: unknown): Record<string, unknown> | null {
    if (typeof rawData !== 'string' || !rawData) {
        return null;
    }
    try {
        const parsed = JSON.parse(rawData) as unknown;
        return parsed && typeof parsed === 'object' && 'type' in parsed
            ? (parsed as Record<string, unknown>)
            : null;
    } catch {
        return null;
    }
}

function readNullableNumber(value: unknown, fallback: number | null): number | null {
    return typeof value === 'number' || value === null ? value : fallback;
}

/** Apply a `queued` or `progress` SSE frame update onto the current WrappedJobStatus. */
export function mergeJobFromSseFrame(
    current: WrappedJobStatus,
    frame: Record<string, unknown>
): WrappedJobStatus {
    const totalQueued =
        typeof frame.totalQueued === 'number' ? frame.totalQueued : current.totalQueued;
    const estimatedWaitSec = readNullableNumber(frame.estimatedWaitSec, current.estimatedWaitSec);

    if (frame.type === 'queued') {
        const position = readNullableNumber(frame.position, current.position);
        const progress =
            frame.progress && typeof frame.progress === 'object'
                ? (frame.progress as WrappedJobStatus['progress'])
                : current.progress;
        return { ...current, status: 'queued', position, totalQueued, estimatedWaitSec, progress };
    }

    const position = readNullableNumber(frame.position, 0);
    const stage =
        typeof frame.stage === 'string' && VALID_STAGES.has(frame.stage as WrappedJobStage)
            ? (frame.stage as WrappedJobStage)
            : (current.progress?.stage ?? 'core');
    const checks = Array.isArray(frame.checks)
        ? (frame.checks as NonNullable<WrappedJobStatus['progress']>['checks'])
        : (current.progress?.checks ?? []);
    const message = typeof frame.message === 'string' ? frame.message : current.progress?.message;

    return {
        ...current,
        status: position !== null && position > 0 ? 'queued' : 'active',
        position,
        totalQueued,
        estimatedWaitSec,
        progress: { stage, checks, ...(message ? { message } : {}) }
    };
}

/** Build an Error object from a terminal SSE error frame payload. */
export function errorFromSseFrame(frame: Record<string, unknown>): WrapLoaderError {
    return {
        message:
            typeof frame.message === 'string' && frame.message
                ? frame.message
                : 'Could not generate your Wrapped.',
        ...(typeof frame.statusCode === 'number' ? { status: frame.statusCode } : {}),
        ...(typeof frame.retryAfterSec === 'number' ? { retryAfterSec: frame.retryAfterSec } : {})
    };
}
