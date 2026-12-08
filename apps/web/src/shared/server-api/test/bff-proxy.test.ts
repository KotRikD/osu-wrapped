import { ApiError, createApiClient } from '@/shared/api';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { GlobalStatsResponse, ReleaseStatus, WrappedReview } from '@osu-wrapped/contracts';
import { forwardToApi } from '../bff-proxy.js';
import { loadMonorepoEnv } from '../load-root-env.js';

function makeReleaseStatus(overrides: Partial<ReleaseStatus> = {}): ReleaseStatus {
    return {
        publicAccess: true,
        countdownEnabled: false,
        scheduledRelease: true,
        maintenance: false,
        seasonClosed: false,
        generationPaused: false,
        siteSettingsAt: 1_700_000_000_000,
        notice: '',
        allowed: true,
        authenticated: true,
        admin: false,
        owner: false,
        releaseAt: '2026-11-29T00:00:00.000Z',
        serverNow: 1_796_655_000_000,
        ...overrides
    };
}

function makeSampleReview(): WrappedReview {
    return {
        year: 2026,
        mode: 'osu',
        generatedAt: '2026-12-01T12:00:00.000Z',
        essentialsOnly: false,
        user: {
            id: 7933825,
            username: 'ronaldonater',
            avatar: 'https://a.ppy.sh/7933825',
            country: 'US',
            pp: 5432.1,
            rank: 12345
        },
        months: Array.from({ length: 12 }, (_, month) => ({
            month,
            count: month === 0 ? 100 : 0,
            available: true
        })),
        playcount: 100,
        replayViews: 42,
        medals: 3,
        accuracy: 98.75,
        combo: 1234,
        comboScoreId: 987654321,
        comboScore: null,
        favoriteMod: null,
        modUsage: [],
        club: null,
        top: [],
        mappers: [],
        artists: [],
        uniqueCounts: { mappers: 0, artists: 0, beatmaps: 0, mapsets: 0 },
        skillsets: { status: 'ready', total: 0, checked: 0, tagged: 0, rows: [] },
        beatmapAverages: {
            total: 0,
            mode: 'osu',
            metrics: {
                stars: { base: { value: null, count: 0 } },
                ar: { base: { value: null, count: 0 } },
                hp: { base: { value: null, count: 0 } },
                bpm: { base: { value: null, count: 0 } },
                od: { base: { value: null, count: 0 } },
                length: { base: { value: null, count: 0 } },
                cs: { base: { value: null, count: 0 } }
            }
        },
        favoriteScoreMaps: { mappers: [], artists: [] },
        sampleCount: 0,
        passedCount: 0,
        coverage: 'Sample coverage note.'
    };
}

function makeGlobalStats(): GlobalStatsResponse {
    return {
        year: 2026,
        mode: 'osu',
        top: [],
        popularBeatmapsets: [],
        rankedGenres: null,
        rankedMappers: null,
        source: 'osu!',
        sourceUrl: 'https://osu.ppy.sh/rankings/top-plays/osu',
        updatedAt: '2026-12-01T00:00:00.000Z',
        coverage: 'Top 1,000 PP rankings.'
    };
}

const TEST_DOCKER_API_URL = ['http', '://api:4000'].join('');

