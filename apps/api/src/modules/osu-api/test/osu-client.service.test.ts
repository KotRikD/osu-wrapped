import { HttpException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AppConfig, createDefaultAppConfig } from '../../../common/env/config.js';
import { OsuAppTokenService } from '../osu-app-token.service.js';
import { OsuClientService } from '../osu-client.service.js';
import { OsuRateLimiterService } from '../osu-rate-limiter.service.js';
import { InMemoryRedis } from './in-memory-redis.js';

function createConfig(overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        ...createDefaultAppConfig(),
        osuClientId: '12345',
        osuClientSecret: 'secret-value',
        ...overrides
    };
}

describe('OsuAppTokenService & OsuClientService', () => {
    let redis: InMemoryRedis;
    let rateLimiter: OsuRateLimiterService;
    let appTokenService: OsuAppTokenService;
    let client: OsuClientService;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-07T12:00:00.000Z'));
        redis = new InMemoryRedis();
        const config = createConfig();
        rateLimiter = new OsuRateLimiterService(redis.asRedis(), config);
        appTokenService = new OsuAppTokenService(redis.asRedis(), config, rateLimiter);
        client = new OsuClientService(config, rateLimiter, appTokenService);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('caches client_credentials app token in Redis with SET NX lock and refreshes 5 minutes before expiry', async () => {
        let tokenCalls = 0;
        const fetchMock = vi.fn(async (input: string | URL) => {
            expect(String(input)).toBe('https://osu.ppy.sh/oauth/token');
            tokenCalls++;
            return new Response(
                JSON.stringify({
                    access_token: `app-token-${tokenCalls}`,
                    expires_in: 3600
                }),
                { status: 200, headers: { 'content-type': 'application/json' } }
            );
        });
        vi.stubGlobal('fetch', fetchMock);

        // Concurrent cold-start requests share a single token exchange
        const tokens = await Promise.all([
            appTokenService.getAppToken(),
            appTokenService.getAppToken(),
            appTokenService.getAppToken()
        ]);
        expect(tokens).toEqual(['app-token-1', 'app-token-1', 'app-token-1']);
        expect(tokenCalls).toBe(1);
        expect(await redis.get('osu:app_token')).toContain('app-token-1');

        // Advance 50 minutes (still >5 min before expiry): returns cached token
        await vi.advanceTimersByTimeAsync(50 * 60 * 1000);
        expect(await appTokenService.getAppToken()).toBe('app-token-1');
        expect(tokenCalls).toBe(1);

        // Advance 6 more minutes (56m elapsed, 4m remaining < 5m threshold): proactively refreshes
        await vi.advanceTimersByTimeAsync(6 * 60 * 1000);
        expect(await appTokenService.getAppToken()).toBe('app-token-2');
        expect(tokenCalls).toBe(2);
    });

    it('coalesces concurrent fetchJson calls with identical coalesceKey and sets x-api-version: 20220705', async () => {
        await redis.set(
            'osu:app_token',
            JSON.stringify({ accessToken: 'cached-app-token', expiresAtMs: Date.now() + 3_600_000 })
        );

        let upstreamCalls = 0;
        const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
            upstreamCalls++;
            const headers = new Headers(init?.headers);
            expect(String(input)).toBe('https://osu.ppy.sh/api/v2/beatmapsets/320118');
            expect(headers.get('x-api-version')).toBe('20220705');
            expect(headers.get('authorization')).toBe('Bearer cached-app-token');
            expect(init?.redirect).toBe('error');

            return new Response(JSON.stringify({ id: 320118, title: 'No title' }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            });
        });
        vi.stubGlobal('fetch', fetchMock);

        const results = await Promise.all([
            client.fetchJson<{ id: number; title: string }>('/beatmapsets/320118', {
                lane: 'player',
                coalesceKey: 'beatmapset:320118'
            }),
            client.fetchJson<{ id: number; title: string }>('/beatmapsets/320118', {
                lane: 'player',
                coalesceKey: 'beatmapset:320118'
            }),
            client.fetchJson<{ id: number; title: string }>('/beatmapsets/320118', {
                lane: 'player',
                coalesceKey: 'beatmapset:320118'
            })
        ]);

        expect(upstreamCalls).toBe(1);
        expect(results.map((r) => r.data)).toEqual([
            { id: 320118, title: 'No title' },
            { id: 320118, title: 'No title' },
            { id: 320118, title: 'No title' }
        ]);
    });

    it('reports 429 responses from fetchJson to rate limiter', async () => {
        const fetchMock = vi.fn(
            async () =>
                new Response(JSON.stringify({ error: 'Too Many Requests' }), {
                    status: 429,
                    headers: { 'retry-after': '30', 'content-type': 'application/json' }
                })
        );
        vi.stubGlobal('fetch', fetchMock);

        const res = await client.fetchJson('/users/123/osu', {
            lane: 'signin',
            token: 'user-oauth-token'
        });
        expect(res.status).toBe(429);
        expect(Number(await redis.get('osu:cooldown_until'))).toBeGreaterThan(Date.now() + 25_000);
    });

    it('fetchReplayBytes acquires replay lane, uses redirect: error, validates MIME, and caps streams at 4 MiB', async () => {
        const acquireSpy = vi.spyOn(rateLimiter, 'acquire');

        // 1. Valid replay download
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL, init?: RequestInit) => {
                expect(String(input)).toBe('https://osu.ppy.sh/api/v2/scores/999/download');
                expect(init?.redirect).toBe('error');
                const headers = new Headers(init?.headers);
                expect(headers.get('authorization')).toBe('Bearer user-token-1');
                return new Response(new Uint8Array([1, 2, 3, 4]), {
                    status: 200,
                    headers: { 'content-type': 'application/x-osu-replay' }
                });
            })
        );

        const bytes = await client.fetchReplayBytes(999, 'user-token-1');
        expect(Buffer.isBuffer(bytes)).toBe(true);
        expect(bytes).toEqual(Buffer.from([1, 2, 3, 4]));
        expect(acquireSpy).toHaveBeenCalledWith('replay', undefined);

        // Advance 6s for next replay token
        await vi.advanceTimersByTimeAsync(6_000);

        // 2. Rejects non-replay MIME type
        let cancelledMimeStream = false;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                const body = new ReadableStream({
                    cancel() {
                        cancelledMimeStream = true;
                    }
                });
                return new Response(body, {
                    status: 200,
                    headers: { 'content-type': 'text/html; charset=utf-8' }
                });
            })
        );
        await expect(client.fetchReplayBytes(1000, 'user-token-1')).rejects.toThrow();
        expect(cancelledMimeStream).toBe(true);

        await vi.advanceTimersByTimeAsync(6_000);

        // 3. Rejects declared Content-Length > 4 MiB without buffering
        let cancelledDeclared = false;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                const body = new ReadableStream({
                    cancel() {
                        cancelledDeclared = true;
                    }
                });
                return new Response(body, {
                    status: 200,
                    headers: {
                        'content-type': 'application/octet-stream',
                        'content-length': String(4 * 1024 * 1024 + 1)
                    }
                });
            })
        );
        await expect(client.fetchReplayBytes(1001, 'user-token-1')).rejects.toThrow();
        expect(cancelledDeclared).toBe(true);

        await vi.advanceTimersByTimeAsync(6_000);

        // 4. Rejects streaming chunked body exceeding 4 MiB and cancels reader
        let part = 0;
        let cancelledChunked = false;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                const chunks = new ReadableStream<Uint8Array>({
                    pull(controller) {
                        controller.enqueue(new Uint8Array(part++ === 0 ? 4 * 1024 * 1024 : 1));
                    },
                    cancel() {
                        cancelledChunked = true;
                    }
                });
                return new Response(chunks, {
                    status: 200,
                    headers: { 'content-type': 'application/octet-stream' }
                });
            })
        );
        await expect(client.fetchReplayBytes(1002, 'user-token-1')).rejects.toThrow();
        expect(cancelledChunked).toBe(true);

        await vi.advanceTimersByTimeAsync(6_000);

        // 5. Propagates 429 HttpException on replay rate limit
        vi.stubGlobal(
            'fetch',
            vi.fn(
                async () =>
                    new Response(null, {
                        status: 429,
                        headers: { 'retry-after': '20' }
                    })
            )
        );
        await expect(client.fetchReplayBytes(1003, 'user-token-1')).rejects.toBeInstanceOf(
            HttpException
        );

        // 6. Invalid scoreId fails validation before touching rate limiter
        acquireSpy.mockClear();
        await expect(client.fetchReplayBytes(0, 'user-token-1')).rejects.toThrow();
        await expect(client.fetchReplayBytes(-5, 'user-token-1')).rejects.toThrow();
        expect(acquireSpy).not.toHaveBeenCalled();
    });

    it('retries once with force-refreshed app token on 401 and cleans up failed coalesce keys', async () => {
        await redis.set(
            'osu:app_token',
            JSON.stringify({ accessToken: 'stale-token', expiresAtMs: Date.now() + 3_600_000 })
        );

        let step = 0;
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL, init?: RequestInit) => {
                step++;
                const url = String(input);
                if (url.endsWith('/oauth/token')) {
                    return new Response(
                        JSON.stringify({ access_token: 'fresh-token', expires_in: 3600 }),
                        { status: 200, headers: { 'content-type': 'application/json' } }
                    );
                }
                const auth = new Headers(init?.headers).get('authorization');
                if (auth === 'Bearer stale-token') {
                    return new Response(null, { status: 401 });
                }
                return new Response(JSON.stringify({ ok: true }), {
                    status: 200,
                    headers: { 'content-type': 'application/json' }
                });
            })
        );

        const refreshed = await client.fetchJson<{ ok: boolean }>('/users/7933825/osu', {
            lane: 'player'
        });
        expect(refreshed.status).toBe(200);
        expect(refreshed.data).toEqual({ ok: true });
        expect(step).toBe(3);

        // Rejects absolute external URLs (SSRF prevention)
        await expect(
            client.fetchJson('https://evil.com/steal', { lane: 'player' })
        ).rejects.toThrow();

        // Failed coalesced call does not poison subsequent requests for the same coalesceKey
        let attempts = 0;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                attempts++;
                if (attempts === 1) {
                    throw new Error('Transient socket error');
                }
                return new Response(JSON.stringify({ recovered: true }), {
                    status: 200,
                    headers: { 'content-type': 'application/json' }
                });
            })
        );

        await expect(
            client.fetchJson('/beatmapsets/999', { lane: 'player', coalesceKey: 'bms:999' })
        ).rejects.toThrow('Transient socket error');

        const retried = await client.fetchJson<{ recovered: boolean }>('/beatmapsets/999', {
            lane: 'player',
            coalesceKey: 'bms:999'
        });
        expect(retried.data).toEqual({ recovered: true });
        expect(attempts).toBe(2);
    });

    it('clears in-memory token on forceRefresh and never returns superseded token to concurrent local or peer callers', async () => {
        // Seed both Redis and local inMemory cache with a soon-to-be-revoked token
        await redis.set(
            'osu:app_token',
            JSON.stringify({ accessToken: 'revoked-token', expiresAtMs: Date.now() + 3_600_000 })
        );
        expect(await appTokenService.getAppToken()).toBe('revoked-token');

        // Second worker instance simulating another process sharing Redis
        const config = createConfig();
        const peerLimiter = new OsuRateLimiterService(redis.asRedis(), config);
        const peerTokenService = new OsuAppTokenService(redis.asRedis(), config, peerLimiter);

        let resolveExchange!: (res: Response) => void;
        let oauthCalls = 0;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                oauthCalls++;
                return new Promise<Response>((resolve) => {
                    resolveExchange = resolve;
                });
            })
        );

        // Worker 1 hits 401 and calls forceRefresh; while /oauth/token is still in-flight:
        // - a concurrent local getAppToken(false) must NOT receive the cleared in-memory token
        // - a concurrent peer worker calling getAppToken(true) must NOT read the old Redis token via waitForPeerToken
        const w1Forced = appTokenService.getAppToken(true);
        const w1ConcurrentRead = appTokenService.getAppToken(false);
        const w2PeerForced = peerTokenService.getAppToken(true);

        // Let peer polling tick once while Worker 1 is still awaiting /oauth/token
        await vi.advanceTimersByTimeAsync(150);

        resolveExchange(
            new Response(JSON.stringify({ access_token: 'brand-new-token', expires_in: 3600 }), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            })
        );

        // Advance past peer poll delay so Worker 2 reads the newly written token
        await vi.advanceTimersByTimeAsync(200);

        const [t1, tConcurrent, t2] = await Promise.all([w1Forced, w1ConcurrentRead, w2PeerForced]);
        expect(t1).toBe('brand-new-token');
        expect(tConcurrent).toBe('brand-new-token');
        expect(t2).toBe('brand-new-token');
        expect(oauthCalls).toBe(1);
    });
});
