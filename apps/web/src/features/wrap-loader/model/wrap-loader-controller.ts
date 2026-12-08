import { apiClient } from '@/shared/api';
import {
    type GameMode,
    type WrappedJobRequest,
    type WrappedJobStatus,
    WrappedJobStatusSchema,
    type WrappedReview
} from '@osu-wrapped/contracts';
import {
    type EventSourceLike,
    INITIAL_WRAP_LOADER_STATE,
    type WrapLoaderClient,
    type WrapLoaderError,
    type WrapLoaderState,
    type WrapLoaderStatus,
    type WrapLoaderTransport,
    isAbortError,
    toWrapLoaderError
} from '../lib/wrap-loader-helpers';
import {
    type ActiveTransport,
    type TransportCallbacks,
    startJobPolling,
    startJobSse
} from '../lib/wrap-loader-transport';

export type {
    EventSourceLike,
    WrapLoaderClient,
    WrapLoaderError,
    WrapLoaderState,
    WrapLoaderStatus,
    WrapLoaderTransport
};

export interface WrapLoaderControllerOptions {
    client?: WrapLoaderClient;
    createEventSource?: ((url: string) => EventSourceLike) | null;
    pollIntervalMs?: number;
}

export interface WrapLoaderController {
    getState(): WrapLoaderState;
    subscribe(listener: (state: WrapLoaderState) => void): () => void;
    load(request: WrappedJobRequest): Promise<void>;
    refresh(mode: GameMode, upgrade?: boolean): Promise<void>;
    reset(): void;
    dispose(): void;
}

function defaultEventSourceFactory(): ((url: string) => EventSourceLike) | null {
    return typeof EventSource === 'undefined' ? null : (url: string) => new EventSource(url);
}

class WrapLoaderMachine implements WrapLoaderController {
    private readonly client: WrapLoaderClient;
    private readonly createEventSource: ((url: string) => EventSourceLike) | null;
    private readonly pollIntervalMs?: number;
    private state: WrapLoaderState = { ...INITIAL_WRAP_LOADER_STATE };
    private activeOpId = 0;
    private disposed = false;
    private abortController: AbortController | null = null;
    private activeTransport: ActiveTransport | null = null;
    private readonly listeners = new Set<(next: WrapLoaderState) => void>();

    constructor(options: WrapLoaderControllerOptions) {
        this.client = options.client ?? apiClient;
        this.createEventSource =
            options.createEventSource === undefined
                ? defaultEventSourceFactory()
                : options.createEventSource;
        this.pollIntervalMs = options.pollIntervalMs;
    }

    getState(): WrapLoaderState {
        return this.state;
    }

    subscribe(listener: (state: WrapLoaderState) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    async load(request: WrappedJobRequest): Promise<void> {
        if (this.disposed) return;
        const { opId, signal } = this.beginOperation(false);
        try {
            const outcome = await this.client.requestWrap(request, signal);
            if (!this.isCurrent(opId)) return;
            if (outcome.kind === 'complete') {
                this.transitionReady(outcome.review, opId);
                return;
            }
            this.observeJob(outcome.job, opId, signal);
        } catch (error) {
            if (!isAbortError(error)) this.transitionError(toWrapLoaderError(error), opId);
        }
    }

    async refresh(mode: GameMode, upgrade = false): Promise<void> {
        if (this.disposed) return;
        const { opId, signal } = this.beginOperation(true);
        try {
            const job = await this.client.refreshWrap({ mode, upgrade }, signal);
            if (this.isCurrent(opId)) this.observeJob(job, opId, signal);
        } catch (error) {
            if (!isAbortError(error)) this.transitionError(toWrapLoaderError(error), opId);
        }
    }

    reset(): void {
        if (this.disposed) return;
        this.activeOpId += 1;
        this.cleanupOperation();
        this.setState({ ...INITIAL_WRAP_LOADER_STATE });
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.activeOpId += 1;
        this.cleanupOperation();
        this.listeners.clear();
    }

    private isCurrent(opId: number): boolean {
        return !this.disposed && opId === this.activeOpId;
    }

    private setState(next: WrapLoaderState): void {
        this.state = next;
        for (const listener of this.listeners) listener(this.state);
    }

    private cleanupOperation(): void {
        this.activeTransport?.stop();
        this.activeTransport = null;
        this.abortController?.abort();
        this.abortController = null;
    }

    private beginOperation(refreshing: boolean): { opId: number; signal: AbortSignal } {
        this.activeOpId += 1;
        this.cleanupOperation();
        this.abortController = new AbortController();
        this.setState({
            status: 'loading',
            review: refreshing ? this.state.review : null,
            job: null,
            transport: null,
            error: null,
            refreshing
        });
        return { opId: this.activeOpId, signal: this.abortController.signal };
    }

    private transitionReady(review: WrappedReview, opId: number): void {
        if (!this.isCurrent(opId)) return;
        this.cleanupOperation();
        this.setState({
            status: 'ready',
            review,
            job: null,
            transport: this.state.transport,
            error: null,
            refreshing: false
        });
    }

    private transitionError(error: WrapLoaderError, opId: number): void {
        if (!this.isCurrent(opId)) return;
        this.cleanupOperation();
        this.setState({
            status: 'error',
            review: this.state.review,
            job: this.state.job,
            transport: this.state.transport,
            error,
            refreshing: false
        });
    }

    private observeJob(job: WrappedJobStatus, opId: number, signal: AbortSignal): void {
        if (!this.isCurrent(opId)) return;
        const validJob = WrappedJobStatusSchema.parse(job);
        if (validJob.status === 'complete' && validJob.result) {
            this.transitionReady(validJob.result, opId);
            return;
        }
        if (validJob.status === 'error') {
            this.transitionError(
                { message: validJob.error || 'Could not generate your Wrapped.' },
                opId
            );
            return;
        }

        const callbacks: TransportCallbacks = {
            isCurrent: () => this.isCurrent(opId),
            getCurrentJob: () => this.state.job,
            onQueuedUpdate: (nextJob, transport) =>
                this.setState({
                    ...this.state,
                    status: 'queued',
                    job: nextJob,
                    transport: transport ?? this.state.transport
                }),
            onReady: (review) => this.transitionReady(review, opId),
            onError: (err) => this.transitionError(err, opId)
        };

        const initialTransport: WrapLoaderTransport = this.createEventSource ? 'sse' : 'polling';
        this.setState({
            status: 'queued',
            review: null,
            job: validJob,
            transport: initialTransport,
            error: null,
            refreshing: false
        });
        this.activeTransport = this.createEventSource
            ? startJobSse(this.client, validJob, signal, {
                  createEventSource: this.createEventSource,
                  pollIntervalMs: this.pollIntervalMs,
                  callbacks
              })
            : startJobPolling(this.client, validJob, signal, {
                  pollIntervalMs: this.pollIntervalMs,
                  callbacks
              });
    }
}

/**
 * Create a framework-agnostic state machine controller for Wrapped loading,
 * managing SSE job streaming with automatic polling fallback and cancellation.
 */
export function createWrapLoaderController(
    options: WrapLoaderControllerOptions = {}
): WrapLoaderController {
    return new WrapLoaderMachine(options);
}
