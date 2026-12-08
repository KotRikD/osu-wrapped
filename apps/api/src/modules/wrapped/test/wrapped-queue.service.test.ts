import { BullModule, getQueueToken } from '@nestjs/bullmq';
import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    HttpException,
    HttpStatus,
    Module,
    NotFoundException
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { NestFactory } from '@nestjs/core';
import type { Job, JobState, JobsOptions, Queue } from 'bullmq';
import type { Request, Response } from 'express';
import type { Redis } from 'ioredis';
import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    type GameMode,
    type WrappedJobPayload,
    WrappedJobRequestSchema,
    type WrappedJobSseEvent,
    WrappedJobSseEventSchema,
    WrappedRefreshRequestSchema,
    type WrappedReview
} from '@osu-wrapped/contracts';
import { AppModule } from '../../../app.module.js';
import { DrizzleModule } from '../../../common/drizzle/drizzle.module.js';
import { type AppConfig, createDefaultAppConfig } from '../../../common/env/config.js';
import { EnvModule } from '../../../common/env/env.module.js';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import { RedisModule } from '../../../common/redis/redis.module.js';
import { OriginGuard } from '../../../common/security/origin.guard.js';
import { RATE_LIMIT_METADATA_KEY } from '../../../common/security/rate-limit.guard.js';
import { SecurityModule } from '../../../common/security/security.module.js';
import { AdminModule } from '../../admin/admin.module.js';
import type { ReleaseGateService } from '../../admin/release-gate.service.js';
import type { SiteSettingsService } from '../../admin/site-settings.service.js';
import { AuthController } from '../../auth/auth.controller.js';
import { AuthModule } from '../../auth/auth.module.js';
import { type AuthSession, SESSION_COOKIE_NAME, SessionCrypto } from '../../auth/session-crypto.js';
import { SessionGuard } from '../../auth/session.guard.js';
import { CommunityModule } from '../../community/community.module.js';
import { CommunityService } from '../../community/community.service.js';
import { OsuApiModule } from '../../osu-api/osu-api.module.js';
import type {
    OsuClientService,
    OsuJsonFetchOptions,
    OsuJsonResponse
} from '../../osu-api/osu-client.service.js';
import { InMemoryRedis } from '../../osu-api/test/in-memory-redis.js';
import { WrappedQueueService } from '../queue/wrapped-queue.service.js';
import {
    type StoredWrappedReview,
    WrappedReviewRepository
} from '../queue/wrapped-review.repository.js';
import { SSE_HEARTBEAT_INTERVAL_MS } from '../sse/wrapped-sse.helpers.js';
import {
    WRAPPED_GENERATION_QUEUE,
    WRAP_SCHEMA_VERSION,
    wrapDowngradeKey,
    wrapEventsChannel,
    wrapJobId,
    wrapProgressKey
} from '../wrapped.constants.js';
import { WrappedController } from '../wrapped.controller.js';
import { WrappedModule } from '../wrapped.module.js';
import { createInMemoryWrappedDb } from './in-memory-wrapped-db.js';

const TEST_SECRET = 'wrapped-queue-test-secret-32-chars-min';
const RELEASE_AT = '2026-11-29T00:00:00.000Z';

class TestSubscriberClient extends EventEmitter {
    status: Redis['status'] = 'wait';
    readonly subscribedChannels = new Set<string>();
    readonly unsubscribedChannels: string[] = [];
    disconnected = false;
    connectCalls = 0;

    constructor(private readonly channels: Map<string, Set<TestSubscriberClient>>) {
        super();
    }

    async connect(): Promise<void> {
        this.connectCalls++;
        this.status = 'ready';
    }

    async subscribe(...channels: string[]): Promise<number> {
        if (this.status === 'wait') {
            await this.connect();
        }
        for (const ch of channels) {
            this.subscribedChannels.add(ch);
            let subs = this.channels.get(ch);
            if (!subs) {
                subs = new Set();
                this.channels.set(ch, subs);
            }
            subs.add(this);
        }
        return this.subscribedChannels.size;
    }

    async unsubscribe(...channels: string[]): Promise<number> {
        const targets = channels.length > 0 ? channels : [...this.subscribedChannels];
        for (const ch of targets) {
            this.subscribedChannels.delete(ch);
            this.unsubscribedChannels.push(ch);
            this.channels.get(ch)?.delete(this);
        }
        return this.subscribedChannels.size;
    }

    disconnect(): void {
        this.disconnected = true;
        this.status = 'end';
        for (const ch of this.subscribedChannels) {
            this.channels.get(ch)?.delete(this);
        }
        this.subscribedChannels.clear();
    }
}

class TestPubSubRedis extends InMemoryRedis {
    private readonly pubsubChannels = new Map<string, Set<TestSubscriberClient>>();
    private readonly expiriesMs = new Map<string, number>();
    readonly subscribers: TestSubscriberClient[] = [];

    override async set(
        key: string,
        value: string,
        ...args: Array<string | number>
    ): Promise<'OK' | null> {
        const res = await super.set(key, value, ...args);
        if (res === 'OK') {
            let ttlMs: number | null = null;
            for (let i = 0; i < args.length; i++) {
                const flag = String(args[i]).toUpperCase();
                if (flag === 'EX') ttlMs = Number(args[++i]) * 1000;
                else if (flag === 'PX') ttlMs = Number(args[++i]);
            }
            if (ttlMs !== null) {
                this.expiriesMs.set(key, Date.now() + ttlMs);
            } else {
                this.expiriesMs.delete(key);
            }
        }
        return res;
    }

    async ttl(key: string): Promise<number> {
        const val = await this.get(key);
        if (val === null) return -2;
        const exp = this.expiriesMs.get(key);
        if (exp === undefined) return -1;
        return Math.max(0, Math.ceil((exp - Date.now()) / 1000));
    }

    duplicate(): Redis {
        const sub = new TestSubscriberClient(this.pubsubChannels);
        this.subscribers.push(sub);
        return sub as unknown as Redis;
    }

    async publish(channel: string, message: string): Promise<number> {
        const subs = this.pubsubChannels.get(channel);
        if (!subs) return 0;
        for (const sub of [...subs]) {
            sub.emit('message', channel, message);
        }
        return subs.size;
    }
}

interface StoredQueueEntry {
    id: string;
    name: string;
    data: WrappedJobPayload;
    opts: JobsOptions;
    state: JobState;
    progress: unknown;
    returnvalue: WrappedReview | undefined;
    failedReason: string;
    order: number;
}

class InMemoryBullQueue {
    private readonly entries = new Map<string, StoredQueueEntry>();
    private seq = 0;
    addCalls = 0;
    removeCalls: string[] = [];
    updateDataCalls: Array<{ id: string; data: WrappedJobPayload }> = [];

