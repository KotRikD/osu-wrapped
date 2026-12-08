import {
    type ExecutionContext,
    ForbiddenException,
    HttpStatus,
    Module,
    UnauthorizedException
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { NestFactory } from '@nestjs/core';
import type { Request, Response } from 'express';
import type { Redis } from 'ioredis';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GlobalStatsResponse } from '@osu-wrapped/contracts';
import { AppModule } from '../../../app.module.js';
import { DrizzleModule } from '../../../common/drizzle/drizzle.module.js';
import { type AppConfig, createDefaultAppConfig } from '../../../common/env/config.js';
import { EnvModule } from '../../../common/env/env.module.js';
import { RedisModule } from '../../../common/redis/redis.module.js';
import { RATE_LIMIT_METADATA_KEY } from '../../../common/security/rate-limit.guard.js';
import { SecurityModule } from '../../../common/security/security.module.js';
import { AdminModule } from '../../admin/admin.module.js';
import type { ReleaseGateService } from '../../admin/release-gate.service.js';
import { AuthModule } from '../../auth/auth.module.js';
import { type AuthSession, SESSION_COOKIE_NAME, SessionCrypto } from '../../auth/session-crypto.js';
import { SessionGuard } from '../../auth/session.guard.js';
import { GlobalModule } from '../../global/global.module.js';
import type { GlobalService } from '../../global/global.service.js';
import { OsuApiModule } from '../../osu-api/osu-api.module.js';
import { OsuAppTokenService } from '../../osu-api/osu-app-token.service.js';
import { OsuClientService } from '../../osu-api/osu-client.service.js';
import { OsuRateLimiterService } from '../../osu-api/osu-rate-limiter.service.js';
import { InMemoryRedis } from '../../osu-api/test/in-memory-redis.js';
import { MediaController } from '../media.controller.js';
import { MediaModule } from '../media.module.js';
import { MediaService } from '../media.service.js';

const TEST_SECRET = 'media-test-session-secret-at-least-32-chars';

function makeConfig(mediaCacheDir: string, overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        ...createDefaultAppConfig(),
        sessionSecret: TEST_SECRET,
        mediaCacheDir,
        releaseAt: '2026-11-29T00:00:00.000Z',
        ...overrides
    };
}

function makeSession(userId = 123, overrides: Partial<AuthSession> = {}): AuthSession {
    return {
        kind: 'session',
        userId,
        username: `Player${userId}`,
        playmode: 'osu',
        token: `private-oauth-token-${userId}`,
        exp: Date.now() + 3600_000,
        ...overrides
    };
}

function makeGlobalTopStats(scoreIds: number[]): GlobalStatsResponse {
    return {
        year: 2026,
        mode: 'osu',
        top: scoreIds.map((scoreId, idx) => ({
            scoreId,
            bpm: 180,
            replayAvailable: true,
            previewUrl: null,
            userId: 9000 + idx,
            username: `TopPlayer${idx}`,
            beatmapId: 1000 + idx,
            title: 'Song',
            artist: 'Artist',
            version: 'Extra',
            creator: 'Mapper',
            cover: null,
            pp: 1500 - idx,
            combo: 500,
            fullCombo: true,
            accuracy: 99.1,
            mods: 'HDDT',
            rank: 'SH',
            date: '2026-06-01T00:00:00.000Z'
        })),
        popularBeatmapsets: [],
        rankedGenres: null,
        rankedMappers: null,
        source: 'osu!',
        sourceUrl: 'https://osu.ppy.sh/rankings/top-plays/osu',
        updatedAt: '2026-12-01T00:00:00.000Z',
        coverage: 'test'
    };
}

function createMockResponse() {
    const headers: Record<string, string | string[]> = {};
    let statusCode = 200;
    let sentBody: unknown;
    const res = {
        setHeader(name: string, value: string | string[]) {
            headers[name] = value;
            return res;
        },
        getHeader(name: string) {
            return headers[name];
        },
        status(code: number) {
            statusCode = code;
            return res;
        },
        send(body: unknown) {
            sentBody = body;
            return res;
        }
    } as unknown as Response;
    return {
        res,
        headers,
        getStatusCode: () => statusCode,
        getSentBody: () => sentBody
    };
}

