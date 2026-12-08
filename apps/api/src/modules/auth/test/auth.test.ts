import {
    type ExecutionContext,
    ForbiddenException,
    Global,
    HttpStatus,
    Module,
    ServiceUnavailableException,
    UnauthorizedException
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { NestFactory } from '@nestjs/core';
import type { Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../../app.module.js';
import { DrizzleModule } from '../../../common/drizzle/drizzle.module.js';
import { APP_CONFIG, type AppConfig, createDefaultAppConfig } from '../../../common/env/config.js';
import { EnvModule } from '../../../common/env/env.module.js';
import { RedisModule } from '../../../common/redis/redis.module.js';
import { OriginGuard } from '../../../common/security/origin.guard.js';
import { SecurityModule } from '../../../common/security/security.module.js';
import { AdminModule } from '../../admin/admin.module.js';
import type { ReleaseGateService } from '../../admin/release-gate.service.js';
import { CommunityModule } from '../../community/community.module.js';
import { OsuApiModule } from '../../osu-api/osu-api.module.js';
import { OsuAppTokenService } from '../../osu-api/osu-app-token.service.js';
import { OsuClientService } from '../../osu-api/osu-client.service.js';
import { OsuRateLimiterService } from '../../osu-api/osu-rate-limiter.service.js';
import { InMemoryRedis } from '../../osu-api/test/in-memory-redis.js';
import { AuthController } from '../auth.controller.js';
import { AuthModule } from '../auth.module.js';
import { AuthService, SIGN_OUT_CLEANUP_HOOK, type SignOutCleanupHook } from '../auth.service.js';
import { CurrentSession } from '../current-session.decorator.js';
import { OwnerGuard } from '../owner.guard.js';
import {
    type AuthSession,
    type AuthenticatedRequest,
    OAUTH_STATE_COOKIE_NAME,
    SESSION_COOKIE_NAME,
    SessionCrypto
} from '../session-crypto.js';
import { SessionGuard } from '../session.guard.js';

const TEST_SESSION_SECRET = 'auth-test-session-secret-at-least-32-chars';

function createConfig(overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        ...createDefaultAppConfig(),
        sessionSecret: TEST_SESSION_SECRET,
        osuClientId: '12345',
        osuClientSecret: 'osu-client-secret',
        osuRedirectUri: 'https://wrapped.kotworks.cyou/api/v1/auth/callback',
        siteUrl: 'https://wrapped.kotworks.cyou',
        siteOrigin: 'https://wrapped.kotworks.cyou',
        ownerOsuUserId: 7933825,
        ...overrides
    };
}

function createMockExecutionContext(req: Partial<AuthenticatedRequest>): ExecutionContext {
    return {
        switchToHttp: () => ({
            getRequest: () => req,
            getResponse: () => ({})
        }),
        getHandler: () => () => undefined,
        getClass: () => class DummyController {}
    } as unknown as ExecutionContext;
}

interface MockResponseHandle {
    res: Response;
    headers: Record<string, string | string[]>;
    redirectCalls: Array<{ status: number; url: string }>;
    getCookies(): string[];
}

function createMockResponse(): MockResponseHandle {
    const headers: Record<string, string | string[]> = {};
    const redirectCalls: Array<{ status: number; url: string }> = [];
    const res = {
        setHeader(name: string, value: string | string[]) {
            headers[name] = value;
            return res;
        },
        getHeader(name: string) {
            return headers[name];
        },
        redirect(statusOrUrl: number | string, maybeUrl?: string) {
            if (typeof statusOrUrl === 'number' && typeof maybeUrl === 'string') {
                redirectCalls.push({ status: statusOrUrl, url: maybeUrl });
            } else {
                redirectCalls.push({ status: 302, url: String(statusOrUrl) });
            }
            return res;
        }
    } as unknown as Response;

    return {
        res,
        headers,
        redirectCalls,
        getCookies(): string[] {
            const raw = headers['Set-Cookie'];
            if (!raw) {
                return [];
            }
            return Array.isArray(raw) ? raw : [raw];
        }
    };
}

function extractCookieValue(setCookieHeader: string, name: string): string | null {
    const prefix = `${name}=`;
    if (!setCookieHeader.startsWith(prefix)) {
        return null;
    }
    const semi = setCookieHeader.indexOf(';');
    return semi === -1
        ? setCookieHeader.slice(prefix.length)
        : setCookieHeader.slice(prefix.length, semi);
}

describe('AuthModule', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-10-15T12:00:00.000Z'));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    describe('SessionCrypto', () => {
        it('seals and unseals payloads with AES-256-GCM and rejects tampering, wrong secret length, oversized tokens, and expiry', () => {
            const crypto = new SessionCrypto(createConfig());
            const payload: AuthSession = {
                kind: 'session',
                userId: 7933825,
                username: 'ronaldonater',
                playmode: 'osu',
                token: 'oauth-access-token',
                exp: Date.now() + 60_000
            };

            const sealed = crypto.seal(payload);
            expect(sealed).toMatch(/^[A-Za-z0-9_-]+$/);
            expect(crypto.unseal<AuthSession>(sealed)).toEqual(payload);
            expect(crypto.unsealSession(sealed)).toEqual(payload);

            // Tamper rejection (both mid-ciphertext byte and trailing base64url char)
            const mid = Math.floor(sealed.length / 2);
            const midFlipped = sealed[mid] === 'A' ? 'B' : 'A';
            const midTampered = sealed.slice(0, mid) + midFlipped + sealed.slice(mid + 1);
            expect(crypto.unseal(midTampered)).toBeNull();
            expect(crypto.unsealSession(midTampered)).toBeNull();

            const tamperedChar = sealed.endsWith('A') ? 'B' : 'A';
            const tampered = sealed.slice(0, -1) + tamperedChar;
            expect(crypto.unseal(tampered)).toBeNull();
            expect(crypto.unsealSession(tampered)).toBeNull();

            // Oversized and non-base64url rejection
            expect(crypto.unseal('a'.repeat(4097))).toBeNull();
            expect(crypto.unseal('bad!token')).toBeNull();

            // Expiry rejection (numeric past and non-finite/string exp)
            const expired = crypto.seal({ ...payload, exp: Date.now() - 1 });
            expect(crypto.unseal(expired)).toBeNull();
            const stringExp = crypto.seal({ exp: '999999999999999' });
            expect(crypto.unseal(stringExp)).toBeNull();

            // OAuth state cookies cannot be reused as session cookies
            const oauthStateCookie = crypto.seal({
                kind: 'oauth-state',
                state: 'a'.repeat(48),
                exp: Date.now() + 60_000
            });
            expect(crypto.unsealSession(oauthStateCookie)).toBeNull();

            // Weak secret rejection
            const weakCrypto = new SessionCrypto(createConfig({ sessionSecret: 'too-short' }));
            expect(() => weakCrypto.seal(payload)).toThrow(/32/);
            expect(weakCrypto.unseal(sealed)).toBeNull();
        });

        it('validates OAuth state using timingSafeEqual and rejects malformed Unicode without throwing', () => {
            const crypto = new SessionCrypto(createConfig());
            const validHex = '0123456789abcdef'.repeat(3);
            const sealedState = crypto.seal({
                kind: 'oauth-state',
                state: validHex,
                exp: Date.now() + 600_000
            });

            expect(crypto.verifyOAuthState(sealedState, validHex)).toBe(true);
            expect(crypto.verifyOAuthState(sealedState, 'f'.repeat(48))).toBe(false);
            expect(crypto.verifyOAuthState(sealedState, 'é'.repeat(48))).toBe(false);
            expect(crypto.verifyOAuthState(sealedState, undefined)).toBe(false);
            expect(crypto.verifyOAuthState(undefined, validHex)).toBe(false);

            vi.advanceTimersByTime(600_001);
            expect(crypto.verifyOAuthState(sealedState, validHex)).toBe(false);
        });

        it('formats HttpOnly, SameSite=Lax, host-only cookies with Secure on HTTPS SITE_URL and parses cookie headers', () => {
            const httpsCrypto = new SessionCrypto(
                createConfig({ siteUrl: 'https://wrapped.kotworks.cyou' })
            );
            const prodCookie = httpsCrypto.formatCookie('ow_session', 'abc', 3600);
            expect(prodCookie).toContain('ow_session=abc');
            expect(prodCookie).toContain('Path=/');
            expect(prodCookie).toContain('HttpOnly');
            expect(prodCookie).toContain('SameSite=Lax');
            expect(prodCookie).toContain('Max-Age=3600');
            expect(prodCookie).toContain('; Secure');
            expect(prodCookie).not.toContain('Domain=');

            const httpCrypto = new SessionCrypto(
                createConfig({ siteUrl: 'http://localhost:3000' })
            );
            const devCookie = httpCrypto.formatCookie('ow_session', 'abc', 3600);
            expect(devCookie).toContain('HttpOnly');
            expect(devCookie).toContain('SameSite=Lax');
            expect(devCookie).not.toContain('; Secure');

            expect(
                httpsCrypto.parseCookies('foo=bar=baz; ow_session=sealed_value; empty=')
            ).toEqual({
                foo: 'bar=baz',
                ow_session: 'sealed_value',
                empty: ''
            });
            expect(httpsCrypto.parseCookies(undefined)).toEqual({});
        });
    });

    describe('SessionGuard, OwnerGuard & @CurrentSession', () => {
        it('SessionGuard enforces valid ow_session cookie and attaches req.session', () => {
            const config = createConfig();
            const crypto = new SessionCrypto(config);
            const guard = new SessionGuard(crypto);

            expect(() => guard.canActivate(createMockExecutionContext({ headers: {} }))).toThrow(
                UnauthorizedException
            );

            const stateToken = crypto.seal({
                kind: 'oauth-state',
                state: 'a'.repeat(48),
                exp: Date.now() + 60_000
            });
            expect(() =>
                guard.canActivate(
                    createMockExecutionContext({
                        headers: { cookie: `${SESSION_COOKIE_NAME}=${stateToken}` }
                    })
                )
            ).toThrow(UnauthorizedException);

            const session: AuthSession = {
                kind: 'session',
                userId: 123,
                username: 'Tester',
                playmode: 'mania',
                token: 'user-token',
                exp: Date.now() + 60_000
            };
            const req: Partial<AuthenticatedRequest> = {
                headers: { cookie: `${SESSION_COOKIE_NAME}=${crypto.seal(session)}` }
            };
            expect(guard.canActivate(createMockExecutionContext(req))).toBe(true);
            expect(req.session).toEqual(session);
        });

        it('OwnerGuard rejects unauthenticated with 401, non-owner with 403, and allows OWNER_OSU_USER_ID', () => {
            const guard = new OwnerGuard(createConfig({ ownerOsuUserId: 7933825 }));

            expect(() => guard.canActivate(createMockExecutionContext({ headers: {} }))).toThrow(
                UnauthorizedException
            );

            expect(() =>
                guard.canActivate(
                    createMockExecutionContext({
                        headers: {},
                        session: {
                            kind: 'session',
                            userId: 999,
                            token: 't',
                            exp: Date.now() + 60_000
                        }
                    })
                )
            ).toThrow(ForbiddenException);

            expect(
                guard.canActivate(
                    createMockExecutionContext({
                        headers: {},
                        session: {
                            kind: 'session',
                            userId: 7933825,
                            token: 't',
                            exp: Date.now() + 60_000
                        }
                    })
                )
            ).toBe(true);
        });

        it('@CurrentSession extracts req.session in a controller parameter', () => {
            class ProbeController {
                probe(@CurrentSession() _session: AuthSession) {
                    return undefined;
                }
            }
            const meta = Reflect.getMetadata(
                '__routeArguments__',
                ProbeController,
                'probe'
            ) as Record<string, { factory?: (data: unknown, ctx: ExecutionContext) => unknown }>;
            const entry = Object.values(meta)[0];
            const session: AuthSession = {
                kind: 'session',
                userId: 42,
                token: 'tok',
                exp: Date.now() + 1000
            };
            const extracted = entry?.factory?.(
                undefined,
                createMockExecutionContext({ headers: {}, session })
            );
            expect(extracted).toEqual(session);
        });
    });

    describe('AuthController & AuthService', () => {
        function createAuthHarness(
            options: {
                config?: AppConfig;
                publicAccess?: boolean;
                isAdmin?: (userId: number) => Promise<boolean>;
                signOutHook?: SignOutCleanupHook;
            } = {}
        ) {
            const config = options.config ?? createConfig();
            const redis = new InMemoryRedis();
            const rateLimiter = new OsuRateLimiterService(redis.asRedis(), config);
            const appTokenService = new OsuAppTokenService(redis.asRedis(), config, rateLimiter);
            const osuClient = new OsuClientService(config, rateLimiter, appTokenService);
            const sessionCrypto = new SessionCrypto(config);

            const releaseGate = {
                getStatus: vi.fn(async () => ({
                    publicAccess: options.publicAccess ?? false,
                    countdownEnabled: !(options.publicAccess ?? false),
                    scheduledRelease: false,
                    maintenance: false,
                    seasonClosed: false,
                    generationPaused: false,
                    siteSettingsAt: 0,
                    notice: '',
                    allowed: options.publicAccess ?? false,
                    authenticated: false,
                    admin: false,
                    owner: false,
                    releaseAt: config.releaseAt,
                    serverNow: Date.now()
                })),
                isAdmin: vi.fn(
                    options.isAdmin ?? (async (userId) => userId === config.ownerOsuUserId)
                )
            } as unknown as ReleaseGateService;

            const service = new AuthService(
                config,
                sessionCrypto,
                osuClient,
                rateLimiter,
                releaseGate,
                options.signOutHook
            );
            const controller = new AuthController(service);
            return { config, redis, rateLimiter, sessionCrypto, releaseGate, service, controller };
        }

        it('GET /auth/login redirects to osu! OAuth authorize with scope=identify public and sets encrypted ow_state cookie', () => {
            const { controller, sessionCrypto } = createAuthHarness();
            const mockRes = createMockResponse();

            controller.login(mockRes.res);

            expect(mockRes.redirectCalls).toHaveLength(1);
            const redirectUrl = new URL(mockRes.redirectCalls[0]!.url);
            expect(mockRes.redirectCalls[0]!.status).toBe(302);
            expect(redirectUrl.origin).toBe('https://osu.ppy.sh');
            expect(redirectUrl.pathname).toBe('/oauth/authorize');
            expect(redirectUrl.searchParams.get('client_id')).toBe('12345');
            expect(redirectUrl.searchParams.get('redirect_uri')).toBe(
                'https://wrapped.kotworks.cyou/api/v1/auth/callback'
            );
            expect(redirectUrl.searchParams.get('response_type')).toBe('code');
            expect(redirectUrl.searchParams.get('scope')).toBe('identify public');
            const stateParam = redirectUrl.searchParams.get('state');
            expect(stateParam).toMatch(/^[a-f0-9]{48}$/);

            const cookies = mockRes.getCookies();
            expect(cookies).toHaveLength(1);
            expect(cookies[0]).toContain(`${OAUTH_STATE_COOKIE_NAME}=`);
            expect(cookies[0]).toContain('HttpOnly');
            expect(cookies[0]).toContain('SameSite=Lax');
            expect(cookies[0]).toContain('; Secure');
            const sealedState = extractCookieValue(cookies[0]!, OAUTH_STATE_COOKIE_NAME);
            expect(sessionCrypto.verifyOAuthState(sealedState ?? undefined, stateParam)).toBe(true);
            expect(mockRes.headers['Cache-Control']).toBe('no-store');
        });

        it('GET /auth/login throws 503 when OAuth credentials are missing or callback URL is invalid', () => {
            const unconfigured = createAuthHarness({
                config: createConfig({ osuClientId: '', osuClientSecret: '' })
            });
            expect(() => unconfigured.controller.login(createMockResponse().res)).toThrow(
                ServiceUnavailableException
            );

            const badRedirect = createAuthHarness({
                config: createConfig({ osuRedirectUri: 'http://example.com/callback' })
            });
            expect(() => badRedirect.controller.login(createMockResponse().res)).toThrow(
                ServiceUnavailableException
            );
        });

        it('GET /auth/callback exchanges code via signin lane, enforces pre-release admin gate, and issues encrypted ow_session', async () => {
            const { controller, sessionCrypto, rateLimiter } = createAuthHarness({
                publicAccess: false,
                isAdmin: async (id) => id === 7933825
            });
            const acquireSpy = vi.spyOn(rateLimiter, 'acquire');

            const loginRes = createMockResponse();
            controller.login(loginRes.res);
            const stateParam = new URL(loginRes.redirectCalls[0]!.url).searchParams.get('state')!;
            const stateCookie = loginRes.getCookies()[0]!.split(';')[0]!;

            // 1. Mismatched / Unicode state redirects to /?error=login without calling fetch
            const fetchSpy = vi.fn();
            vi.stubGlobal('fetch', fetchSpy);
            const badStateRes = createMockResponse();
            await controller.callback(
                { headers: { cookie: stateCookie } } as Request,
                badStateRes.res,
                'auth-code',
                'é'.repeat(48)
            );
            expect(badStateRes.redirectCalls).toEqual([{ status: 302, url: '/?error=login' }]);
            expect(badStateRes.getCookies()[0]).toContain(`${OAUTH_STATE_COOKIE_NAME}=;`);
            expect(badStateRes.getCookies()[0]).toContain('Max-Age=0');
            expect(fetchSpy).not.toHaveBeenCalled();

            // 2. Non-admin blocked before release -> /?error=admin and clears ow_session + ow_state
            vi.stubGlobal(
                'fetch',
                vi.fn(async (input: string | URL) => {
                    const url = String(input);
                    if (url.endsWith('/oauth/token')) {
                        return new Response(
                            JSON.stringify({ access_token: 'user-tok-1', expires_in: 3600 }),
                            { status: 200, headers: { 'content-type': 'application/json' } }
                        );
                    }
                    expect(url).toBe('https://osu.ppy.sh/api/v2/me');
                    return new Response(
                        JSON.stringify({ id: 99, username: 'visitor', playmode: 'taiko' }),
                        { status: 200, headers: { 'content-type': 'application/json' } }
                    );
                })
            );
            const deniedRes = createMockResponse();
            await controller.callback(
                { headers: { cookie: stateCookie } } as Request,
                deniedRes.res,
                'auth-code',
                stateParam
            );
            expect(deniedRes.redirectCalls).toEqual([{ status: 302, url: '/?error=admin' }]);
            expect(
                deniedRes
                    .getCookies()
                    .some(
                        (c) => c.startsWith(`${SESSION_COOKIE_NAME}=;`) && c.includes('Max-Age=0')
                    )
            ).toBe(true);
            expect(
                deniedRes
                    .getCookies()
                    .some(
                        (c) =>
                            c.startsWith(`${OAUTH_STATE_COOKIE_NAME}=;`) && c.includes('Max-Age=0')
                    )
            ).toBe(true);
            expect(acquireSpy).toHaveBeenCalledWith('signin', undefined);

            // 3. Upstream 429 redirects to /?error=busy
            vi.stubGlobal(
                'fetch',
                vi.fn(
                    async () =>
                        new Response(null, { status: 429, headers: { 'retry-after': '20' } })
                )
            );
            const busyRes = createMockResponse();
            await controller.callback(
                { headers: { cookie: stateCookie } } as Request,
                busyRes.res,
                'auth-code',
                stateParam
            );
            expect(busyRes.redirectCalls).toEqual([{ status: 302, url: '/?error=busy' }]);

            // Advance past cooldown set by 429
            await vi.advanceTimersByTimeAsync(25_000);

            // 4. Owner succeeds before release -> /?connected=1 and sets encrypted ow_session
            vi.stubGlobal(
                'fetch',
                vi.fn(async (input: string | URL) => {
                    const url = String(input);
                    if (url.endsWith('/oauth/token')) {
                        return new Response(
                            JSON.stringify({
                                access_token: 'owner-oauth-token',
                                expires_in: 100000
                            }),
                            { status: 200, headers: { 'content-type': 'application/json' } }
                        );
                    }
                    return new Response(
                        JSON.stringify({ id: 7933825, username: 'ronaldonater', playmode: 'osu' }),
                        { status: 200, headers: { 'content-type': 'application/json' } }
                    );
                })
            );
            const okRes = createMockResponse();
            await controller.callback(
                { headers: { cookie: stateCookie } } as Request,
                okRes.res,
                'auth-code',
                stateParam
            );
            expect(okRes.redirectCalls).toEqual([{ status: 302, url: '/?connected=1' }]);
            const sessionHeader = okRes
                .getCookies()
                .find(
                    (c) =>
                        c.startsWith(`${SESSION_COOKIE_NAME}=`) &&
                        !c.startsWith(`${SESSION_COOKIE_NAME}=;`)
                );
            expect(sessionHeader).toBeDefined();
            expect(sessionHeader).toContain('Max-Age=86400');
            expect(sessionHeader).toContain('HttpOnly');
            expect(sessionHeader).toContain('SameSite=Lax');
            expect(sessionHeader).toContain('; Secure');

            const sealedSession = extractCookieValue(sessionHeader!, SESSION_COOKIE_NAME)!;
            const unsealed = sessionCrypto.unsealSession(sealedSession);
            expect(unsealed).toMatchObject({
                kind: 'session',
                userId: 7933825,
                username: 'ronaldonater',
                playmode: 'osu',
                token: 'owner-oauth-token'
            });
        });

        it('GET /auth/callback redirects to /?error=busy when rateLimiter.acquire throws and does not fail 500 when reportRateLimit/reportSuccess throw', async () => {
            const { controller, rateLimiter } = createAuthHarness({ publicAccess: true });

            const loginRes = createMockResponse();
            controller.login(loginRes.res);
            const stateParam = new URL(loginRes.redirectCalls[0]!.url).searchParams.get('state')!;
            const stateCookie = loginRes.getCookies()[0]!.split(';')[0]!;

            const fetchSpy = vi.fn();
            vi.stubGlobal('fetch', fetchSpy);
            vi.spyOn(rateLimiter, 'acquire').mockRejectedValueOnce(new Error('ECONNREFUSED redis'));

            const acquireErrRes = createMockResponse();
            await controller.callback(
                { headers: { cookie: stateCookie } } as Request,
                acquireErrRes.res,
                'auth-code',
                stateParam
            );
            expect(acquireErrRes.redirectCalls).toEqual([{ status: 302, url: '/?error=busy' }]);
            expect(acquireErrRes.getCookies()[0]).toContain(`${OAUTH_STATE_COOKIE_NAME}=;`);
            expect(acquireErrRes.getCookies()[0]).toContain('Max-Age=0');
            expect(fetchSpy).not.toHaveBeenCalled();

            // reportRateLimit failure on 429 still maps cleanly to /?error=busy
            vi.spyOn(rateLimiter, 'reportRateLimit').mockRejectedValueOnce(
                new Error('Redis write error')
            );
            vi.stubGlobal(
                'fetch',
                vi.fn(
                    async () =>
                        new Response(null, { status: 429, headers: { 'retry-after': '15' } })
                )
            );
            const reportLimitErrRes = createMockResponse();
            await controller.callback(
                { headers: { cookie: stateCookie } } as Request,
                reportLimitErrRes.res,
                'auth-code',
                stateParam
            );
            expect(reportLimitErrRes.redirectCalls).toEqual([{ status: 302, url: '/?error=busy' }]);

            // reportSuccess failure after valid token exchange still completes sign-in
            vi.spyOn(rateLimiter, 'reportSuccess').mockRejectedValueOnce(
                new Error('Redis write error')
            );
            vi.stubGlobal(
                'fetch',
                vi.fn(async (input: string | URL) => {
                    const url = String(input);
                    if (url.endsWith('/oauth/token')) {
                        return new Response(
                            JSON.stringify({ access_token: 'tok-ok', expires_in: 3600 }),
                            { status: 200, headers: { 'content-type': 'application/json' } }
                        );
                    }
                    return new Response(
                        JSON.stringify({ id: 555, username: 'Player', playmode: 'osu' }),
                        { status: 200, headers: { 'content-type': 'application/json' } }
                    );
                })
            );
            const reportSuccessErrRes = createMockResponse();
            await controller.callback(
                { headers: { cookie: stateCookie } } as Request,
                reportSuccessErrRes.res,
                'auth-code',
                stateParam
            );
            expect(reportSuccessErrRes.redirectCalls).toEqual([
                { status: 302, url: '/?connected=1' }
            ]);
        });

        it('POST /auth/logout enforces OriginGuard metadata, invokes optional SIGN_OUT_CLEANUP_HOOK when signed in, and clears ow_session', async () => {
            const guards = Reflect.getMetadata(
                GUARDS_METADATA,
                AuthController.prototype.logout
            ) as unknown[];
            expect(guards).toContain(OriginGuard);

            const hook = vi.fn(async (_userId: number) => undefined);
            const { controller, sessionCrypto } = createAuthHarness({ signOutHook: hook });
            const sessionCookie = `${SESSION_COOKIE_NAME}=${sessionCrypto.seal({
                kind: 'session',
                userId: 4242,
                token: 'tok',
                exp: Date.now() + 60_000
            })}`;

            const res1 = createMockResponse();
            const result1 = await controller.logout(
                { headers: { cookie: sessionCookie } } as Request,
                res1.res
            );
            expect(result1).toEqual({ ok: true });
            expect(hook).toHaveBeenCalledTimes(1);
            expect(hook).toHaveBeenCalledWith(4242);
            expect(res1.getCookies()[0]).toContain(`${SESSION_COOKIE_NAME}=;`);
            expect(res1.getCookies()[0]).toContain('Max-Age=0');

            // Without session cookie, hook is NOT called but cookie is still cleared
            hook.mockClear();
            const res2 = createMockResponse();
            const result2 = await controller.logout({ headers: {} } as Request, res2.res);
            expect(result2).toEqual({ ok: true });
            expect(hook).not.toHaveBeenCalled();
            expect(res2.getCookies()[0]).toContain(`${SESSION_COOKIE_NAME}=;`);

            // Without hook registered (optional DI), logout succeeds cleanly
            const { controller: noHookController } = createAuthHarness();
            const res3 = createMockResponse();
            await expect(
                noHookController.logout({ headers: { cookie: sessionCookie } } as Request, res3.res)
            ).resolves.toEqual({ ok: true });
            expect(HttpStatus.OK).toBe(200);
        });

        it('resolves AuthModule, AdminModule, CommunityModule, and optional SIGN_OUT_CLEANUP_HOOK via NestJS DI', async () => {
            const appImports = Reflect.getMetadata('imports', AppModule) as unknown[];
            expect(appImports).toContain(AuthModule);
            expect(appImports).toContain(AdminModule);
            expect(appImports).toContain(CommunityModule);

            @Module({
                imports: [
                    EnvModule,
                    DrizzleModule,
                    RedisModule,
                    SecurityModule,
                    OsuApiModule,
                    AuthModule,
                    AdminModule,
                    CommunityModule
                ]
            })
            class BaseDiModule {}

            const baseApp = await NestFactory.createApplicationContext(BaseDiModule, {
                logger: false
            });
            try {
                const authService = baseApp.get(AuthService);
                expect(authService).toBeInstanceOf(AuthService);
                expect(baseApp.get(APP_CONFIG)).toBeDefined();
            } finally {
                await baseApp.close();
            }

            const cleanedUsers: number[] = [];
            const hook: SignOutCleanupHook = async (userId) => {
                cleanedUsers.push(userId);
            };

            @Global()
            @Module({
                providers: [{ provide: SIGN_OUT_CLEANUP_HOOK, useValue: hook }],
                exports: [SIGN_OUT_CLEANUP_HOOK]
            })
            class HookProviderModule {}

            @Module({
                imports: [
                    EnvModule,
                    DrizzleModule,
                    RedisModule,
                    SecurityModule,
                    OsuApiModule,
                    HookProviderModule,
                    AuthModule,
                    AdminModule,
                    CommunityModule
                ]
            })
            class WiredDiModule {}

            const prevSecret = process.env.SESSION_SECRET;
            process.env.SESSION_SECRET = TEST_SESSION_SECRET;
            try {
                const wiredApp = await NestFactory.createApplicationContext(WiredDiModule, {
                    logger: false
                });
                try {
                    const crypto = wiredApp.get(SessionCrypto);
                    const authController = wiredApp.get(AuthController);
                    const res = createMockResponse();
                    const realCookie = `${SESSION_COOKIE_NAME}=${crypto.seal({
                        kind: 'session',
                        userId: 5150,
                        token: 'tok',
                        exp: Date.now() + 60_000
                    })}`;
                    await authController.logout(
                        { headers: { cookie: realCookie } } as Request,
                        res.res
                    );
                    expect(cleanedUsers).toEqual([5150]);
                } finally {
                    await wiredApp.close();
                }
            } finally {
                if (prevSecret === undefined) {
                    delete process.env.SESSION_SECRET;
                } else {
                    process.env.SESSION_SECRET = prevSecret;
                }
            }
        });
    });
});
