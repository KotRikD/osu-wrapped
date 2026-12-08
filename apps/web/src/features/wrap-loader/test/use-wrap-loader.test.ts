import { loadDemoGlobal, loadDemoReview, resolveDemoAudioUrl } from '@/entities/wrapped-review';
import { ApiError, type WrapJobOutcome } from '@/shared/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    GAME_MODES,
    GlobalStatsResponseSchema,
    type WrappedJobStatus,
    type WrappedReview,
    WrappedReviewSchema
} from '@osu-wrapped/contracts';
import {
    type EventSourceLike,
    type WrapLoaderClient,
    type WrapLoaderState,
    createWrapLoaderController
} from '../model/wrap-loader-controller';

class FakeEventSource implements EventSourceLike {
    readonly url: string;
    closed = false;
    private listeners = new Map<string, Set<(event: { data?: string }) => void>>();

    constructor(url: string) {
        this.url = url;
    }

    addEventListener(type: string, listener: (event: { data?: string }) => void): void {
        let bucket = this.listeners.get(type);
        if (!bucket) {
            bucket = new Set();
            this.listeners.set(type, bucket);
        }
        bucket.add(listener);
    }

    removeEventListener(type: string, listener: (event: { data?: string }) => void): void {
        this.listeners.get(type)?.delete(listener);
    }

    emitMessage(payload: unknown): void {
        if (this.closed) return;
        const data = JSON.stringify(payload);
        for (const listener of this.listeners.get('message') ?? []) {
            listener({ data });
        }
    }

    emitError(): void {
        if (this.closed) return;
        for (const listener of this.listeners.get('error') ?? []) {
            listener({});
        }
    }

    close(): void {
        this.closed = true;
    }
}

function makeReview(mode: WrappedReview['mode'] = 'osu', username = 'peppy'): WrappedReview {
    return {
        year: 2026,
        mode,
        generatedAt: '2026-12-01T00:00:00.000Z',
        user: { id: 2, username, avatar: null, country: 'AU', pp: 5000, rank: 1000 },
        months: Array.from({ length: 12 }, (_, month) => ({
            month,
            count: 10,
            available: true
        })),
        playcount: 120,
        replayViews: 15,
        medals: 3,
        accuracy: 98.5,
        combo: 500,
        comboScoreId: 1001,
        comboScore: null,
        favoriteMod: { mods: ['HD'], count: 5, total: 10 },
        modUsage: [{ mod: 'HD', count: 5, total: 10, percentage: 50, rank: 1 }],
        club: null,
        top: [],
        mappers: [],
        artists: [],
        uniqueCounts: { mappers: 1, artists: 1, beatmaps: 1, mapsets: 1 },
        skillsets: { status: 'ready', total: 10, checked: 10, tagged: 5, rows: [] },
        beatmapAverages: {
            total: 10,
            mode,
            metrics: {
                stars: { base: { value: 6, count: 10 } },
                ar: { base: { value: 9.2, count: 10 } },
                hp: { base: { value: 5.5, count: 10 } },
                bpm: { base: { value: 180, count: 10 } },
                od: { base: { value: 8.5, count: 10 } },
                length: { base: { value: 120, count: 10 } },
                cs: { base: { value: 4, count: 10 } }
            }
        },
        favoriteScoreMaps: { mappers: [], artists: [] },
        sampleCount: 10,
        passedCount: 10,
        coverage: '10 scores'
    };
}

function makeJob(overrides: Partial<WrappedJobStatus> = {}): WrappedJobStatus {
    return {
        jobId: 'wrap:2026:2:osu',
        mode: 'osu',
        detail: 'full',
        status: 'queued',
        position: 3,
        totalQueued: 12,
        estimatedWaitSec: 30,
        progress: null,
        retryAfterSec: 2,
        ...overrides
    };
}