    private toJob(entry: StoredQueueEntry): Job<WrappedJobPayload, WrappedReview> {
        const entries = this.entries;
        const removeCalls = this.removeCalls;
        const updateDataCalls = this.updateDataCalls;
        return {
            id: entry.id,
            name: entry.name,
            data: entry.data,
            opts: entry.opts,
            progress: entry.progress as Job['progress'],
            returnvalue: entry.returnvalue as WrappedReview,
            failedReason: entry.failedReason,
            async getState(): Promise<JobState | 'unknown'> {
                return entries.get(entry.id)?.state ?? 'unknown';
            },
            async updateData(data: WrappedJobPayload): Promise<void> {
                const current = entries.get(entry.id);
                if (!current) return;
                current.data = data;
                updateDataCalls.push({ id: entry.id, data });
            },
            async remove(): Promise<void> {
                const current = entries.get(entry.id);
                if (!current) return;
                if (current.state === 'active') {
                    throw new Error(`Job ${entry.id} is locked by a worker`);
                }
                removeCalls.push(entry.id);
                entries.delete(entry.id);
            }
        } as unknown as Job<WrappedJobPayload, WrappedReview>;
    }

    setJobState(jobId: string, state: JobState, extras?: Partial<StoredQueueEntry>): void {
        const entry = this.entries.get(jobId);
        if (!entry) throw new Error(`Missing job ${jobId}`);
        entry.state = state;
        if (extras) Object.assign(entry, extras);
    }

    hasJob(jobId: string): boolean {
        return this.entries.has(jobId);
    }

    async getJob(jobId: string): Promise<Job<WrappedJobPayload, WrappedReview> | undefined> {
        const entry = this.entries.get(jobId);
        return entry ? this.toJob(entry) : undefined;
    }

    async add(
        name: string,
        data: WrappedJobPayload,
        opts: JobsOptions = {}
    ): Promise<Job<WrappedJobPayload, WrappedReview>> {
        if (opts.jobId?.includes(':')) {
            throw new Error('Custom Id cannot contain :');
        }
        this.addCalls++;
        const id = opts.jobId ?? `auto-${++this.seq}`;
        const existing = this.entries.get(id);
        if (existing) {
            return this.toJob(existing);
        }
        const entry: StoredQueueEntry = {
            id,
            name,
            data,
            opts,
            state: opts.delay && opts.delay > 0 ? 'delayed' : 'waiting',
            progress: 0,
            returnvalue: undefined,
            failedReason: '',
            order: ++this.seq
        };
        this.entries.set(id, entry);
        return this.toJob(entry);
    }

    async remove(jobId: string): Promise<number> {
        const entry = this.entries.get(jobId);
        if (!entry || entry.state === 'active') return 0;
        this.removeCalls.push(jobId);
        this.entries.delete(jobId);
        return 1;
    }

    async getJobCounts(...types: string[]): Promise<Record<string, number>> {
        const wanted =
            types.length > 0 ? types : ['waiting', 'paused', 'delayed', 'prioritized', 'active'];
        const counts: Record<string, number> = {};
        for (const t of wanted) counts[t] = 0;
        for (const entry of this.entries.values()) {
            if (entry.state in counts) {
                counts[entry.state] = (counts[entry.state] ?? 0) + 1;
            }
        }
        return counts;
    }

    async getWaiting(start = 0, end = -1): Promise<Job<WrappedJobPayload, WrappedReview>[]> {
        const list = [...this.entries.values()]
            .filter((e) => e.state === 'waiting')
            .sort((a, b) => a.order - b.order)
            .map((e) => this.toJob(e));
        return end === -1 ? list.slice(start) : list.slice(start, end + 1);
    }

    async getDelayed(start = 0, end = -1): Promise<Job<WrappedJobPayload, WrappedReview>[]> {
        const list = [...this.entries.values()]
            .filter((e) => e.state === 'delayed')
            .sort((a, b) => a.order - b.order)
            .map((e) => this.toJob(e));
        return end === -1 ? list.slice(start) : list.slice(start, end + 1);
    }

    asQueue(): Queue<WrappedJobPayload, WrappedReview> {
        return this as unknown as Queue<WrappedJobPayload, WrappedReview>;
    }
}

function createConfig(overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        ...createDefaultAppConfig(),
        wrappedYear: 2026,
        ownerOsuUserId: 7933825,
        releaseAt: RELEASE_AT,
        sessionSecret: TEST_SECRET,
        clubTrackingSecret: TEST_SECRET,
        siteUrl: 'https://wrapped.kotworks.cyou',
        siteOrigin: 'https://wrapped.kotworks.cyou',
        wrapWorkerConcurrency: 2,
        wrapCacheTtlHours: 24,
        wrapRefreshCooldownMinutes: 15,
        localPlayerLookup: false,
        ...overrides
    };
}

function makeSession(userId = 1001, overrides: Partial<AuthSession> = {}): AuthSession {
    return {
        kind: 'session',
        userId,
        username: `Player${userId}`,
        playmode: 'osu',
        token: `user-token-${userId}`,
        exp: Date.now() + 3600_000,
        ...overrides
    };
}

function makeReview(
    userId = 1001,
    mode: GameMode = 'osu',
    overrides: Partial<WrappedReview> = {}
): WrappedReview {
    return {
        year: 2026,
        mode,
        generatedAt: '2026-12-01T00:00:00.000Z',
        schemaVersion: WRAP_SCHEMA_VERSION,
        essentialsOnly: false,
        user: { id: userId, username: `Player${userId}` },
        months: [{ month: 0, count: 10, available: true }],
        playcount: 500,
        replayViews: 12,
        medals: 3,
        accuracy: 98.4,
        combo: 950,
        comboScoreId: 1,
        comboScore: null,
        favoriteMod: { mods: ['HD'], count: 20, total: 50 },
        modUsage: [],
        club: {
            id: 'hardmode',
            baseStrength: 80,
            evidenceCount: 20,
            evidenceWeight: 1,
            strength: 80,
            reason: 'HR plays',
            support: 1,
            total: 20,
            provisional: false,
            sampleNote: null,
            secondary: null,
            matches: []
        },
        clubCommunity: { status: 'collecting', minimum: 1 },
        top: [],
        mappers: [],
        artists: [],
        uniqueCounts: { mappers: 5, artists: 5, beatmaps: 10, mapsets: 10 },
        skillsets: { status: 'ready', total: 10, checked: 10, tagged: 5, rows: [] },
        beatmapAverages: {
            total: 10,
            mode,
            metrics: {
                stars: { base: { value: 6, count: 10 } },
                ar: { base: { value: 9.2, count: 10 } },
                hp: { base: { value: 5.5, count: 10 } },
                bpm: { base: { value: 185, count: 10 } },
                od: { base: { value: 8.5, count: 10 } },
                length: { base: { value: 140, count: 10 } },
                cs: { base: { value: 4, count: 10 } }
            }
        },
        favoriteScoreMaps: { mappers: [], artists: [] },
        sampleCount: 10,
        passedCount: 10,
        coverage: '100%',
        mapping: {
            status: 'ready',
            genreCount: 2,
            created: 3,
            totalPlays: 500,
            ranked: 1,
            mostPopular: null,
            community: { status: 'collecting', minimum: 1 }
        },
        ...overrides
    };
}