function createGuardContext(
    req: Partial<Request & { session?: AuthSession }>,
    handler: (...args: unknown[]) => unknown
): ExecutionContext {
    return {
        switchToHttp: () => ({
            getRequest: () => req,
            getResponse: () => ({})
        }),
        getHandler: () => handler,
        getClass: () => MediaController
    } as unknown as ExecutionContext;
}

describe('MediaService & MediaController', () => {
    let tempDirs: string[] = [];

    async function createTempDir(): Promise<string> {
        const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'osu-wrapped-media-'));
        tempDirs.push(dir);
        return dir;
    }

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-07T12:00:00.000Z'));
    });

    afterEach(async () => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.useRealTimers();
        await Promise.all(
            tempDirs.map((dir) =>
                fs.rm(dir, { recursive: true, force: true }).catch(() => undefined)
            )
        );
        tempDirs = [];
    });

    function buildHarness(opts: {
        cacheDir: string;
        configOverrides?: Partial<AppConfig>;
        cacheRedis?: Redis;
        queueRedis?: InMemoryRedis;
        globalTopIds?: number[];
        publicAccess?: boolean;
        isAdmin?: boolean;
    }) {
        const config = makeConfig(opts.cacheDir, opts.configOverrides);
        const queueRedis = opts.queueRedis ?? new InMemoryRedis();
        const cacheRedis = opts.cacheRedis ?? new InMemoryRedis().asRedis();
        const rateLimiter = new OsuRateLimiterService(queueRedis.asRedis(), config);
        const appTokenService = new OsuAppTokenService(queueRedis.asRedis(), config, rateLimiter);
        const osuClient = new OsuClientService(config, rateLimiter, appTokenService);
        const globalService = {
            getGlobalStats: vi.fn(async () => makeGlobalTopStats(opts.globalTopIds ?? [991]))
        } as unknown as GlobalService;

        const releaseGate = {
            getStatus: vi.fn(async (_now?: number, session?: AuthSession | null) => {
                const publicAccess = opts.publicAccess ?? true;
                const admin = Boolean(session && opts.isAdmin);
                return {
                    publicAccess,
                    countdownEnabled: !publicAccess,
                    scheduledRelease: publicAccess,
                    maintenance: false,
                    seasonClosed: false,
                    generationPaused: false,
                    siteSettingsAt: Date.now(),
                    notice: '',
                    allowed: publicAccess || admin,
                    authenticated: Boolean(session),
                    admin,
                    owner: false,
                    releaseAt: config.releaseAt,
                    serverNow: Date.now()
                };
            })
        } as unknown as ReleaseGateService;

        const sessionCrypto = new SessionCrypto(config);
        const service = new MediaService(
            config,
            cacheRedis,
            queueRedis.asRedis(),
            osuClient,
            globalService
        );
        const controller = new MediaController(service, releaseGate, sessionCrypto, config);

        return {
            config,
            queueRedis,
            cacheRedis,
            rateLimiter,
            osuClient,
            globalService,
            releaseGate,
            sessionCrypto,
            service,
            controller
        };
    }

    it('Review Focus #3 (/cover): rejects SSRF URLs, redirects, invalid MIME, and >2 MiB streams, and caches validated covers on disk for 7d', async () => {
        const cacheDir = await createTempDir();
        const h = buildHarness({ cacheDir });

        const badUrls = [
            '',
            'not-a-url',
            'https://evil.com/beatmaps/1/covers/cover.jpg',
            'https://assets.ppy.sh@evil.com/beatmaps/1/covers/cover.jpg',
            'https://user:pass@assets.ppy.sh/beatmaps/1/covers/cover.jpg',
            'https://assets.ppy.sh.evil.com/beatmaps/1/covers/cover.jpg',
            `${'http'}://assets.ppy.sh/beatmaps/1/covers/cover.jpg`,
            'https://assets.ppy.sh:8443/beatmaps/1/covers/cover.jpg',
            'https://assets.ppy.sh/other.jpg',
            'https://assets.ppy.sh/beatmaps/1/covers/card.jpg',
            'https://assets.ppy.sh/beatmaps/1/covers/../secret.png'
        ];
        const spyNoCall = vi.fn();
        vi.stubGlobal('fetch', spyNoCall);
        for (const bad of badUrls) {
            await expect(h.service.getCover(bad)).rejects.toMatchObject({
                status: HttpStatus.BAD_REQUEST
            });
        }
        expect(spyNoCall).not.toHaveBeenCalled();

        // 302 redirect (fetch rejects under redirect: 'error') -> 502
        vi.stubGlobal(
            'fetch',
            vi.fn(async (_url: string | URL, init?: RequestInit) => {
                expect(init?.redirect).toBe('error');
                throw new TypeError('Failed to fetch: redirect not allowed');
            })
        );
        await expect(
            h.service.getCover('https://assets.ppy.sh/beatmaps/10/covers/cover.jpg')
        ).rejects.toMatchObject({ status: HttpStatus.BAD_GATEWAY });

        // text/html MIME -> cancels stream & throws 502
        let htmlCancelled = false;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                const body = new ReadableStream({
                    cancel() {
                        htmlCancelled = true;
                    }
                });
                return new Response(body, {
                    status: 200,
                    headers: { 'content-type': 'text/html; charset=utf-8' }
                });
            })
        );
        await expect(
            h.service.getCover('https://assets.ppy.sh/beatmaps/11/covers/cover.jpg')
        ).rejects.toMatchObject({ status: HttpStatus.BAD_GATEWAY });
        expect(htmlCancelled).toBe(true);

        // >2 MiB declared Content-Length -> cancels stream & throws 502
        let declaredCancelled = false;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                const body = new ReadableStream({
                    cancel() {
                        declaredCancelled = true;
                    }
                });
                return new Response(body, {
                    status: 200,
                    headers: {
                        'content-type': 'image/jpeg',
                        'content-length': String(2 * 1024 * 1024 + 1)
                    }
                });
            })
        );
        await expect(
            h.service.getCover('https://assets.ppy.sh/beatmaps/12/covers/cover.jpg')
        ).rejects.toMatchObject({ status: HttpStatus.BAD_GATEWAY });
        expect(declaredCancelled).toBe(true);

        // >2 MiB chunked stream -> cancels reader & throws 502
        let part = 0;
        let chunkCancelled = false;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                const body = new ReadableStream<Uint8Array>({
                    pull(ctrl) {
                        ctrl.enqueue(new Uint8Array(part++ === 0 ? 2 * 1024 * 1024 : 1));
                    },
                    cancel() {
                        chunkCancelled = true;
                    }
                });
                return new Response(body, {
                    status: 200,
                    headers: { 'content-type': 'image/jpeg' }
                });
            })
        );
        await expect(
            h.service.getCover('https://assets.ppy.sh/beatmaps/13/covers/cover.jpg')
        ).rejects.toMatchObject({ status: HttpStatus.BAD_GATEWAY });
        expect(chunkCancelled).toBe(true);

        // Valid cover strips query/hash, caches on disk for 7d, and serves cache hit without fetch
        const fetchValid = vi.fn(async (input: string | URL, init?: RequestInit) => {
            expect(String(input)).toBe('https://assets.ppy.sh/beatmaps/123/covers/cover@2x.jpg');
            expect(init?.redirect).toBe('error');
            return new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
                status: 200,
                headers: { 'content-type': 'image/jpeg' }
            });
        });
        vi.stubGlobal('fetch', fetchValid);

        const first = await h.service.getCover(
            'https://assets.ppy.sh/beatmaps/123/covers/cover@2x.jpg?1738291000#cache'
        );
        expect(first.contentType).toBe('image/jpeg');
        expect(first.body).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
        expect(fetchValid).toHaveBeenCalledTimes(1);

        // Second call hits disk cache (0 upstream calls)
        const second = await h.service.getCover(
            'https://assets.ppy.sh/beatmaps/123/covers/cover@2x.jpg?999999'
        );
        expect(second).toEqual(first);
        expect(fetchValid).toHaveBeenCalledTimes(1);

        // After 7d TTL, disk cache expires and fetches fresh
        await vi.advanceTimersByTimeAsync(7 * 24 * 3600 * 1000 + 1);
        await h.service.getCover('https://assets.ppy.sh/beatmaps/123/covers/cover@2x.jpg');
        expect(fetchValid).toHaveBeenCalledTimes(2);
    });

    it('Review Focus #3 (/avatar & /medal-image): enforces strict ID/filename validation, MIME checks, and byte caps', async () => {
        const cacheDir = await createTempDir();
        const h = buildHarness({ cacheDir });

        const noFetch = vi.fn();
        vi.stubGlobal('fetch', noFetch);
        for (const badId of ['', '0', '-5', 'abc', 'https://bad.example', '123/evil']) {
            await expect(h.service.getAvatar(badId)).rejects.toMatchObject({
                status: HttpStatus.BAD_REQUEST
            });
        }
        for (const badFile of [
            '',
            '../secret.png',
            'bad.jpg',
            `${'a'.repeat(150)}.png`,
            'a/b.png'
        ]) {
            await expect(h.service.getMedalImage(badFile)).rejects.toMatchObject({
                status: HttpStatus.BAD_REQUEST
            });
        }
        expect(noFetch).not.toHaveBeenCalled();

        // Avatar rejects non-image MIME -> 502
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL, init?: RequestInit) => {
                expect(String(input)).toBe('https://a.ppy.sh/123');
                expect(init?.redirect).toBe('error');
                return new Response('<html>err</html>', {
                    status: 200,
                    headers: { 'content-type': 'text/html' }
                });
            })
        );
        await expect(h.service.getAvatar('123')).rejects.toMatchObject({
            status: HttpStatus.BAD_GATEWAY
        });

        // Valid avatar (image/avif) caches on disk
        const avatarFetch = vi.fn(
            async () =>
                new Response(new Uint8Array([1, 2, 3, 4]), {
                    status: 200,
                    headers: { 'content-type': 'image/avif' }
                })
        );
        vi.stubGlobal('fetch', avatarFetch);
        const av1 = await h.service.getAvatar('123');
        expect(av1.contentType).toBe('image/avif');
        const av2 = await h.service.getAvatar('123');
        expect(av2.body).toEqual(Buffer.from([1, 2, 3, 4]));
        expect(avatarFetch).toHaveBeenCalledTimes(1);

        // Medal image: 404 upstream -> 404, non-png MIME -> 502, >512 KiB -> 502, valid image/png -> cached
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response(null, { status: 404 }))
        );
        await expect(h.service.getMedalImage('missing-medal.png')).rejects.toMatchObject({
            status: HttpStatus.NOT_FOUND
        });

        vi.stubGlobal(
            'fetch',
            vi.fn(
                async () =>
                    new Response(new Uint8Array([1, 2]), {
                        status: 200,
                        headers: { 'content-type': 'image/jpeg' }
                    })
            )
        );
        await expect(h.service.getMedalImage('wrong-mime@2x.png')).rejects.toMatchObject({
            status: HttpStatus.BAD_GATEWAY
        });

        vi.stubGlobal(
            'fetch',
            vi.fn(
                async () =>
                    new Response(new Uint8Array(512 * 1024 + 1), {
                        status: 200,
                        headers: { 'content-type': 'image/png' }
                    })
            )
        );
        await expect(h.service.getMedalImage('oversize.png')).rejects.toMatchObject({
            status: HttpStatus.BAD_GATEWAY
        });

        const medalFetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
            expect(String(input)).toBe('https://assets.ppy.sh/medals/web/all-secret-rare@2x.png');
            expect(init?.redirect).toBe('error');
            return new Response(new Uint8Array([137, 80, 78, 71]), {
                status: 200,
                headers: { 'content-type': 'image/png' }
            });
        });
        vi.stubGlobal('fetch', medalFetch);
        const medal = await h.service.getMedalImage('all-secret-rare@2x.png');
        expect(medal.contentType).toBe('image/png');
        await h.service.getMedalImage('all-secret-rare@2x.png');
        expect(medalFetch).toHaveBeenCalledTimes(1);
    });

    it('Review Focus #3 (/artist-image): enforces TheAudioDB host/path allowlist, 512 KiB cap, 25 req/min Redis guard (429), and disk/404 caching', async () => {
        const cacheDir = await createTempDir();
        const h = buildHarness({ cacheDir });

        // Rejects invalid artist names before Redis or fetch
        const noFetch = vi.fn();
        vi.stubGlobal('fetch', noFetch);
        for (const bad of ['', '   ', 'a'.repeat(151), 'Bad\u0007Name']) {
            await expect(h.service.getArtistImage(bad)).rejects.toMatchObject({
                status: HttpStatus.BAD_REQUEST
            });
        }
        expect(noFetch).not.toHaveBeenCalled();

        // Hostile thumbnail URL -> 404 and negative-cached for 1h (subsequent call skips fetch & RL)
        const hostileFetch = vi.fn(async () =>
            Response.json({
                artists: [
                    {
                        strArtist: 'Hostile',
                        strArtistThumb: 'https://example.com/private.jpg'
                    }
                ]
            })
        );
        vi.stubGlobal('fetch', hostileFetch);
        await expect(h.service.getArtistImage('Hostile')).rejects.toMatchObject({
            status: HttpStatus.NOT_FOUND
        });
        await expect(h.service.getArtistImage('hostile')).rejects.toMatchObject({
            status: HttpStatus.NOT_FOUND
        });
        expect(hostileFetch).toHaveBeenCalledTimes(1);

        // Oversized (>512 KiB) thumbnail -> 502
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL) => {
                const url = String(input);
                if (url.includes('search.php')) {
                    return Response.json({
                        artists: [
                            {
                                strArtist: 'BigArtist',
                                strArtistThumb:
                                    'https://r2.theaudiodb.com/images/media/artist/thumb/big_1.jpg'
                            }
                        ]
                    });
                }
                return new Response(new Uint8Array(512 * 1024 + 1), {
                    status: 200,
                    headers: { 'content-type': 'image/jpeg' }
                });
            })
        );
        await expect(h.service.getArtistImage('BigArtist')).rejects.toMatchObject({
            status: HttpStatus.BAD_GATEWAY
        });

        // Coalesces concurrent requests for normalized name, appends /small, caches on disk & Redis 24h
        const urls: string[] = [];
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL, init?: RequestInit) => {
                const url = String(input);
                urls.push(url);
                expect(init?.redirect).toBe('error');
                if (url.includes('search.php')) {
                    return Response.json({
                        artists: [
                            {
                                strArtist: 'Camellia',
                                strArtistThumb:
                                    'https://r2.theaudiodb.com/images/media/artist/thumb/cam_01.jpg'
                            }
                        ]
                    });
                }
                expect(url).toBe(
                    'https://r2.theaudiodb.com/images/media/artist/thumb/cam_01.jpg/small'
                );
                return new Response(new Uint8Array([9, 8, 7]), {
                    status: 200,
                    headers: { 'content-type': 'image/jpeg' }
                });
            })
        );
        const [a, b] = await Promise.all([
            h.service.getArtistImage('Camellia'),
            h.service.getArtistImage('CAMELLIA')
        ]);
        expect(a).toEqual(b);
        expect(a.contentType).toBe('image/jpeg');
        expect(urls).toHaveLength(2);
        // Subsequent fetch hits disk without upstream call
        await h.service.getArtistImage('camellia');
        expect(urls).toHaveLength(2);

        // Enforces <= 25 req/min in Redis (`ext:audiodb:rl`)
        await h.queueRedis.del('ext:audiodb:rl');
        let upstreamCount = 0;
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                upstreamCount++;
                return Response.json({ artists: null });
            })
        );
        for (let i = 0; i < 25; i++) {
            await expect(h.service.getArtistImage(`Uncached ${i}`)).rejects.toMatchObject({
                status: HttpStatus.NOT_FOUND
            });
        }
        expect(upstreamCount).toBe(25);
        await expect(h.service.getArtistImage('RateLimited26th')).rejects.toMatchObject({
            status: HttpStatus.TOO_MANY_REQUESTS
        });
        expect(upstreamCount).toBe(25);

        // After 60s window expires, upstream requests are permitted again
        await vi.advanceTimersByTimeAsync(60_001);
        await expect(h.service.getArtistImage('AllowedAfterWindow')).rejects.toMatchObject({
            status: HttpStatus.NOT_FOUND
        });
        expect(upstreamCount).toBe(26);
    });

    it('Review Focus #4 (/replay & /global-replay): enforces ownership & global top-25 authorization BEFORE calling fetchReplayBytes or touching replay bucket', async () => {
        const cacheDir = await createTempDir();
        const h = buildHarness({ cacheDir, globalTopIds: [991] });
        const session = makeSession(123);

        const acquireSpy = vi.spyOn(h.rateLimiter, 'acquire');
        const fetchJsonSpy = vi.spyOn(h.osuClient, 'fetchJson');
        const fetchReplaySpy = vi.spyOn(h.osuClient, 'fetchReplayBytes');

        // 1. /replay?id=999 owned by user 999 (!== session.userId 123) -> 403, ZERO fetchReplayBytes / ZERO 'replay' bucket calls
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL) => {
                expect(String(input)).toBe('https://osu.ppy.sh/api/v2/scores/999');
                return Response.json({ id: 999, user_id: 999, has_replay: true });
            })
        );
        await expect(h.service.getPersonalReplay('999', session)).rejects.toBeInstanceOf(
            ForbiddenException
        );
        expect(fetchReplaySpy).not.toHaveBeenCalled();
        expect(acquireSpy).not.toHaveBeenCalledWith('replay', expect.anything());

        // 2. /replay?id=998 owned by user 123 with has_replay: false -> 404, ZERO fetchReplayBytes
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => Response.json({ id: 998, user_id: 123, has_replay: false }))
        );
        await expect(h.service.getPersonalReplay('998', session)).rejects.toMatchObject({
            status: HttpStatus.NOT_FOUND
        });
        expect(fetchReplaySpy).not.toHaveBeenCalled();
        expect(acquireSpy).not.toHaveBeenCalledWith('replay', expect.anything());

        // 3. /global-replay?id=999&mode=osu where 999 is NOT in global top 25 -> 403, ZERO /scores/999 AND ZERO fetchReplayBytes calls
        fetchJsonSpy.mockClear();
        acquireSpy.mockClear();
        await expect(h.service.getGlobalReplay('999', 'osu', session)).rejects.toBeInstanceOf(
            ForbiddenException
        );
        expect(fetchJsonSpy).not.toHaveBeenCalled();
        expect(fetchReplaySpy).not.toHaveBeenCalled();
        expect(acquireSpy).not.toHaveBeenCalledWith('replay', expect.anything());

        // 3b. /global-replay invalid id or mode fails 400 before touching globalService or osuClient
        await expect(h.service.getGlobalReplay('bad', 'osu', session)).rejects.toMatchObject({
            status: HttpStatus.BAD_REQUEST
        });
        await expect(
            h.service.getGlobalReplay('991', 'invalid-mode', session)
        ).rejects.toMatchObject({
            status: HttpStatus.BAD_REQUEST
        });
        expect(fetchJsonSpy).not.toHaveBeenCalled();
        expect(fetchReplaySpy).not.toHaveBeenCalled();

        // 4. Authorized /replay & /global-replay via controller -> application/octet-stream + Cache-Control: no-store
        vi.stubGlobal(
            'fetch',
            vi.fn(async (input: string | URL, init?: RequestInit) => {
                const url = String(input);
                const auth = new Headers(init?.headers).get('authorization');
                expect(auth).toBe(`Bearer ${session.token}`);
                expect(init?.redirect).toBe('error');
                if (url.endsWith('/download')) {
                    return new Response(new Uint8Array([10, 20, 30, 40]), {
                        status: 200,
                        headers: { 'content-type': 'application/octet-stream' }
                    });
                }
                if (url.endsWith('/scores/456')) {
                    return Response.json({ id: 456, user_id: 123, has_replay: true });
                }
                if (url.endsWith('/scores/991')) {
                    return Response.json({ id: 991, user_id: 9999, has_replay: true });
                }
                throw new Error(`Unexpected URL ${url}`);
            })
        );

        const personalRes = createMockResponse();
        await h.controller.getReplay('456', session, personalRes.res);
        expect(personalRes.getStatusCode()).toBe(200);
        expect(personalRes.headers['Content-Type']).toBe('application/octet-stream');
        expect(personalRes.headers['Cache-Control']).toBe('no-store');
        expect(personalRes.headers['X-Content-Type-Options']).toBe('nosniff');
        expect(personalRes.getSentBody()).toEqual(Buffer.from([10, 20, 30, 40]));
        expect(fetchReplaySpy).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(6_000);

        const globalRes = createMockResponse();
        await h.controller.getGlobalReplay('991', 'osu', session, globalRes.res);
        expect(globalRes.getStatusCode()).toBe(200);
        expect(globalRes.headers['Content-Type']).toBe('application/octet-stream');
        expect(globalRes.headers['Cache-Control']).toBe('no-store');
        expect(globalRes.getSentBody()).toEqual(Buffer.from([10, 20, 30, 40]));
        expect(fetchReplaySpy).toHaveBeenCalledTimes(2);
    });

    it('enforces SessionGuard, RateLimit metadata, pre-release gate, Cache-Control headers, and NestJS DI', async () => {
        const cacheDir = await createTempDir();
        const preRelease = buildHarness({ cacheDir, publicAccess: false, isAdmin: false });
        const sessionGuard = new SessionGuard(preRelease.sessionCrypto);

        // Guards & rate-limit metadata on MediaController
        for (const method of ['getReplay', 'getGlobalReplay'] as const) {
            const handler = MediaController.prototype[method] as (...args: unknown[]) => unknown;
            const guards = Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[];
            expect(guards).toContain(SessionGuard);
            expect(() =>
                sessionGuard.canActivate(createGuardContext({ headers: {} }, handler))
            ).toThrow(UnauthorizedException);
            expect(Reflect.getMetadata(RATE_LIMIT_METADATA_KEY, handler)).toBeDefined();
        }

        // Pre-release non-admin receives 423 on media routes
        await expect(
            preRelease.controller.getCover(
                'https://assets.ppy.sh/beatmaps/1/covers/cover.jpg',
                { headers: {} } as Request,
                createMockResponse().res
            )
        ).rejects.toMatchObject({ status: HttpStatus.LOCKED });

        // Pre-release admin receives 200 with Cache-Control: no-store
        const adminHarness = buildHarness({ cacheDir, publicAccess: false, isAdmin: true });
        vi.stubGlobal(
            'fetch',
            vi.fn(
                async () =>
                    new Response(new Uint8Array([1, 2, 3]), {
                        status: 200,
                        headers: { 'content-type': 'image/jpeg' }
                    })
            )
        );
        const adminCookie = `${SESSION_COOKIE_NAME}=${adminHarness.sessionCrypto.seal(makeSession(7933825))}`;
        const adminRes = createMockResponse();
        await adminHarness.controller.getCover(
            'https://assets.ppy.sh/beatmaps/1/covers/cover.jpg',
            { headers: { cookie: adminCookie } } as Request,
            adminRes.res
        );
        expect(adminRes.headers['Cache-Control']).toBe('no-store');

        // Post-release sets public Cache-Control headers
        const publicHarness = buildHarness({ cacheDir, publicAccess: true });
        const publicCoverRes = createMockResponse();
        await publicHarness.controller.getCover(
            'https://assets.ppy.sh/beatmaps/1/covers/cover.jpg',
            { headers: {} } as Request,
            publicCoverRes.res
        );
        expect(publicCoverRes.headers['Cache-Control']).toBe('public, max-age=86400');

        const publicAvatarRes = createMockResponse();
        await publicHarness.controller.getAvatar(
            '42',
            { headers: {} } as Request,
            publicAvatarRes.res
        );
        expect(publicAvatarRes.headers['Cache-Control']).toBe('public, max-age=3600');

        // Disconnected Redis cache still serves disk cache without crashing
        const brokenCacheRedis = {
            status: 'end',
            connect: vi.fn(),
            get: vi.fn(async () => {
                throw new Error('Redis offline');
            }),
            set: vi.fn(async () => {
                throw new Error('Redis offline');
            })
        } as unknown as Redis;
        const offlineRedisHarness = buildHarness({ cacheDir, cacheRedis: brokenCacheRedis });
        const noFetchOnDiskHit = vi.fn();
        vi.stubGlobal('fetch', noFetchOnDiskHit);
        const diskCover = await offlineRedisHarness.service.getCover(
            'https://assets.ppy.sh/beatmaps/1/covers/cover.jpg'
        );
        expect(diskCover.contentType).toBe('image/jpeg');
        expect(noFetchOnDiskHit).not.toHaveBeenCalled();
        expect(brokenCacheRedis.get).not.toHaveBeenCalled();

        // Verify AppModule imports & DI resolution
        const appImports = Reflect.getMetadata('imports', AppModule) as unknown[];
        expect(appImports).toContain(GlobalModule);
        expect(appImports).toContain(MediaModule);

        @Module({
            imports: [
                EnvModule,
                DrizzleModule,
                RedisModule,
                SecurityModule,
                OsuApiModule,
                AuthModule,
                AdminModule,
                GlobalModule,
                MediaModule
            ]
        })
        class MediaDiTestModule {}

        const diApp = await NestFactory.createApplicationContext(MediaDiTestModule, {
            logger: false
        });
        try {
            expect(diApp.get(MediaService)).toBeInstanceOf(MediaService);
            expect(diApp.get(MediaController)).toBeInstanceOf(MediaController);
        } finally {
            await diApp.close();
        }
    });
});