describe('createWrapLoaderController', () => {
    let sources: FakeEventSource[];

    beforeEach(() => {
        sources = [];
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    function createDeps(overrides: Partial<WrapLoaderClient> = {}) {
        const client: WrapLoaderClient = {
            requestWrap: vi.fn<WrapLoaderClient['requestWrap']>(),
            getJobStatus: vi.fn<WrapLoaderClient['getJobStatus']>(),
            getJobEventsUrl: (jobId: string) =>
                `/api/wrapped/jobs/${encodeURIComponent(jobId)}/events`,
            refreshWrap: vi.fn<WrapLoaderClient['refreshWrap']>(),
            ...overrides
        };
        const createEventSource = vi.fn((url: string) => {
            const es = new FakeEventSource(url);
            sources.push(es);
            return es;
        });
        const controller = createWrapLoaderController({
            client,
            createEventSource,
            pollIntervalMs: 1000
        });
        return { client, createEventSource, controller };
    }

    it('transitions directly to ready on immediate 200 cached review without opening EventSource', async () => {
        const review = makeReview('osu', 'cachedPlayer');
        const { client, createEventSource, controller } = createDeps({
            requestWrap: vi.fn(async (): Promise<WrapJobOutcome> => ({ kind: 'complete', review }))
        });

        await controller.load({ mode: 'osu', detail: 'full' });

        const state = controller.getState();
        expect(state.status).toBe('ready');
        expect(state.review).toEqual(review);
        expect(state.job).toBeNull();
        expect(state.transport).toBeNull();
        expect(state.error).toBeNull();
        expect(createEventSource).not.toHaveBeenCalled();
        expect(client.getJobStatus).not.toHaveBeenCalled();
    });

    it('opens EventSource on 202 queued response, applies queued/progress events, and resolves on complete', async () => {
        const review = makeReview('taiko', 'ssePlayer');
        const initialJob = makeJob({
            jobId: 'wrap:2026:2:taiko',
            mode: 'taiko',
            position: 4,
            totalQueued: 10
        });
        const { createEventSource, controller } = createDeps({
            requestWrap: vi.fn(async () => ({ kind: 'queued' as const, job: initialJob }))
        });

        await controller.load({ mode: 'taiko', detail: 'full' });

        expect(controller.getState().status).toBe('queued');
        expect(controller.getState().transport).toBe('sse');
        expect(createEventSource).toHaveBeenCalledWith(
            '/api/wrapped/jobs/wrap%3A2026%3A2%3Ataiko/events'
        );
        expect(sources).toHaveLength(1);

        sources[0].emitMessage({
            type: 'queued',
            jobId: initialJob.jobId,
            position: 2,
            totalQueued: 9,
            estimatedWaitSec: 15
        });
        expect(controller.getState().job?.position).toBe(2);
        expect(controller.getState().job?.totalQueued).toBe(9);
        expect(controller.getState().job?.estimatedWaitSec).toBe(15);

        sources[0].emitMessage({
            type: 'progress',
            jobId: initialJob.jobId,
            stage: 'enrich',
            message: 'Enriching tags...',
            position: 0,
            totalQueued: 9,
            checks: [{ name: 'Community user tags', complete: false, checked: 5, total: 10 }]
        });
        expect(controller.getState().job?.progress?.stage).toBe('enrich');
        expect(controller.getState().job?.progress?.checks).toEqual([
            { name: 'Community user tags', complete: false, checked: 5, total: 10 }
        ]);

        sources[0].emitMessage({
            type: 'complete',
            jobId: initialJob.jobId,
            review
        });

        const finalState = controller.getState();
        expect(finalState.status).toBe('ready');
        expect(finalState.review).toEqual(review);
        expect(finalState.error).toBeNull();
        expect(sources[0].closed).toBe(true);
    });

    it('transitions queued job (position: 4) to active (position: 0) when a progress SSE frame omits position', async () => {
        const initialJob = makeJob({
            jobId: 'wrap:2026:2:osu',
            mode: 'osu',
            status: 'queued',
            position: 4,
            totalQueued: 10
        });
        const { controller } = createDeps({
            requestWrap: vi.fn(async () => ({ kind: 'queued' as const, job: initialJob }))
        });

        await controller.load({ mode: 'osu', detail: 'full' });
        expect(controller.getState().job?.status).toBe('queued');
        expect(controller.getState().job?.position).toBe(4);

        sources[0].emitMessage({
            type: 'progress',
            jobId: initialJob.jobId,
            stage: 'core',
            message: 'Fetching player profile and top plays...',
            checks: []
        });

        expect(controller.getState().status).toBe('queued');
        expect(controller.getState().job?.status).toBe('active');
        expect(controller.getState().job?.position).toBe(0);
        expect(controller.getState().job?.progress?.stage).toBe('core');
        expect(controller.getState().job?.progress?.message).toBe(
            'Fetching player profile and top plays...'
        );
    });

    it('fetches getJobStatus if complete SSE frame omits review', async () => {
        const review = makeReview('fruits', 'omittedReviewPlayer');
        const initialJob = makeJob({ jobId: 'wrap:2026:2:fruits', mode: 'fruits' });
        const getJobStatus = vi.fn(async () => ({
            ...initialJob,
            status: 'complete' as const,
            position: null,
            totalQueued: 0,
            estimatedWaitSec: null,
            review
        }));
        const { controller } = createDeps({
            requestWrap: vi.fn(async () => ({ kind: 'queued' as const, job: initialJob })),
            getJobStatus
        });

        await controller.load({ mode: 'fruits', detail: 'full' });
        sources[0].emitMessage({ type: 'complete', jobId: initialJob.jobId });

        await vi.runAllTimersAsync();

        expect(getJobStatus).toHaveBeenCalledWith(initialJob.jobId, expect.any(AbortSignal));
        expect(controller.getState().status).toBe('ready');
        expect(controller.getState().review).toEqual(review);
    });

    it('falls back to polling when EventSource emits error before completion (Review Focus #5)', async () => {
        const review = makeReview('mania', 'fallbackPlayer');
        const initialJob = makeJob({ jobId: 'wrap:2026:2:mania', mode: 'mania', position: 2 });
        const getJobStatus = vi
            .fn<WrapLoaderClient['getJobStatus']>()
            .mockResolvedValueOnce({
                ...initialJob,
                status: 'active',
                position: 0,
                progress: {
                    stage: 'compute',
                    checks: [{ name: 'Ranked dates', complete: true, checked: 10, total: 10 }]
                }
            })
            .mockResolvedValueOnce({
                ...initialJob,
                status: 'complete',
                position: null,
                totalQueued: 0,
                estimatedWaitSec: null,
                review
            });

        const { controller } = createDeps({
            requestWrap: vi.fn(async () => ({ kind: 'queued' as const, job: initialJob })),
            getJobStatus
        });

        await controller.load({ mode: 'mania', detail: 'full' });
        expect(controller.getState().transport).toBe('sse');

        sources[0].emitError();

        expect(sources[0].closed).toBe(true);
        expect(controller.getState().transport).toBe('polling');
        expect(controller.getState().status).toBe('queued');

        await vi.advanceTimersByTimeAsync(1000);
        expect(getJobStatus).toHaveBeenCalledTimes(1);
        expect(controller.getState().status).toBe('queued');
        expect(controller.getState().job?.progress?.stage).toBe('compute');

        await vi.advanceTimersByTimeAsync(1000);
        expect(getJobStatus).toHaveBeenCalledTimes(2);
        expect(controller.getState().status).toBe('ready');
        expect(controller.getState().review).toEqual(review);

        await vi.advanceTimersByTimeAsync(5000);
        expect(getJobStatus).toHaveBeenCalledTimes(2);
    });

    it('aborts in-flight AbortController, closes EventSource, and ignores stale responses on mode switch, refresh, and reset', async () => {
        const firstSignals: AbortSignal[] = [];
        let resolveFirstRequest!: (outcome: WrapJobOutcome) => void;

        const requestWrap = vi.fn((body: { mode?: string }, signal?: AbortSignal) => {
            if (signal) firstSignals.push(signal);
            if (body.mode === 'osu') {
                return new Promise<WrapJobOutcome>((resolve) => {
                    resolveFirstRequest = resolve;
                });
            }
            return Promise.resolve<WrapJobOutcome>({
                kind: 'queued',
                job: makeJob({ jobId: 'wrap:2026:2:taiko', mode: 'taiko' })
            });
        });

        const refreshReview = makeReview('taiko', 'refreshed');
        const refreshWrap = vi.fn(async () =>
            makeJob({ jobId: 'wrap:2026:2:taiko', mode: 'taiko', position: 1 })
        );
        const getJobStatus = vi.fn(async () =>
            makeJob({ jobId: 'wrap:2026:2:taiko', mode: 'taiko', status: 'active', position: 0 })
        );

        const { controller } = createDeps({ requestWrap, refreshWrap, getJobStatus });

        const firstLoad = controller.load({ mode: 'osu', detail: 'full' });
        expect(firstSignals[0]?.aborted).toBe(false);

        await controller.load({ mode: 'taiko', detail: 'full' });
        expect(firstSignals[0]?.aborted).toBe(true);

        // Stale resolution from osu must not overwrite taiko state
        resolveFirstRequest({ kind: 'complete', review: makeReview('osu', 'stale') });
        await firstLoad;
        expect(controller.getState().status).toBe('queued');
        expect(controller.getState().job?.mode).toBe('taiko');

        const taikoEs = sources[0];
        taikoEs.emitError();
        expect(controller.getState().transport).toBe('polling');

        await controller.refresh('taiko', true);
        expect(refreshWrap).toHaveBeenCalledWith(
            { mode: 'taiko', upgrade: true },
            expect.any(AbortSignal)
        );
        expect(sources).toHaveLength(2);
        expect(sources[1].closed).toBe(false);

        const snapshots: WrapLoaderState[] = [];
        const unsubscribe = controller.subscribe((s) => snapshots.push(s));

        controller.reset();
        expect(sources[1].closed).toBe(true);
        expect(controller.getState().status).toBe('idle');
        expect(controller.getState().review).toBeNull();
        expect(controller.getState().job).toBeNull();
        expect(controller.getState().transport).toBeNull();

        await vi.advanceTimersByTimeAsync(5000);
        expect(getJobStatus).not.toHaveBeenCalled();

        sources[1].emitMessage({
            type: 'complete',
            jobId: 'wrap:2026:2:taiko',
            review: refreshReview
        });
        expect(controller.getState().status).toBe('idle');
        unsubscribe();
    });

    it('handles 423, 409, 429 retryAfterSec, and SSE error events cleanly and stops polling', async () => {
        const { controller, client } = createDeps();

        vi.mocked(client.requestWrap).mockRejectedValueOnce(
            new ApiError(423, 'osu! Wrapped is under maintenance.')
        );
        await controller.load({ mode: 'osu', detail: 'full' });
        expect(controller.getState().status).toBe('error');
        expect(controller.getState().error).toMatchObject({
            status: 423,
            message: 'osu! Wrapped is under maintenance.'
        });

        vi.mocked(client.requestWrap).mockRejectedValueOnce(
            new ApiError(409, 'New Wraps are temporarily paused.')
        );
        await controller.load({ mode: 'osu', detail: 'full' });
        expect(controller.getState().status).toBe('error');
        expect(controller.getState().error).toMatchObject({
            status: 409,
            message: 'New Wraps are temporarily paused.'
        });

        vi.mocked(client.refreshWrap).mockRejectedValueOnce(
            new ApiError(429, 'Please wait before refreshing your Wrapped again.', 45)
        );
        await controller.refresh('osu', false);
        expect(controller.getState().status).toBe('error');
        expect(controller.getState().refreshing).toBe(false);
        expect(controller.getState().error?.status).toBe(429);
        expect(controller.getState().error?.retryAfterSec).toBe(45);
        expect(controller.getState().error?.message).toContain('45');

        const queuedJob = makeJob({ jobId: 'wrap:2026:2:osu', mode: 'osu' });
        vi.mocked(client.requestWrap).mockResolvedValueOnce({ kind: 'queued', job: queuedJob });
        await controller.load({ mode: 'osu', detail: 'full' });
        sources[0].emitMessage({
            type: 'error',
            jobId: queuedJob.jobId,
            message: 'osu! API failed during generation.',
            statusCode: 502
        });
        expect(controller.getState().status).toBe('error');
        expect(controller.getState().error).toMatchObject({
            status: 502,
            message: 'osu! API failed during generation.'
        });
        expect(sources[0].closed).toBe(true);
        await vi.advanceTimersByTimeAsync(5000);
        expect(client.getJobStatus).not.toHaveBeenCalled();
    });
});

describe('offline demo loaders', () => {
    it('loads valid WrappedReview and GlobalStatsResponse across all 4 modes with zero remote or API URLs', () => {
        const forbiddenUrl = (value: string | null | undefined) =>
            typeof value === 'string' &&
            (value.startsWith('/api/') ||
                value.includes('assets.ppy.sh') ||
                value.includes('a.ppy.sh'));

        for (const mode of GAME_MODES) {
            const review = loadDemoReview(mode);
            expect(() => WrappedReviewSchema.parse(review)).not.toThrow();
            expect(review.mode).toBe(mode);
            expect(review.demo).toBe(true);
            expect(review.user.avatar).toBeUndefined();

            for (const score of review.top) {
                expect(forbiddenUrl(score.cover)).toBe(false);
            }
            for (const artist of review.artists) {
                expect(forbiddenUrl(artist.cover)).toBe(false);
                expect(forbiddenUrl(artist.demoImage)).toBe(false);
            }
            expect(forbiddenUrl(review.rarestMedal?.image)).toBe(false);
            expect(
                forbiddenUrl(
                    review.mapping?.status === 'ready' ? review.mapping.mostPopular?.cover : null
                )
            ).toBe(false);
            if (review.mapping?.status === 'ready' && review.mapping.mostPopular?.previewUrl) {
                expect(resolveDemoAudioUrl(review.mapping.mostPopular.previewUrl)).toMatch(
                    /^\/sounds\/demo\/[a-z0-9]+\.ogg$/
                );
            }

            const global = loadDemoGlobal(mode);
            expect(() => GlobalStatsResponseSchema.parse(global)).not.toThrow();
            expect(global.mode).toBe(mode);
            for (const score of global.top) {
                expect(forbiddenUrl(score.cover)).toBe(false);
            }
            for (const set of global.popularBeatmapsets ?? []) {
                expect(forbiddenUrl(set.cover)).toBe(false);
            }
        }
    });
});