function makeStoredReview(overrides: Partial<StoredWrappedReview> = {}): StoredWrappedReview {
    const userId = overrides.userId ?? 1001;
    const mode = overrides.mode ?? 'osu';
    const essentialsOnly = overrides.essentialsOnly ?? false;
    const schemaVersion = overrides.schemaVersion ?? WRAP_SCHEMA_VERSION;
    const now = new Date('2026-12-01T00:00:00.000Z');
    return {
        year: 2026,
        userId,
        mode,
        schemaVersion,
        essentialsOnly,
        payload: makeReview(userId, mode, { schemaVersion, essentialsOnly }),
        upgradeScores: null,
        generatedAt: now,
        expiresAt: new Date(now.getTime() + 24 * 3600 * 1000),
        updatedAt: now,
        ...overrides
    };
}

function createMockSseTransport() {
    const req = new EventEmitter() as EventEmitter & { destroyed?: boolean };
    const headers: Record<string, string | string[]> = {};
    const chunks: string[] = [];
    let statusCode = 200;
    let ended = false;

    const res = new EventEmitter() as EventEmitter & {
        statusCode: number;
        writableEnded: boolean;
        status(code: number): unknown;
        setHeader(name: string, value: string | string[]): unknown;
        getHeader(name: string): string | string[] | undefined;
        flushHeaders(): void;
        write(chunk: string): boolean;
        end(chunk?: string): void;
    };
    res.statusCode = 200;
    Object.defineProperty(res, 'writableEnded', { get: () => ended });
    res.status = (code: number) => {
        statusCode = code;
        res.statusCode = code;
        return res;
    };
    res.setHeader = (name: string, value: string | string[]) => {
        headers[name] = value;
        return res;
    };
    res.getHeader = (name: string) => headers[name];
    res.flushHeaders = () => undefined;
    res.write = (chunk: string) => {
        chunks.push(chunk);
        return true;
    };
    res.end = (chunk?: string) => {
        if (chunk) chunks.push(chunk);
        ended = true;
    };

    return {
        req: req as unknown as Request,
        reqEmitter: req,
        res: res as unknown as Response,
        headers,
        chunks,
        getStatusCode: () => statusCode,
        isEnded: () => ended
    };
}

function buildHarness(
    options: {
        config?: AppConfig;
        publicAccess?: boolean;
        isAdmin?: boolean;
        seasonClosed?: boolean;
        maintenance?: boolean;
        generationPaused?: boolean;
        noticeEnabled?: boolean;
        message?: string;
        fetchJsonImpl?: (
            path: string,
            opts: OsuJsonFetchOptions
        ) => Promise<OsuJsonResponse<unknown>>;
        heartbeatMs?: number;
    } = {}
) {
    const config = options.config ?? createConfig();
    const store = createInMemoryWrappedDb();
    const cacheRedis = new InMemoryRedis().asRedis();
    const queueRedis = new TestPubSubRedis();
    const queue = new InMemoryBullQueue();
    const reviewRepo = new WrappedReviewRepository(store.db, cacheRedis, config);
    const communityService = new CommunityService(store.db, cacheRedis, config);

    const settingsState = {
        generationPaused: options.generationPaused ?? false,
        maintenance: options.maintenance ?? false,
        seasonClosed: options.seasonClosed ?? false,
        noticeEnabled: options.noticeEnabled ?? false,
        message: options.message ?? 'Scheduled maintenance.',
        siteSettingsAt: Date.now()
    };

    const siteSettings = {
        getStatus: vi.fn(async () => ({ ...settingsState })),
        publicProjection: vi.fn((s: typeof settingsState) => ({
            maintenance: s.maintenance,
            seasonClosed: s.seasonClosed,
            generationPaused: s.generationPaused,
            siteSettingsAt: s.siteSettingsAt,
            notice: s.noticeEnabled ? s.message : ''
        }))
    } as unknown as SiteSettingsService;

    const releaseGate = {
        getStatus: vi.fn(async (_now?: number, session?: AuthSession | null) => {
            const owner = Boolean(session && session.userId === config.ownerOsuUserId);
            const admin = owner || Boolean(options.isAdmin);
            const publicAccess = options.publicAccess ?? true;
            return {
                publicAccess,
                countdownEnabled: !publicAccess,
                scheduledRelease: publicAccess,
                maintenance: settingsState.maintenance,
                seasonClosed: settingsState.seasonClosed,
                generationPaused: settingsState.generationPaused,
                siteSettingsAt: settingsState.siteSettingsAt,
                notice: settingsState.noticeEnabled ? settingsState.message : '',
                allowed:
                    settingsState.maintenance || settingsState.seasonClosed
                        ? owner
                        : publicAccess || admin,
                authenticated: Boolean(session),
                admin,
                owner,
                releaseAt: config.releaseAt,
                serverNow: Date.now()
            };
        }),
        isOwner: vi.fn((userId: number) => userId === config.ownerOsuUserId),
        isAdmin: vi.fn(
            async (userId: number) => userId === config.ownerOsuUserId || Boolean(options.isAdmin)
        )
    } as unknown as ReleaseGateService;

    const osuClient = {
        fetchJson: vi.fn(async <T>(path: string, opts: OsuJsonFetchOptions) => {
            if (options.fetchJsonImpl) {
                return (await options.fetchJsonImpl(path, opts)) as OsuJsonResponse<T>;
            }
            return {
                status: 404,
                data: null,
                headers: new Headers()
            } as OsuJsonResponse<T>;
        })
    } as unknown as OsuClientService;

    const service = new WrappedQueueService(
        queue.asQueue(),
        queueRedis.asRedis(),
        config,
        reviewRepo,
        siteSettings,
        releaseGate,
        communityService,
        osuClient
    );
    const controller = new WrappedController(
        service,
        queueRedis.asRedis(),
        options.heartbeatMs ?? SSE_HEARTBEAT_INTERVAL_MS
    );

    return {
        config,
        store,
        cacheRedis,
        queueRedis,
        queue,
        reviewRepo,
        communityService,
        siteSettings,
        releaseGate,
        osuClient,
        service,
        controller,
        settingsState
    };
}

