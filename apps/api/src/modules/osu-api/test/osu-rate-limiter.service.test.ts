import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AppConfig, createDefaultAppConfig } from '../../../common/env/config.js';
import { OsuRateLimiterService } from '../osu-rate-limiter.service.js';
import { InMemoryRedis } from './in-memory-redis.js';

function createConfig(overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        ...createDefaultAppConfig(),
        osuApiMaxRpm: 60,
        osuApiBurst: 30,
        osuApiMinRpm: 30,
        osuReplayMaxRpm: 10,
        ...overrides
    };
}

describe('OsuRateLimiterService', () => {
    let redis: InMemoryRedis;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-07T12:00:00.000Z'));
        redis = new InMemoryRedis();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('parses and clamps Retry-After headers across numeric, HTTP-date, and missing values', () => {
        const limiter = new OsuRateLimiterService(redis.asRedis(), createConfig());
        const now = Date.now();

        expect(limiter.parseRetryAfterMs(null, now)).toBe(60_000);
        expect(limiter.parseRetryAfterMs('', now)).toBe(60_000);
        expect(limiter.parseRetryAfterMs('invalid-date', now)).toBe(60_000);
        expect(limiter.parseRetryAfterMs('45', now)).toBe(45_000);
        expect(limiter.parseRetryAfterMs('2', now)).toBe(15_000);
        expect(limiter.parseRetryAfterMs('999', now)).toBe(300_000);

        const futureDate = new Date(now + 120_000).toUTCString();
        expect(limiter.parseRetryAfterMs(futureDate, now)).toBe(120_000);

        const tooSoonDate = new Date(now + 3_000).toUTCString();
        expect(limiter.parseRetryAfterMs(tooSoonDate, now)).toBe(15_000);

        const tooFarDate = new Date(now + 900_000).toUTCString();
        expect(limiter.parseRetryAfterMs(tooFarDate, now)).toBe(300_000);
    });

    it('enforces 60 RPM / 30 burst, reserves burst headroom for signin, and preempts player/background', async () => {
        const limiter = new OsuRateLimiterService(redis.asRedis(), createConfig());

        // Player bursts 25 tokens (leaving 5 burst headroom reserved for signin)
        for (let i = 0; i < 25; i++) {
            await limiter.acquire('player');
        }

        // Signin still gets its 5 reserved burst tokens immediately
        for (let i = 0; i < 5; i++) {
            await limiter.acquire('signin');
        }

        // Now bucket is at 0 tokens. Queue background FIRST, then player, then signin.
        const order: string[] = [];
        const bgP = limiter.acquire('background').then(() => order.push('background'));
        const playerP = limiter.acquire('player').then(() => order.push('player'));
        const signinP = limiter.acquire('signin').then(() => order.push('signin'));

        // At +1s (1 token refilled): signin wins first
        await vi.advanceTimersByTimeAsync(1_000);
        expect(order).toEqual(['signin']);

        // Refill up to player threshold (6 tokens after signin drained to 0 -> +6s)
        await vi.advanceTimersByTimeAsync(6_000);
        expect(order).toEqual(['signin', 'player']);

        // Next refill (+1s): background finally runs after player and signin are clear
        await vi.advanceTimersByTimeAsync(1_000);
        await Promise.all([bgP, playerP, signinP]);
        expect(order).toEqual(['signin', 'player', 'background']);
    });

    it('grants background a 1-in-10 fairness slot under continuous player demand', async () => {
        const limiter = new OsuRateLimiterService(
            redis.asRedis(),
            createConfig({ osuApiMaxRpm: 60, osuApiBurst: 6 })
        );

        // Drain burst to 0 using signin
        for (let i = 0; i < 6; i++) {
            await limiter.acquire('signin');
        }

        const log: string[] = [];
        const bgPromise = limiter.acquire('background').then(() => log.push('background'));

        // Keep continuous player demand across 11 token refills after signin reserve rebuilds
        const playerPromises = Array.from({ length: 10 }, (_, idx) =>
            limiter.acquire('player').then(() => log.push(`player-${idx + 1}`))
        );

        // Advance enough time for 11 tokens at 60 RPM (first player needs 1 + 1 reserve = 2 tokens)
        for (let tick = 0; tick < 15; tick++) {
            await vi.advanceTimersByTimeAsync(1_000);
        }

        await Promise.all([bgPromise, ...playerPromises]);

        const bgIndex = log.indexOf('background');
        expect(bgIndex).toBe(9);
        expect(log.slice(0, 9).every((entry) => entry.startsWith('player-'))).toBe(true);
    });

    it('enforces independent 10 RPM replay bucket unaffected by general bucket exhaustion', async () => {
        const limiter = new OsuRateLimiterService(redis.asRedis(), createConfig());

        // Exhaust general bucket completely
        for (let i = 0; i < 30; i++) {
            await limiter.acquire('signin');
        }

        // First replay still succeeds immediately (0ms)
        let firstReplayDone = false;
        await limiter.acquire('replay').then(() => {
            firstReplayDone = true;
        });
        expect(firstReplayDone).toBe(true);

        // Second replay must wait ~6,000ms (10 RPM = 1 every 6s)
        let secondReplayDone = false;
        const secondP = limiter.acquire('replay').then(() => {
            secondReplayDone = true;
        });

        await vi.advanceTimersByTimeAsync(5_900);
        expect(secondReplayDone).toBe(false);

        await vi.advanceTimersByTimeAsync(200);
        await secondP;
        expect(secondReplayDone).toBe(true);
    });

    it('cleans up Redis waiter entry when acquire is aborted via AbortSignal', async () => {
        const limiter = new OsuRateLimiterService(redis.asRedis(), createConfig());
        for (let i = 0; i < 30; i++) {
            await limiter.acquire('signin');
        }

        const controller = new AbortController();
        const pending = limiter.acquire('player', controller.signal);
        await vi.advanceTimersByTimeAsync(10);
        expect(redis.zcardForTest('osu:waiters:player')).toBe(1);

        controller.abort(new Error('Client disconnected'));
        await expect(pending).rejects.toThrow('Client disconnected');
        expect(redis.zcardForTest('osu:waiters:player')).toBe(0);
    });

    it('Review Focus #1: handles concurrent 429 Retry-After stampede across 5 workers with clamping, single halving per epoch, full-lane block, and AIMD recovery', async () => {
        // Test with 120 max / 30 min first to prove RPM halves ONCE per epoch (120 -> 60, NOT 120 -> 60 -> 30)
        const headroomRedis = new InMemoryRedis();
        const headroomLimiter = new OsuRateLimiterService(
            headroomRedis.asRedis(),
            createConfig({ osuApiMaxRpm: 120, osuApiMinRpm: 30 })
        );

        const now = Date.now();
        const httpDate = new Date(now + 120_000).toUTCString();
        const stampede = await Promise.all([
            headroomLimiter.reportRateLimit('45'),
            headroomLimiter.reportRateLimit(httpDate),
            headroomLimiter.reportRateLimit('2'),
            headroomLimiter.reportRateLimit('999'),
            headroomLimiter.reportRateLimit(null)
        ]);

        // Cooldown clamped to max 300_000ms and effective_rpm halved only once (120 -> 60)
        expect(await headroomRedis.get('osu:cooldown_until')).toBe(String(now + 300_000));
        expect(await headroomRedis.get('osu:effective_rpm')).toBe('60');
        expect(await headroomRedis.get('osu:cooldown_epoch')).toBe('1');
        expect(stampede.every((entry) => entry.effectiveRpm === 60)).toBe(true);

        // Next cooldown epoch after expiry halves 60 -> 30 (and subsequent epochs never drop below 30)
        await vi.advanceTimersByTimeAsync(300_001);
        const epoch2 = await headroomLimiter.reportRateLimit(null);
        expect(epoch2).toEqual({ cooldownMs: 60_000, effectiveRpm: 30 });
        expect(await headroomRedis.get('osu:cooldown_epoch')).toBe('2');

        await vi.advanceTimersByTimeAsync(60_001);
        const epoch3 = await headroomLimiter.reportRateLimit('2');
        expect(epoch3).toEqual({ cooldownMs: 15_000, effectiveRpm: 30 });

        // Default config (60 max / 30 min): concurrent 429 stampede blocks ALL lanes until cooldown expires
        const defaultNow = Date.now();
        const defaultReports = await Promise.all([
            new OsuRateLimiterService(redis.asRedis(), createConfig()).reportRateLimit('45'),
            new OsuRateLimiterService(redis.asRedis(), createConfig()).reportRateLimit(
                new Date(defaultNow + 90_000).toUTCString()
            ),
            new OsuRateLimiterService(redis.asRedis(), createConfig()).reportRateLimit('2'),
            new OsuRateLimiterService(redis.asRedis(), createConfig()).reportRateLimit('999'),
            new OsuRateLimiterService(redis.asRedis(), createConfig()).reportRateLimit(null)
        ]);
        expect(defaultReports.every((r) => r.effectiveRpm === 30)).toBe(true);
        expect(await redis.get('osu:cooldown_until')).toBe(String(defaultNow + 300_000));

        const limiter = new OsuRateLimiterService(redis.asRedis(), createConfig());
        const resolved = { signin: false, player: false, background: false, replay: false };
        const pSignin = limiter.acquire('signin').then(() => {
            resolved.signin = true;
        });
        const pPlayer = limiter.acquire('player').then(() => {
            resolved.player = true;
        });
        const pBg = limiter.acquire('background').then(() => {
            resolved.background = true;
        });
        const pReplay = limiter.acquire('replay').then(() => {
            resolved.replay = true;
        });

        // Report success during cooldown does NOT recover RPM
        for (let i = 0; i < 20; i++) {
            await limiter.reportSuccess();
        }
        expect(await redis.get('osu:effective_rpm')).toBe('30');

        await vi.advanceTimersByTimeAsync(299_500);
        expect(resolved).toEqual({
            signin: false,
            player: false,
            background: false,
            replay: false
        });

        // Once cooldown expires, replay proceeds immediately while general bucket refills smoothly from 0 (no thundering herd)
        await vi.advanceTimersByTimeAsync(1_000);
        await pReplay;
        expect(resolved.replay).toBe(true);
        expect(resolved.player).toBe(false);

        // At 30 RPM (2s/token), signin gets the first token, then player (needs 1+5 reserve), then background
        await vi.advanceTimersByTimeAsync(20_000);
        await Promise.all([pSignin, pPlayer, pBg, pReplay]);
        expect(resolved).toEqual({
            signin: true,
            player: true,
            background: true,
            replay: true
        });

        // Sustained reportSuccess() windows gradually recover effective_rpm back toward 60
        for (let i = 0; i < 10; i++) {
            await limiter.reportSuccess();
        }
        const afterOneWindow = Number(await redis.get('osu:effective_rpm'));
        expect(afterOneWindow).toBeGreaterThan(30);
        expect(afterOneWindow).toBeLessThan(60);

        for (let i = 0; i < 100; i++) {
            await limiter.reportSuccess();
        }
        expect(await redis.get('osu:effective_rpm')).toBe('60');
    });
});