describe('Next.js BFF proxy (forwardToApi)', () => {
    it('strips spoofed x-internal-secret, injects real secret, and forwards cookies, origin, and query string', async () => {
        const fetchMock = vi.fn(
            async () =>
                new Response(JSON.stringify({ ok: true }), {
                    status: 200,
                    headers: { 'content-type': 'application/json' }
                })
        );
        const req = new Request('https://wrapped.kotworks.cyou/api/global?mode=taiko&version=9', {
            headers: {
                cookie: 'ow_session=abc',
                origin: 'https://wrapped.kotworks.cyou',
                'x-internal-secret': 'spoofed-secret'
            }
        });

        const res = await forwardToApi(req, ['global'], {
            apiInternalUrl: `${TEST_DOCKER_API_URL}/`,
            internalSecret: 'real-secret',
            fetchImpl: fetchMock
        });

        expect(res.status).toBe(200);
        const [targetUrl, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
        expect(targetUrl).toBe(`${TEST_DOCKER_API_URL}/api/v1/global?mode=taiko&version=9`);
        expect(init.redirect).toBe('manual');
        const forwardedHeaders = new Headers(init.headers);
        expect(forwardedHeaders.get('x-internal-secret')).toBe('real-secret');
        expect(forwardedHeaders.get('cookie')).toBe('ow_session=abc');
        expect(forwardedHeaders.get('origin')).toBe('https://wrapped.kotworks.cyou');
    });

    it('passes through 302 redirects and multiple Set-Cookie headers without following redirects', async () => {
        const headers = new Headers({
            location: '/?connected=1',
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer'
        });
        headers.append('set-cookie', 'ow_session=sealed; Path=/; HttpOnly; SameSite=Lax');
        headers.append('set-cookie', 'ow_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');

        const fetchMock = vi.fn(
            async () =>
                new Response(null, {
                    status: 302,
                    headers
                })
        );
        const req = new Request(
            'https://wrapped.kotworks.cyou/api/auth/callback?code=abc&state=xyz',
            { headers: { cookie: 'ow_state=old' } }
        );

        const res = await forwardToApi(req, ['auth', 'callback'], {
            apiInternalUrl: 'http://127.0.0.1:4000',
            internalSecret: 'real-secret',
            fetchImpl: fetchMock
        });

        expect(res.status).toBe(302);
        expect(res.headers.get('location')).toBe('/?connected=1');
        expect(res.headers.get('cache-control')).toBe('no-store');
        expect(res.headers.get('x-content-type-options')).toBe('nosniff');
        expect(res.headers.get('referrer-policy')).toBe('no-referrer');
        expect(res.headers.getSetCookie()).toEqual([
            'ow_session=sealed; Path=/; HttpOnly; SameSite=Lax',
            'ow_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'
        ]);
    });

    it('streams text/event-stream chunks immediately without buffering and preserves SSE headers', async () => {
        let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
        const encoder = new TextEncoder();
        const upstreamStream = new ReadableStream<Uint8Array>({
            start(controller) {
                streamController = controller;
                controller.enqueue(encoder.encode('data: {"type":"queued"}\n\n'));
            }
        });

        const fetchMock = vi.fn(
            async () =>
                new Response(upstreamStream, {
                    status: 200,
                    headers: {
                        'content-type': 'text/event-stream',
                        'cache-control': 'no-cache, no-transform',
                        'x-accel-buffering': 'no'
                    }
                })
        );
        const req = new Request(
            'https://wrapped.kotworks.cyou/api/wrapped/jobs/wrap:2026:1:osu/events',
            { headers: { cookie: 'ow_session=abc' } }
        );

        const res = await forwardToApi(req, ['wrapped', 'jobs', 'wrap:2026:1:osu', 'events'], {
            apiInternalUrl: TEST_DOCKER_API_URL,
            internalSecret: 'real-secret',
            fetchImpl: fetchMock
        });

        expect(res.status).toBe(200);
        expect(res.headers.get('content-type')).toContain('text/event-stream');
        expect(res.headers.get('cache-control')).toBe('no-cache, no-transform');
        expect(res.headers.get('x-accel-buffering')).toBe('no');

        const reader = res.body?.getReader();
        expect(reader).toBeDefined();
        const firstChunk = await reader!.read();
        expect(firstChunk.done).toBe(false);
        expect(new TextDecoder().decode(firstChunk.value)).toBe('data: {"type":"queued"}\n\n');

        streamController!.enqueue(encoder.encode(': ping\n\n'));
        streamController!.close();
        const secondChunk = await reader!.read();
        expect(new TextDecoder().decode(secondChunk.value)).toBe(': ping\n\n');
    });

    it('streams binary responses and preserves Retry-After and security headers', async () => {
        const bytes = new Uint8Array([0x5d, 0x00, 0x01, 0x02]);
        const fetchMock = vi.fn(
            async () =>
                new Response(bytes, {
                    status: 200,
                    headers: {
                        'content-type': 'application/octet-stream',
                        'cache-control': 'no-store',
                        'x-content-type-options': 'nosniff',
                        'referrer-policy': 'no-referrer',
                        'retry-after': '12'
                    }
                })
        );
        const req = new Request('https://wrapped.kotworks.cyou/api/replay?id=42');

        const res = await forwardToApi(req, ['replay'], {
            apiInternalUrl: TEST_DOCKER_API_URL,
            internalSecret: 'real-secret',
            fetchImpl: fetchMock
        });

        expect(res.status).toBe(200);
        expect(res.headers.get('content-type')).toBe('application/octet-stream');
        expect(res.headers.get('retry-after')).toBe('12');
        expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
    });

    it('rejects path traversal and malformed path segments without calling upstream', async () => {
        const fetchMock = vi.fn();
        const invalidCases: string[][] = [
            [],
            [''],
            ['..', 'admin'],
            ['wrapped', '%2e%2e', 'admin'],
            ['wrapped', 'foo%2fbar'],
            ['wrapped', 'foo\\bar'],
            ['wrapped', '%ZZ']
        ];

        for (const segments of invalidCases) {
            const req = new Request('https://wrapped.kotworks.cyou/api/bad');
            const res = await forwardToApi(req, segments, {
                apiInternalUrl: TEST_DOCKER_API_URL,
                internalSecret: 'real-secret',
                fetchImpl: fetchMock
            });
            expect(res.status).toBe(400);
        }

        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('forwards POST bodies and maps upstream transport failures to 502', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(
                new Response(null, {
                    status: 204
                })
            )
            .mockRejectedValueOnce(new Error('connect ECONNREFUSED'));

        const postReq = new Request('https://wrapped.kotworks.cyou/api/auth/logout', {
            method: 'POST',
            headers: {
                origin: 'https://wrapped.kotworks.cyou',
                'content-type': 'application/json'
            },
            body: JSON.stringify({ mode: 'osu' })
        });
        const okRes = await forwardToApi(postReq, ['auth', 'logout'], {
            apiInternalUrl: TEST_DOCKER_API_URL,
            internalSecret: 'real-secret',
            fetchImpl: fetchMock
        });
        expect(okRes.status).toBe(204);

        const failReq = new Request('https://wrapped.kotworks.cyou/api/release');
        const failRes = await forwardToApi(failReq, ['release'], {
            apiInternalUrl: TEST_DOCKER_API_URL,
            internalSecret: 'real-secret',
            fetchImpl: fetchMock
        });
        expect(failRes.status).toBe(502);
    });
});

describe('apiClient', () => {
    it('handles 200 complete and 202 queued responses from requestWrap', async () => {
        const review = makeSampleReview();
        const queuedJob = {
            jobId: 'wrap:2026:7933825:osu',
            mode: 'osu' as const,
            detail: 'full' as const,
            status: 'queued' as const,
            position: 2,
            totalQueued: 5,
            estimatedWaitSec: 10,
            retryAfterSec: 5
        };

        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(
                new Response(JSON.stringify(review), {
                    status: 200,
                    headers: { 'content-type': 'application/json' }
                })
            )
            .mockResolvedValueOnce(
                new Response(JSON.stringify(queuedJob), {
                    status: 202,
                    headers: {
                        'content-type': 'application/json',
                        'retry-after': '5'
                    }
                })
            );

        const client = createApiClient({ fetchImpl: fetchMock });

        const complete = await client.requestWrap({ mode: 'osu', detail: 'full' });
        expect(complete).toEqual({ kind: 'complete', review });

        const queued = await client.requestWrap({ mode: 'osu', detail: 'full' });
        expect(queued).toEqual({ kind: 'queued', job: queuedJob });
        expect(client.getJobEventsUrl('wrap:2026:7933825:osu')).toBe(
            '/api/wrapped/jobs/wrap%3A2026%3A7933825%3Aosu/events'
        );
    });

    it('throws structured ApiError for 429 Retry-After, 423 locked, and 401 unauthorized', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        statusCode: 429,
                        message: 'Please wait before refreshing your Wrapped again.',
                        retryAfterSec: 420
                    }),
                    {
                        status: 429,
                        headers: {
                            'content-type': 'application/json',
                            'retry-after': '420'
                        }
                    }
                )
            )
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        statusCode: 423,
                        message: 'osu! Wrapped is not open to the public yet.'
                    }),
                    { status: 423, headers: { 'content-type': 'application/json' } }
                )
            )
            .mockResolvedValueOnce(
                new Response(JSON.stringify({ statusCode: 401, message: 'Unauthorized' }), {
                    status: 401,
                    headers: { 'content-type': 'application/json' }
                })
            );

        const client = createApiClient({ fetchImpl: fetchMock });

        await expect(client.refreshWrap({ mode: 'osu', upgrade: false })).rejects.toMatchObject({
            name: 'ApiError',
            status: 429,
            retryAfterSec: 420,
            message: 'Please wait before refreshing your Wrapped again.'
        });

        await expect(client.getGlobalStats('osu')).rejects.toSatisfy(
            (err: unknown) =>
                err instanceof ApiError &&
                err.status === 423 &&
                err.message.includes('not open to the public')
        );

        await expect(client.getAdminSite()).rejects.toMatchObject({
            status: 401,
            message: 'Unauthorized'
        });
    });

    it('validates and calls release, count, job status, global, admin, logout, and replay endpoints', async () => {
        const review = makeSampleReview();
        const release = makeReleaseStatus();
        const globalStats = makeGlobalStats();
        const replayBytes = new Uint8Array([1, 2, 3, 4]);

        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(new Response(JSON.stringify(release), { status: 200 }))
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        count: 15,
                        maintenance: false,
                        seasonClosed: false,
                        generationPaused: false,
                        siteSettingsAt: 1_700_000_000_000,
                        notice: ''
                    }),
                    { status: 200 }
                )
            )
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        jobId: 'wrap:2026:7933825:osu',
                        mode: 'osu',
                        detail: 'full',
                        status: 'complete',
                        position: null,
                        totalQueued: 0,
                        estimatedWaitSec: null,
                        review
                    }),
                    { status: 200 }
                )
            )
            .mockResolvedValueOnce(new Response(JSON.stringify(globalStats), { status: 200 }))
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        users: [{ id: 7933825, username: 'ronaldonater', owner: true }]
                    }),
                    { status: 200 }
                )
            )
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        publicAccess: true,
                        countdownEnabled: false,
                        scheduledRelease: false
                    }),
                    { status: 200 }
                )
            )
            .mockResolvedValueOnce(
                new Response(
                    JSON.stringify({
                        queued: ['refresh-global-top-plays', 'refresh-ranked-mappers'],
                        alreadyRunning: []
                    }),
                    { status: 202 }
                )
            )
            .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
            .mockResolvedValueOnce(
                new Response(replayBytes, {
                    status: 200,
                    headers: { 'content-type': 'application/octet-stream' }
                })
            );

        const client = createApiClient({ fetchImpl: fetchMock });

        expect((await client.getRelease()).allowed).toBe(true);
        expect((await client.getCount()).count).toBe(15);
        expect((await client.getJobStatus('wrap:2026:7933825:osu')).review?.user.username).toBe(
            'ronaldonater'
        );
        expect((await client.getGlobalStats('osu')).mode).toBe('osu');
        expect((await client.mutateAdminUser('add', 'peppy')).users).toHaveLength(1);
        expect((await client.setAdminRelease('open')).publicAccess).toBe(true);
        expect((await client.refreshAdminSnapshots()).queued).toEqual([
            'refresh-global-top-plays',
            'refresh-ranked-mappers'
        ]);
        await client.logout();
        const bytes = await client.fetchReplayBytes('global-replay', 999, 'taiko');
        expect(new Uint8Array(bytes)).toEqual(replayBytes);
    });

    it('loads monorepo root .env without overriding already-set env vars', () => {
        const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'osu-wrapped-env-'));
        const appDir = path.join(tmpRoot, 'apps', 'web');
        fs.mkdirSync(appDir, { recursive: true });
        const keyFromRoot = 'OSU_WRAPPED_TEST_ROOT_ONLY_SECRET';
        const keyPreexisting = 'OSU_WRAPPED_TEST_EXISTING_SECRET';
        fs.writeFileSync(
            path.join(tmpRoot, '.env'),
            `${keyFromRoot}=from-root-env\n${keyPreexisting}=from-root\n`
        );
        process.env[keyPreexisting] = 'already-set';
        delete process.env[keyFromRoot];
        try {
            loadMonorepoEnv(appDir);
            expect(process.env[keyFromRoot]).toBe('from-root-env');
            expect(process.env[keyPreexisting]).toBe('already-set');
        } finally {
            delete process.env[keyFromRoot];
            delete process.env[keyPreexisting];
            fs.rmSync(tmpRoot, { recursive: true, force: true });
        }
    });
});