describe('WrappedQueueService & WrappedController', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('Review Focus #2: serves fresh full cache (200) with updated community percentages, rejects stale schema, and upgrades essential->full', async () => {
        const h = buildHarness();
        const session = makeSession(1001);

        // Seed community stats so refreshed counts show up on cache hit
        await h.communityService.recordPlaystyleClub(makeReview(9001, 'osu'));
        await h.communityService.recordMappingClub(makeReview(9001, 'osu'));
        // Reset query log so we can observe community refresh behavior
        const storedFull = makeStoredReview({ userId: 1001, mode: 'osu', essentialsOnly: false });
        await h.reviewRepo.save(storedFull);

        // 1. Fresh current-schema full review -> returns 200 immediately without touching BullMQ
        const res1 = createMockSseTransport();
        const body1 = await h.controller.createJob(
            { mode: 'osu', detail: 'full' },
            session,
            res1.res
        );
        expect(res1.getStatusCode()).toBe(HttpStatus.OK);
        expect(h.queue.addCalls).toBe(0);
        const review1 = body1 as WrappedReview;
        expect(review1.user.id).toBe(1001);
        expect(review1.clubCommunity?.status).toBe('ready');
        expect(review1.mapping?.community?.status).toBe('ready');
        // Cache hit must NEVER record a new generation event
        expect(await h.communityService.getGeneratedCount(2026)).toBe(0);

        // 2. Obsolete schemaVersion triggers BullMQ enqueue with upgrade=false
        await h.reviewRepo.save(
            makeStoredReview({
                userId: 1002,
                mode: 'osu',
                schemaVersion: '2026-v1',
                essentialsOnly: true,
                upgradeScores: [{ id: 1, ended_at: '2026-05-01T00:00:00Z', mods: [] }]
            })
        );
        const staleOutcome = await h.service.requestWrap({
            session: makeSession(1002),
            mode: 'osu',
            detail: 'full'
        });
        expect(staleOutcome.kind).toBe('queued');
        if (staleOutcome.kind === 'queued') {
            expect(staleOutcome.job.jobId).toBe(wrapJobId(2026, 1002, 'osu'));
            const job = await h.queue.getJob(staleOutcome.job.jobId);
            expect(job?.data.upgrade).toBeFalsy();
        }

        // 3. Current-schema essential review satisfies detail='essential' (200),
        //    but requesting detail='full' triggers BullMQ enqueue with upgrade=true
        await h.reviewRepo.save(
            makeStoredReview({
                userId: 1003,
                mode: 'osu',
                schemaVersion: WRAP_SCHEMA_VERSION,
                essentialsOnly: true,
                upgradeScores: [{ id: 10, ended_at: '2026-06-01T00:00:00Z', mods: [] }]
            })
        );
        const essentialHit = await h.service.requestWrap({
            session: makeSession(1003),
            mode: 'osu',
            detail: 'essential'
        });
        expect(essentialHit.kind).toBe('complete');

        const resUpgrade = createMockSseTransport();
        const upgradeBody = await h.controller.createJob(
            { mode: 'osu', detail: 'full' },
            makeSession(1003),
            resUpgrade.res
        );
        expect(resUpgrade.getStatusCode()).toBe(HttpStatus.ACCEPTED);
        expect(resUpgrade.headers['Retry-After']).toMatch(/^\d+$/);
        const upgradeJob = await h.queue.getJob(wrapJobId(2026, 1003, 'osu'));
        expect(upgradeJob?.data.upgrade).toBe(true);
        expect((upgradeBody as { jobId: string }).jobId).toBe(wrapJobId(2026, 1003, 'osu'));
    });

    it('deduplicates concurrent requestWrap calls to one jobId and computes live BullMQ position with zero Postgres queries', async () => {
        const h = buildHarness();

        // First user enqueues job #1
        const s1 = makeSession(2001);
        const first = await h.service.requestWrap({ session: s1, mode: 'osu', detail: 'full' });
        expect(first.kind).toBe('queued');
        if (first.kind === 'queued') {
            expect(first.job.position).toBe(1);
            expect(first.job.totalQueued).toBe(1);
        }

        // Two concurrent calls for user #2 attach to the exact same jobId without adding a duplicate
        const s2 = makeSession(2002);
        const queriesBeforeConcurrent = h.store.queries.length;
        const [a, b] = await Promise.all([
            h.service.requestWrap({ session: s2, mode: 'osu', detail: 'full' }),
            h.service.requestWrap({ session: s2, mode: 'osu', detail: 'full' })
        ]);
        expect(a.kind).toBe('queued');
        expect(b.kind).toBe('queued');
        if (a.kind === 'queued' && b.kind === 'queued') {
            expect(a.job.jobId).toBe(wrapJobId(2026, 2002, 'osu'));
            expect(b.job.jobId).toBe(a.job.jobId);
            expect(a.job.position).toBe(2);
            expect(a.job.totalQueued).toBe(2);
            expect(b.job.position).toBe(2);
            expect(b.job.totalQueued).toBe(2);
        }
        const waiting = await h.queue.getWaiting(0, -1);
        expect(waiting.map((j) => j.id)).toEqual([
            wrapJobId(2026, 2001, 'osu'),
            wrapJobId(2026, 2002, 'osu')
        ]);

        // Live getJobStatus reads strictly from BullMQ + Redis with ZERO Postgres queries
        const queriesBeforeStatus = h.store.queries.length;
        await h.queueRedis.set(
            wrapProgressKey(wrapJobId(2026, 2001, 'osu')),
            JSON.stringify({ stage: 'enrich', message: 'Fetching map dates...', checks: [] }),
            'EX',
            3600
        );
        h.queue.setJobState(wrapJobId(2026, 2001, 'osu'), 'active');

        const activeStatus = await h.service.getJobStatus(wrapJobId(2026, 2001, 'osu'), 2001);
        expect(activeStatus.status).toBe('active');
        expect(activeStatus.position).toBe(0);
        expect(activeStatus.totalQueued).toBe(2);
        expect(activeStatus.progress?.stage).toBe('enrich');

        const waitingStatus = await h.service.getJobStatus(wrapJobId(2026, 2002, 'osu'), 2002);
        expect(waitingStatus.status).toBe('queued');
        expect(waitingStatus.position).toBe(1);
        expect(waitingStatus.totalQueued).toBe(2);
        expect(h.store.queries.length).toBe(queriesBeforeStatus);
        expect(queriesBeforeStatus).toBeGreaterThanOrEqual(queriesBeforeConcurrent);

        // Completed BullMQ job returns review/result cleanly
        const doneReview = makeReview(2001, 'osu');
        await h.reviewRepo.save(
            makeStoredReview({ userId: 2001, mode: 'osu', payload: doneReview })
        );
        h.queue.setJobState(wrapJobId(2026, 2001, 'osu'), 'completed', { returnvalue: doneReview });
        const completeStatus = await h.service.getJobStatus(wrapJobId(2026, 2001, 'osu'), 2001);
        expect(completeStatus.status).toBe('complete');
        expect(completeStatus.review?.user.id).toBe(2001);
        expect(completeStatus.result?.user.id).toBe(2001);

        // Missing / malformed job IDs
        await expect(h.service.getJobStatus('bad-id', 2001)).rejects.toThrow(BadRequestException);
        await expect(h.service.getJobStatus(wrapJobId(2026, 9999, 'osu'), 9999)).rejects.toThrow(
            NotFoundException
        );
    });

    it('enforces release gate, seasonClosed/maintenance (423), generationPaused (409 vs 200/202), refresh 15m cooldown (429 vs upgrade), and dev playerLookup (403)', async () => {
        // 1. Pre-release gate: non-admin 423, admin allowed
        const preRelease = buildHarness({ publicAccess: false, isAdmin: false });
        await expect(
            preRelease.service.requestWrap({
                session: makeSession(3001),
                mode: 'osu',
                detail: 'full'
            })
        ).rejects.toMatchObject({ status: HttpStatus.LOCKED });

        const preReleaseAdmin = buildHarness({ publicAccess: false, isAdmin: true });
        const adminQueued = await preReleaseAdmin.service.requestWrap({
            session: makeSession(3001),
            mode: 'osu',
            detail: 'full'
        });
        expect(adminQueued.kind).toBe('queued');

        // 2. seasonClosed -> 423 even for owner
        const closed = buildHarness({ seasonClosed: true });
        await expect(
            closed.service.requestWrap({
                session: makeSession(7933825),
                mode: 'osu',
                detail: 'full'
            })
        ).rejects.toMatchObject({ status: HttpStatus.LOCKED });
        await expect(
            closed.service.refreshWrap({
                session: makeSession(7933825),
                mode: 'osu',
                upgrade: false
            })
        ).rejects.toMatchObject({ status: HttpStatus.LOCKED });

        // 3. maintenance -> 423 for non-owner, allowed for owner
        const maint = buildHarness({
            maintenance: true,
            noticeEnabled: true,
            message: 'Down for DB tuning'
        });
        await expect(
            maint.service.requestWrap({ session: makeSession(3002), mode: 'osu', detail: 'full' })
        ).rejects.toMatchObject({ status: HttpStatus.LOCKED });
        await expect(
            maint.service.refreshWrap({ session: makeSession(3002), mode: 'osu', upgrade: false })
        ).rejects.toMatchObject({ status: HttpStatus.LOCKED });
        const ownerMaint = await maint.service.requestWrap({
            session: makeSession(7933825),
            mode: 'osu',
            detail: 'full'
        });
        expect(ownerMaint.kind).toBe('queued');

        // 4. generationPaused -> 409 for new jobs, 200 for cached reviews, 202 for existing active/waiting job
        const paused = buildHarness({ generationPaused: false });
        // Pre-seed cached review for user 3003 and in-flight job for user 3004
        await paused.reviewRepo.save(makeStoredReview({ userId: 3003, mode: 'osu' }));
        await paused.service.requestWrap({
            session: makeSession(3004),
            mode: 'osu',
            detail: 'full'
        });
        paused.settingsState.generationPaused = true;

        const cachedWhilePaused = await paused.service.requestWrap({
            session: makeSession(3003),
            mode: 'osu',
            detail: 'full'
        });
        expect(cachedWhilePaused.kind).toBe('complete');

        const existingWhilePaused = await paused.service.requestWrap({
            session: makeSession(3004),
            mode: 'osu',
            detail: 'full'
        });
        expect(existingWhilePaused.kind).toBe('queued');

        await expect(
            paused.service.requestWrap({ session: makeSession(3005), mode: 'osu', detail: 'full' })
        ).rejects.toThrow(ConflictException);
        await expect(
            paused.service.refreshWrap({ session: makeSession(3003), mode: 'osu', upgrade: false })
        ).rejects.toThrow(ConflictException);

        // 5. refreshWrap 15m cooldown (429) vs upgrade: true bypass & preservation of upgradeScores
        const h = buildHarness();
        await h.reviewRepo.save(
            makeStoredReview({
                userId: 3006,
                mode: 'osu',
                essentialsOnly: true,
                upgradeScores: [{ id: 1, ended_at: '2026-03-01T00:00:00Z', mods: [] }]
            })
        );
        const firstRefresh = await h.service.refreshWrap({
            session: makeSession(3006),
            mode: 'osu',
            upgrade: false
        });
        expect(firstRefresh.jobId).toBe(wrapJobId(2026, 3006, 'osu'));
        // Invalidate removed cached row and job payload has fresh=true
        expect(await h.reviewRepo.find(2026, 3006, 'osu')).toBeNull();
        expect((await h.queue.getJob(firstRefresh.jobId))?.data.fresh).toBe(true);

        // Second refresh within 15m -> 429
        try {
            await h.service.refreshWrap({
                session: makeSession(3006),
                mode: 'osu',
                upgrade: false
            });
            expect.unreachable('Expected 429 cooldown error');
        } catch (err) {
            expect(err).toBeInstanceOf(HttpException);
            expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
        }

        // Re-seed essential row and verify upgrade: true bypasses cooldown and preserves essentialsOnly row
        await h.reviewRepo.save(
            makeStoredReview({
                userId: 3006,
                mode: 'osu',
                essentialsOnly: true,
                upgradeScores: [{ id: 1, ended_at: '2026-03-01T00:00:00Z', mods: [] }]
            })
        );
        h.queue.setJobState(firstRefresh.jobId, 'completed');
        const upgradeRefresh = await h.service.refreshWrap({
            session: makeSession(3006),
            mode: 'osu',
            upgrade: true
        });
        expect(upgradeRefresh.status).toBe('queued');
        expect((await h.queue.getJob(upgradeRefresh.jobId))?.data.upgrade).toBe(true);
        // Preserves essentialsOnly row so worker can reuse upgradeScores
        expect((await h.reviewRepo.find(2026, 3006, 'osu'))?.essentialsOnly).toBe(true);

        // After 15m elapses, normal refresh succeeds again
        await vi.advanceTimersByTimeAsync(15 * 60 * 1000 + 1000);
        h.queue.setJobState(upgradeRefresh.jobId, 'completed');
        const postCooldown = await h.service.refreshWrap({
            session: makeSession(3006),
            mode: 'osu',
            upgrade: false
        });
        expect(postCooldown.status).toBe('queued');

        // 6. Dev-only WRAPPED_LOCAL_PLAYER_LOOKUP 403 guard & enabled lookup flow
        await expect(
            h.service.requestWrap({
                session: makeSession(3007),
                mode: 'osu',
                detail: 'full',
                player: 'peppy'
            })
        ).rejects.toThrow(ForbiddenException);
        expect(h.osuClient.fetchJson).not.toHaveBeenCalled();

        const localLookup = buildHarness({
            config: createConfig({ localPlayerLookup: true }),
            fetchJsonImpl: async (path) => {
                expect(path).toBe('/users/peppy?key=username');
                return {
                    status: 200,
                    data: { id: 2, username: 'peppy', playmode: 'osu' },
                    headers: new Headers()
                };
            }
        });
        const lookupRes = await localLookup.service.requestWrap({
            session: makeSession(3007),
            detail: 'full',
            playerLookup: 'peppy'
        });
        expect(lookupRes.kind).toBe('queued');
        if (lookupRes.kind === 'queued') {
            expect(lookupRes.job.jobId).toBe(wrapJobId(2026, 2, 'osu'));
        }
    });

    it('removes waiting/delayed jobs across all 4 modes on sign-out while leaving active jobs untouched, and wires SIGN_OUT_CLEANUP_HOOK via NestJS DI', async () => {
        const h = buildHarness();
        const userId = 4001;

        await h.queue.add(
            'generate',
            { year: 2026, userId, mode: 'osu', detail: 'full' },
            { jobId: wrapJobId(2026, userId, 'osu') }
        );
        await h.queue.add(
            'generate',
            { year: 2026, userId, mode: 'taiko', detail: 'full' },
            { jobId: wrapJobId(2026, userId, 'taiko'), delay: 5000 }
        );
        await h.queue.add(
            'generate',
            { year: 2026, userId, mode: 'fruits', detail: 'full' },
            { jobId: wrapJobId(2026, userId, 'fruits') }
        );
        await h.queue.add(
            'generate',
            { year: 2026, userId, mode: 'mania', detail: 'full' },
            { jobId: wrapJobId(2026, userId, 'mania') }
        );
        // Another user's waiting job must not be touched
        await h.queue.add(
            'generate',
            { year: 2026, userId: 4002, mode: 'osu', detail: 'full' },
            { jobId: wrapJobId(2026, 4002, 'osu') }
        );

        h.queue.setJobState(wrapJobId(2026, userId, 'fruits'), 'active');
        h.queue.setJobState(wrapJobId(2026, userId, 'mania'), 'completed');

        await h.service.removeWaitingJobsForUser(userId);

        expect(h.queue.hasJob(wrapJobId(2026, userId, 'osu'))).toBe(false);
        expect(h.queue.hasJob(wrapJobId(2026, userId, 'taiko'))).toBe(false);
        expect(h.queue.hasJob(wrapJobId(2026, userId, 'fruits'))).toBe(true); // active untouched
        expect(h.queue.hasJob(wrapJobId(2026, userId, 'mania'))).toBe(true); // completed untouched
        expect(h.queue.hasJob(wrapJobId(2026, 4002, 'osu'))).toBe(true); // other user untouched

        // Verify AppModule imports WrappedModule.forApi() and real NestJS DI wires SIGN_OUT_CLEANUP_HOOK into AuthService
        const appImports = Reflect.getMetadata('imports', AppModule) as unknown[];
        expect(
            appImports.some(
                (imp) =>
                    typeof imp === 'object' &&
                    imp !== null &&
                    (imp as { module?: unknown }).module === WrappedModule
            )
        ).toBe(true);

        vi.useRealTimers();
        const diQueue = new InMemoryBullQueue();
        await diQueue.add(
            'generate',
            { year: 2026, userId: 5001, mode: 'osu', detail: 'full' },
            { jobId: wrapJobId(2026, 5001, 'osu') }
        );

        @Module({
            imports: [
                EnvModule,
                DrizzleModule,
                RedisModule,
                SecurityModule,
                OsuApiModule,
                AuthModule,
                AdminModule,
                CommunityModule,
                BullModule.forRoot({
                    connection: {
                        host: '127.0.0.1',
                        port: 1,
                        maxRetriesPerRequest: null,
                        retryStrategy: () => null
                    }
                }),
                WrappedModule.forApi()
            ]
        })
        class WrappedApiDiTestModule {}

        const prevSecret = process.env.SESSION_SECRET;
        process.env.SESSION_SECRET = TEST_SECRET;
        try {
            const diApp = await NestFactory.createApplicationContext(WrappedApiDiTestModule, {
                logger: false
            });
            try {
                const crypto = diApp.get(SessionCrypto);
                const authController = diApp.get(AuthController);
                const wrappedController = diApp.get(WrappedController);
                const queueService = diApp.get(WrappedQueueService);
                const bullQueue = diApp.get<Queue<WrappedJobPayload, WrappedReview>>(
                    getQueueToken(WRAPPED_GENERATION_QUEUE)
                );
                bullQueue.on('error', () => undefined);
                vi.spyOn(bullQueue, 'getJob').mockImplementation((id) => diQueue.getJob(id));

                expect(wrappedController).toBeInstanceOf(WrappedController);
                expect(queueService).toBeInstanceOf(WrappedQueueService);

                const logoutRes = createMockSseTransport();
                const cookie = `${SESSION_COOKIE_NAME}=${crypto.seal({
                    kind: 'session',
                    userId: 5001,
                    token: 'tok',
                    exp: Date.now() + 60_000
                })}`;
                await authController.logout({ headers: { cookie } } as Request, logoutRes.res);
                expect(diQueue.hasJob(wrapJobId(2026, 5001, 'osu'))).toBe(false);
            } finally {
                await diApp.close();
            }

            // Also verify full HTTP application initialization (OriginGuard + RateLimitGuard + WrappedController)
            const httpApp = await NestFactory.create(WrappedApiDiTestModule, { logger: false });
            try {
                const bullQueue = httpApp.get<Queue<WrappedJobPayload, WrappedReview>>(
                    getQueueToken(WRAPPED_GENERATION_QUEUE)
                );
                bullQueue.on('error', () => undefined);
                await httpApp.init();
                expect(httpApp.get(WrappedController)).toBeInstanceOf(WrappedController);
            } finally {
                await httpApp.close();
            }
        } finally {
            if (prevSecret === undefined) {
                delete process.env.SESSION_SECRET;
            } else {
                process.env.SESSION_SECRET = prevSecret;
            }
        }
    });

    it('Review Focus #5: enforces SSE ownership (403), emits required headers + initial snapshot + 15s keepalive + Pub/Sub stream, and cleans up on complete and disconnect', async () => {
        const h = buildHarness();
        const ownerSession = makeSession(6001);
        const otherSession = makeSession(6002);
        const jobId = wrapJobId(2026, 6001, 'osu');

        await h.service.requestWrap({ session: ownerSession, mode: 'osu', detail: 'full' });

        // 1. Forbidden (403) for another user's jobId without setting SSE headers
        const forbiddenTransport = createMockSseTransport();
        await expect(
            h.controller.streamEvents(
                jobId,
                otherSession,
                forbiddenTransport.req,
                forbiddenTransport.res
            )
        ).rejects.toThrow(ForbiddenException);
        expect(forbiddenTransport.headers['Content-Type']).toBeUndefined();
        expect(h.queueRedis.subscribers).toHaveLength(0);

        // 2. Owner stream emits headers, immediate snapshot, 15s : ping\n\n, Pub/Sub progress, and cleans up on complete
        const sse1 = createMockSseTransport();
        await h.controller.streamEvents(jobId, ownerSession, sse1.req, sse1.res);

        expect(sse1.headers['Content-Type']).toBe('text/event-stream');
        expect(sse1.headers['Cache-Control']).toBe('no-cache, no-transform');
        expect(sse1.headers['Connection']).toBe('keep-alive');
        expect(sse1.headers['X-Accel-Buffering']).toBe('no');
        expect(sse1.chunks.length).toBeGreaterThanOrEqual(1);

        const firstFrame = sse1.chunks[0]!;
        expect(firstFrame.startsWith('data: ')).toBe(true);
        expect(firstFrame.endsWith('\n\n')).toBe(true);
        const initialParsed = WrappedJobSseEventSchema.parse(JSON.parse(firstFrame.slice(6, -2)));
        expect(initialParsed.type).toBe('queued');
        expect(h.queueRedis.subscribers).toHaveLength(1);
        const sub1 = h.queueRedis.subscribers[0]!;
        expect(sub1.subscribedChannels.has(wrapEventsChannel(jobId))).toBe(true);

        // 15s heartbeat keepalive
        await vi.advanceTimersByTimeAsync(15_000);
        expect(sse1.chunks).toContain(': ping\n\n');

        // Pub/Sub progress frame streamed cleanly
        const progressEvent: WrappedJobSseEvent = {
            type: 'progress',
            jobId,
            stage: 'enrich',
            message: 'Loading beatmapsets...',
            checks: []
        };
        await h.queueRedis.publish(wrapEventsChannel(jobId), JSON.stringify(progressEvent));
        expect(sse1.chunks.some((c) => c.includes('"stage":"enrich"'))).toBe(true);

        // Terminal complete event flushes & tears down subscriber + timer
        const completeEvent: WrappedJobSseEvent = {
            type: 'complete',
            jobId,
            review: makeReview(6001, 'osu')
        };
        await h.queueRedis.publish(wrapEventsChannel(jobId), JSON.stringify(completeEvent));
        expect(sse1.chunks.some((c) => c.includes('"type":"complete"'))).toBe(true);
        expect(sub1.unsubscribedChannels).toContain(wrapEventsChannel(jobId));
        expect(sub1.disconnected).toBe(true);
        expect(sse1.isEnded()).toBe(true);

        // No further heartbeats after close
        const countAfterComplete = sse1.chunks.length;
        await vi.advanceTimersByTimeAsync(30_000);
        expect(sse1.chunks.length).toBe(countAfterComplete);

        // 3. Client disconnect (req.on('close')) also cleans up subscriber + timer
        const sse2 = createMockSseTransport();
        await h.controller.streamEvents(jobId, ownerSession, sse2.req, sse2.res);
        expect(h.queueRedis.subscribers).toHaveLength(2);
        const sub2 = h.queueRedis.subscribers[1]!;

        sse2.reqEmitter.emit('close');
        expect(sub2.unsubscribedChannels).toContain(wrapEventsChannel(jobId));
        expect(sub2.disconnected).toBe(true);
        const countAfterDisconnect = sse2.chunks.length;
        await vi.advanceTimersByTimeAsync(30_000);
        expect(sse2.chunks.length).toBe(countAfterDisconnect);

        // 4. Guards, RateLimit metadata & ZodValidationPipe enforcement on WrappedController
        for (const method of ['createJob', 'refresh'] as const) {
            const guards = Reflect.getMetadata(
                GUARDS_METADATA,
                WrappedController.prototype[method]
            ) as unknown[];
            expect(guards).toContain(SessionGuard);
            expect(guards).toContain(OriginGuard);
            expect(
                Reflect.getMetadata(RATE_LIMIT_METADATA_KEY, WrappedController.prototype[method])
            ).toBeDefined();
        }
        for (const method of ['getJobStatus', 'streamEvents'] as const) {
            const guards = Reflect.getMetadata(
                GUARDS_METADATA,
                WrappedController.prototype[method]
            ) as unknown[];
            expect(guards).toContain(SessionGuard);
        }

        const jobPipe = new ZodValidationPipe(WrappedJobRequestSchema);
        expect(() => jobPipe.transform({ mode: 'invalid' })).toThrow(BadRequestException);
        const refreshPipe = new ZodValidationPipe(WrappedRefreshRequestSchema);
        expect(() => refreshPipe.transform({ mode: 'osu', upgrade: 'yes' })).toThrow(
            BadRequestException
        );

        // 5. Already-completed job SSE stream flushes complete event & ends immediately without subscribing
        const doneReview = makeReview(6001, 'osu');
        await h.reviewRepo.save(
            makeStoredReview({ userId: 6001, mode: 'osu', payload: doneReview })
        );
        h.queue.setJobState(jobId, 'completed', { returnvalue: doneReview });
        const sseCompleted = createMockSseTransport();
        await h.controller.streamEvents(jobId, ownerSession, sseCompleted.req, sseCompleted.res);
        expect(sseCompleted.chunks).toHaveLength(1);
        expect(JSON.parse(sseCompleted.chunks[0]!.slice(6, -2)).type).toBe('complete');
        expect(sseCompleted.isEnded()).toBe(true);
        expect(h.queueRedis.subscribers).toHaveLength(2); // no new subscriber created

        // 6. Evicted BullMQ job still resolves complete via WrappedReviewRepository fallback
        await h.queue.remove(jobId);
        const fallbackStatus = await h.service.getJobStatus(jobId, 6001);
        expect(fallbackStatus.status).toBe('complete');
        expect(fallbackStatus.review?.user.id).toBe(6001);

        // 7. Re-requesting after a failed BullMQ job clears the failed job and enqueues fresh run using session.playmode fallback
        const maniaSession = makeSession(6009, { playmode: 'mania' });
        const maniaJobId = wrapJobId(2026, 6009, 'mania');
        await h.service.requestWrap({ session: maniaSession, detail: 'full' });
        h.queue.setJobState(maniaJobId, 'failed', { failedReason: 'osu! timeout' });
        const errStatus = await h.service.getJobStatus(maniaJobId, 6009);
        expect(errStatus.status).toBe('error');
        expect(errStatus.error).toBe('osu! timeout');

        const retried = await h.service.requestWrap({ session: maniaSession, detail: 'full' });
        expect(retried.kind).toBe('queued');
        if (retried.kind === 'queued') {
            expect(retried.job.jobId).toBe(maniaJobId);
            expect(retried.job.status).toBe('queued');
        }
    });

    it('Fix Round 1: refreshWrap with upgrade=true enforces 15m cooldown (429) and enqueues fresh=true, upgrade=false when no valid essentialsOnly+upgradeScores row exists', async () => {
        const h = buildHarness();

        // 1. No existing review at all
        const noRowSession = makeSession(7001);
        const noRowFirst = await h.service.refreshWrap({
            session: noRowSession,
            mode: 'osu',
            upgrade: true
        });
        const noRowJob = await h.queue.getJob(noRowFirst.jobId);
        expect(noRowJob?.data.fresh).toBe(true);
        expect(noRowJob?.data.upgrade).toBe(false);
        await expect(
            h.service.refreshWrap({ session: noRowSession, mode: 'osu', upgrade: true })
        ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });

        // 2. Existing full review (essentialsOnly: false)
        const fullSession = makeSession(7002);
        await h.reviewRepo.save(
            makeStoredReview({ userId: 7002, mode: 'osu', essentialsOnly: false })
        );
        const fullFirst = await h.service.refreshWrap({
            session: fullSession,
            mode: 'osu',
            upgrade: true
        });
        expect(await h.reviewRepo.find(2026, 7002, 'osu')).toBeNull();
        const fullJob = await h.queue.getJob(fullFirst.jobId);
        expect(fullJob?.data.fresh).toBe(true);
        expect(fullJob?.data.upgrade).toBe(false);
        await expect(
            h.service.refreshWrap({ session: fullSession, mode: 'osu', upgrade: true })
        ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });

        // 3. Obsolete schema essentialsOnly row with upgradeScores
        const staleSession = makeSession(7003);
        await h.reviewRepo.save(
            makeStoredReview({
                userId: 7003,
                mode: 'osu',
                schemaVersion: '2026-v1',
                essentialsOnly: true,
                upgradeScores: [{ id: 1, ended_at: '2026-04-01T00:00:00Z', mods: [] }]
            })
        );
        const staleFirst = await h.service.refreshWrap({
            session: staleSession,
            mode: 'osu',
            upgrade: true
        });
        expect(await h.reviewRepo.find(2026, 7003, 'osu')).toBeNull();
        const staleJob = await h.queue.getJob(staleFirst.jobId);
        expect(staleJob?.data.fresh).toBe(true);
        expect(staleJob?.data.upgrade).toBe(false);
        await expect(
            h.service.refreshWrap({ session: staleSession, mode: 'osu', upgrade: true })
        ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
    });

    it('Fix Round 1: streamWrappedJobEvents catches terminal transition during subscribe() via post-subscribe recheck and cleans up cleanly', async () => {
        const h = buildHarness();
        const session = makeSession(7101);
        const jobId = wrapJobId(2026, 7101, 'osu');
        await h.service.requestWrap({ session, mode: 'osu', detail: 'full' });

        const doneReview = makeReview(7101, 'osu');
        const origDuplicate = h.queueRedis.duplicate.bind(h.queueRedis);
        let flipTo: 'complete' | 'error' = 'complete';
        vi.spyOn(h.queueRedis, 'duplicate').mockImplementation(() => {
            const sub = origDuplicate();
            const origSubscribe = sub.subscribe.bind(sub);
            sub.subscribe = (async (...channels: string[]) => {
                // Simulate worker finishing & missing Pub/Sub message during async subscribe() gap
                if (flipTo === 'complete') {
                    await h.reviewRepo.save(
                        makeStoredReview({ userId: 7101, mode: 'osu', payload: doneReview })
                    );
                    h.queue.setJobState(jobId, 'completed', { returnvalue: doneReview });
                } else {
                    h.queue.setJobState(jobId, 'failed', { failedReason: 'Worker boom' });
                }
                return origSubscribe(...channels);
            }) as typeof sub.subscribe;
            return sub;
        });

        // 1. Complete during subscribe() gap
        const sseComplete = createMockSseTransport();
        await h.controller.streamEvents(jobId, session, sseComplete.req, sseComplete.res);

        expect(sseComplete.chunks.length).toBe(2);
        expect(JSON.parse(sseComplete.chunks[0]!.slice(6, -2)).type).toBe('queued');
        const completePayload = WrappedJobSseEventSchema.parse(
            JSON.parse(sseComplete.chunks[1]!.slice(6, -2))
        );
        expect(completePayload.type).toBe('complete');
        expect(sseComplete.isEnded()).toBe(true);
        const subComplete = h.queueRedis.subscribers[0]!;
        expect(subComplete.unsubscribedChannels).toContain(wrapEventsChannel(jobId));
        expect(subComplete.disconnected).toBe(true);

        // No heartbeat pings emitted after cleanup
        await vi.advanceTimersByTimeAsync(30_000);
        expect(sseComplete.chunks).toHaveLength(2);

        // 2. Failed/error during subscribe() gap
        flipTo = 'error';
        h.queue.setJobState(jobId, 'waiting');
        const sseError = createMockSseTransport();
        await h.controller.streamEvents(jobId, session, sseError.req, sseError.res);

        expect(sseError.chunks.length).toBe(2);
        expect(JSON.parse(sseError.chunks[0]!.slice(6, -2)).type).toBe('queued');
        const errPayload = WrappedJobSseEventSchema.parse(
            JSON.parse(sseError.chunks[1]!.slice(6, -2))
        );
        expect(errPayload.type).toBe('error');
        if (errPayload.type === 'error') {
            expect(errPayload.message).toBe('Worker boom');
        }
        expect(sseError.isEnded()).toBe(true);
        const subErr = h.queueRedis.subscribers[1]!;
        expect(subErr.unsubscribedChannels).toContain(wrapEventsChannel(jobId));
        expect(subErr.disconnected).toBe(true);
    });

    it('Final Fix Wave #1: Switch to Essential updates waiting/delayed job data and sets wrap:downgrade flag for active full jobs', async () => {
        const h = buildHarness();

        // 1. Waiting / delayed job: updates BullMQ job data from full -> essential without setting active downgrade key
        const waitingSession = makeSession(8001);
        const waitingJobId = wrapJobId(2026, 8001, 'osu');
        const initialWaiting = await h.service.requestWrap({
            session: waitingSession,
            mode: 'osu',
            detail: 'full'
        });
        expect(initialWaiting.kind).toBe('queued');
        if (initialWaiting.kind === 'queued') {
            expect(initialWaiting.job.detail).toBe('full');
        }

        const downgradedWaiting = await h.service.requestWrap({
            session: waitingSession,
            mode: 'osu',
            detail: 'essential'
        });
        expect(downgradedWaiting.kind).toBe('queued');
        if (downgradedWaiting.kind === 'queued') {
            expect(downgradedWaiting.job.status).toBe('queued');
            expect(downgradedWaiting.job.detail).toBe('essential');
        }
        expect(h.queue.updateDataCalls).toEqual([
            {
                id: waitingJobId,
                data: expect.objectContaining({ userId: 8001, mode: 'osu', detail: 'essential' })
            }
        ]);
        expect((await h.queue.getJob(waitingJobId))?.data.detail).toBe('essential');
        expect(await h.queueRedis.get(wrapDowngradeKey(waitingJobId))).toBeNull();
        expect((await h.service.getJobStatus(waitingJobId, 8001)).detail).toBe('essential');

        // 2. Active job: sets wrap:downgrade:${jobId} with 3600s TTL and returns detail: 'essential' across enqueue, poll, and SSE snapshot
        const activeSession = makeSession(8002);
        const activeJobId = wrapJobId(2026, 8002, 'osu');
        await h.service.requestWrap({ session: activeSession, mode: 'osu', detail: 'full' });
        h.queue.setJobState(activeJobId, 'active');

        const downgradedActive = await h.service.requestWrap({
            session: activeSession,
            mode: 'osu',
            detail: 'essential'
        });
        expect(downgradedActive.kind).toBe('queued');
        if (downgradedActive.kind === 'queued') {
            expect(downgradedActive.job.status).toBe('active');
            expect(downgradedActive.job.position).toBe(0);
            expect(downgradedActive.job.detail).toBe('essential');
        }
        expect(await h.queueRedis.get(wrapDowngradeKey(activeJobId))).toBe('1');
        expect(await h.queueRedis.ttl(wrapDowngradeKey(activeJobId))).toBeGreaterThan(0);
        expect(await h.queueRedis.ttl(wrapDowngradeKey(activeJobId))).toBeLessThanOrEqual(3600);

        const polledActive = await h.service.getJobStatus(activeJobId, 8002);
        expect(polledActive.status).toBe('active');
        expect(polledActive.detail).toBe('essential');

        // Re-requesting after failure clears any leftover downgrade flag before enqueueing a fresh full job
        h.queue.setJobState(activeJobId, 'failed', { failedReason: 'Temporary error' });
        const retriedFull = await h.service.requestWrap({
            session: activeSession,
            mode: 'osu',
            detail: 'full'
        });
        expect(retriedFull.kind).toBe('queued');
        if (retriedFull.kind === 'queued') {
            expect(retriedFull.job.detail).toBe('full');
        }
        expect(await h.queueRedis.get(wrapDowngradeKey(activeJobId))).toBeNull();
    });
});
