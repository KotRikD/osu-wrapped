import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import { REDIS_QUEUE_CLIENT } from '../../common/redis/redis.module.js';
import {
    OSU_ACQUIRE_SCRIPT,
    OSU_RELEASE_WAITER_SCRIPT,
    OSU_REPORT_RATE_LIMIT_SCRIPT,
    OSU_REPORT_SUCCESS_SCRIPT
} from './osu-rate-limiter.lua.js';

export type OsuRateLimitLane = 'signin' | 'player' | 'background' | 'replay';

export const OSU_LIMITER_KEYS = {
    cooldownUntil: 'osu:cooldown_until',
    effectiveRpm: 'osu:effective_rpm',
    cooldownEpoch: 'osu:cooldown_epoch',
    successStreak: 'osu:success_streak',
    generalBucket: 'osu:bucket:general',
    replayBucket: 'osu:bucket:replay',
    signinWaiters: 'osu:waiters:signin',
    playerWaiters: 'osu:waiters:player',
    backgroundWaiters: 'osu:waiters:background'
} as const;

const MIN_COOLDOWN_MS = 15_000;
const MAX_COOLDOWN_MS = 300_000;
const DEFAULT_COOLDOWN_MS = 60_000;
const WAITER_LEASE_MS = 5_000;
const FAIRNESS_THRESHOLD = 9;
const AIMD_SUCCESS_WINDOW = 10;
const AIMD_STEP_RPM = 5;

function throwIfAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
        throw signal.reason instanceof Error
            ? signal.reason
            : new DOMException('Aborted', 'AbortError');
    }
}

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
    throwIfAborted(signal);
    return new Promise<void>((resolve, reject) => {
        const onAbort = (): void => {
            clearTimeout(timer);
            reject(
                signal?.reason instanceof Error
                    ? signal.reason
                    : new DOMException('Aborted', 'AbortError')
            );
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
        signal?.addEventListener('abort', onAbort, { once: true });
    });
}

function clampCooldownMs(rawMs: number): number {
    if (!Number.isFinite(rawMs)) {
        return DEFAULT_COOLDOWN_MS;
    }
    return Math.min(MAX_COOLDOWN_MS, Math.max(MIN_COOLDOWN_MS, Math.round(rawMs)));
}

function getWaiterKey(lane: Exclude<OsuRateLimitLane, 'replay'>): string {
    if (lane === 'signin') {
        return OSU_LIMITER_KEYS.signinWaiters;
    }
    if (lane === 'player') {
        return OSU_LIMITER_KEYS.playerWaiters;
    }
    return OSU_LIMITER_KEYS.backgroundWaiters;
}

@Injectable()
export class OsuRateLimiterService {
    constructor(
        @Inject(REDIS_QUEUE_CLIENT) private readonly queueRedis: Redis,
        @Inject(APP_CONFIG) private readonly config: AppConfig
    ) {}

    private async ensureConnected(): Promise<void> {
        if (this.queueRedis.status === 'wait') {
            await this.queueRedis.connect();
        }
    }

    parseRetryAfterMs(header: string | null, now: number = Date.now()): number {
        if (typeof header !== 'string') {
            return DEFAULT_COOLDOWN_MS;
        }
        const trimmed = header.trim();
        if (!trimmed) {
            return DEFAULT_COOLDOWN_MS;
        }
        if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
            return clampCooldownMs(Number(trimmed) * 1000);
        }
        const parsedAt = Date.parse(trimmed);
        if (Number.isFinite(parsedAt)) {
            return clampCooldownMs(parsedAt - now);
        }
        return DEFAULT_COOLDOWN_MS;
    }

    private computeSigninReserve(): number {
        return this.config.osuApiBurst >= 6
            ? Math.min(5, Math.floor(this.config.osuApiBurst / 6))
            : 0;
    }

    private async releaseWaiter(
        lane: Exclude<OsuRateLimitLane, 'replay'>,
        waiterId: string
    ): Promise<void> {
        try {
            await this.queueRedis.eval(OSU_RELEASE_WAITER_SCRIPT, 1, getWaiterKey(lane), waiterId);
        } catch {
            // Cleanup is best-effort; leases expire automatically via TTL
        }
    }

    async acquire(lane: OsuRateLimitLane, signal?: AbortSignal): Promise<void> {
        throwIfAborted(signal);
        await this.ensureConnected();

        const waiterId = randomUUID();
        const signinReserve = this.computeSigninReserve();
        let granted = false;

        try {
            while (!granted) {
                throwIfAborted(signal);
                const result = (await this.queueRedis.eval(
                    OSU_ACQUIRE_SCRIPT,
                    7,
                    OSU_LIMITER_KEYS.cooldownUntil,
                    OSU_LIMITER_KEYS.effectiveRpm,
                    OSU_LIMITER_KEYS.generalBucket,
                    OSU_LIMITER_KEYS.replayBucket,
                    OSU_LIMITER_KEYS.signinWaiters,
                    OSU_LIMITER_KEYS.playerWaiters,
                    OSU_LIMITER_KEYS.backgroundWaiters,
                    lane,
                    waiterId,
                    this.config.osuApiMaxRpm,
                    this.config.osuApiMinRpm,
                    this.config.osuApiBurst,
                    this.config.osuReplayMaxRpm,
                    signinReserve,
                    WAITER_LEASE_MS,
                    FAIRNESS_THRESHOLD
                )) as [number, number, number];

                if (Number(result[0]) === 1) {
                    granted = true;
                    return;
                }

                const waitMs = Math.max(10, Number(result[1]) || 100);
                await abortableSleep(waitMs, signal);
            }
        } finally {
            if (!granted && lane !== 'replay') {
                await this.releaseWaiter(lane, waiterId);
            }
        }
    }

    async reportRateLimit(
        retryAfterHeader: string | null
    ): Promise<{ cooldownMs: number; effectiveRpm: number }> {
        await this.ensureConnected();
        const cooldownMs = this.parseRetryAfterMs(retryAfterHeader);
        const result = (await this.queueRedis.eval(
            OSU_REPORT_RATE_LIMIT_SCRIPT,
            5,
            OSU_LIMITER_KEYS.cooldownUntil,
            OSU_LIMITER_KEYS.effectiveRpm,
            OSU_LIMITER_KEYS.cooldownEpoch,
            OSU_LIMITER_KEYS.successStreak,
            OSU_LIMITER_KEYS.generalBucket,
            cooldownMs,
            this.config.osuApiMaxRpm,
            this.config.osuApiMinRpm
        )) as [number, number, number];

        return {
            cooldownMs: Math.max(MIN_COOLDOWN_MS, Number(result[0]) || cooldownMs),
            effectiveRpm: Number(result[1]) || this.config.osuApiMinRpm
        };
    }

    async reportSuccess(): Promise<void> {
        await this.ensureConnected();
        await this.queueRedis.eval(
            OSU_REPORT_SUCCESS_SCRIPT,
            3,
            OSU_LIMITER_KEYS.cooldownUntil,
            OSU_LIMITER_KEYS.effectiveRpm,
            OSU_LIMITER_KEYS.successStreak,
            this.config.osuApiMaxRpm,
            this.config.osuApiMinRpm,
            AIMD_SUCCESS_WINDOW,
            AIMD_STEP_RPM
        );
    }
}
