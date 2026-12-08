import {
    BadRequestException,
    type ExecutionContext,
    ForbiddenException,
    HttpException,
    HttpStatus
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import { GameModeSchema } from '@osu-wrapped/contracts';
import { type AppConfig, createDefaultAppConfig } from '../../env/config.js';
import { ZodValidationPipe } from '../../pipes/zod-validation.pipe.js';
import { InternalApiGuard } from '../internal-api.guard.js';
import { OriginGuard } from '../origin.guard.js';
import { RateLimit, RateLimitGuard } from '../rate-limit.guard.js';

interface MockRequest {
    path?: string;
    url?: string;
    method?: string;
    ip?: string;
    headers: Record<string, string | string[] | undefined>;
    socket?: { remoteAddress?: string };
}

function createMockContext(
    req: MockRequest,
    handler: (...args: unknown[]) => unknown = () => undefined,
    targetClass: new (...args: never[]) => unknown = class DummyController {}
): {
    context: ExecutionContext;
    headers: Record<string, string>;
} {
    const headers: Record<string, string> = {};
    const res = {
        setHeader(name: string, value: string) {
            headers[name] = value;
        }
    };

    const context = {
        switchToHttp: () => ({
            getRequest: () => req,
            getResponse: () => res
        }),
        getHandler: () => handler,
        getClass: () => targetClass
    } as unknown as ExecutionContext;

    return { context, headers };
}

function createConfig(overrides: Partial<AppConfig> = {}): AppConfig {
    return {
        ...createDefaultAppConfig(),
        siteUrl: 'https://wrapped.kotworks.cyou',
        siteOrigin: 'https://wrapped.kotworks.cyou',
        internalApiSecret: 'test-internal-secret-32-chars-min',
        requireInternalSecret: true,
        ...overrides
    };
}

describe('Security guards & ZodValidationPipe', () => {
    describe('InternalApiGuard', () => {
        it('allows /api/v1/health without X-Internal-Secret and enforces timing-safe check elsewhere', () => {
            const guard = new InternalApiGuard(createConfig());

            const health = createMockContext({ path: '/api/v1/health', headers: {} });
            expect(guard.canActivate(health.context)).toBe(true);

            const healthQuery = createMockContext({ url: '/api/v1/health?probe=1', headers: {} });
            expect(guard.canActivate(healthQuery.context)).toBe(true);

            const missingSecret = createMockContext({ path: '/api/v1/wrapped/jobs', headers: {} });
            expect(() => guard.canActivate(missingSecret.context)).toThrow(ForbiddenException);

            const wrongSecret = createMockContext({
                path: '/api/v1/auth/login',
                headers: { 'x-internal-secret': 'wrong-secret' }
            });
            expect(() => guard.canActivate(wrongSecret.context)).toThrow(ForbiddenException);

            const arraySecret = createMockContext({
                path: '/api/v1/wrapped/jobs',
                headers: { 'x-internal-secret': ['test-internal-secret-32-chars-min'] }
            });
            expect(() => guard.canActivate(arraySecret.context)).toThrow(ForbiddenException);

            const validSecret = createMockContext({
                path: '/api/v1/wrapped/jobs',
                headers: { 'x-internal-secret': 'test-internal-secret-32-chars-min' }
            });
            expect(guard.canActivate(validSecret.context)).toBe(true);
        });

        it('fails closed in production when internalApiSecret is empty and bypasses only when disabled', () => {
            const emptyProdGuard = new InternalApiGuard(
                createConfig({
                    nodeEnv: 'production',
                    internalApiSecret: '',
                    requireInternalSecret: true
                })
            );
            const nonHealth = createMockContext({ path: '/api/v1/wrapped/count', headers: {} });
            expect(() => emptyProdGuard.canActivate(nonHealth.context)).toThrow(ForbiddenException);

            const disabledGuard = new InternalApiGuard(
                createConfig({ requireInternalSecret: false, internalApiSecret: '' })
            );
            expect(disabledGuard.canActivate(nonHealth.context)).toBe(true);
        });
    });

    describe('OriginGuard', () => {
        it('allows only exact new URL(SITE_URL).origin match', () => {
            const guard = new OriginGuard(createConfig());

            const valid = createMockContext({
                method: 'POST',
                headers: { origin: 'https://wrapped.kotworks.cyou' }
            });
            expect(guard.canActivate(valid.context)).toBe(true);

            for (const badOrigin of [
                undefined,
                '',
                'null',
                'https://wrapped.kotworks.cyou'.replace('https:', 'http:'),
                'https://wrapped.kotworks.cyou/',
                'https://evil.wrapped.kotworks.cyou',
                'https://evil.com'
            ]) {
                const invalid = createMockContext({
                    method: 'POST',
                    headers: { origin: badOrigin }
                });
                expect(() => guard.canActivate(invalid.context)).toThrow(ForbiddenException);
            }
        });
    });

    describe('RateLimitGuard', () => {
        it('enforces @RateLimit metadata per IP and sets rate-limit headers', async () => {
            const counts = new Map<string, number>();
            const redisMock = {
                status: 'ready',
                incr: vi.fn(async (key: string) => {
                    const next = (counts.get(key) ?? 0) + 1;
                    counts.set(key, next);
                    return next;
                }),
                expire: vi.fn(async () => 1)
            } as unknown as Redis;

            class TestController {
                @RateLimit({ bucket: 'jobs', max: 2, windowSec: 60 })
                createJob() {
                    return true;
                }
            }

            const guard = new RateLimitGuard(redisMock, createConfig(), new Reflector());
            const controller = new TestController();

            const req1 = createMockContext(
                {
                    path: '/api/v1/wrapped/jobs',
                    headers: { 'cf-connecting-ip': '203.0.113.10' }
                },
                controller.createJob,
                TestController
            );
            expect(await guard.canActivate(req1.context)).toBe(true);
            expect(req1.headers['X-RateLimit-Limit']).toBe('2');
            expect(req1.headers['X-RateLimit-Remaining']).toBe('1');

            const req2 = createMockContext(
                {
                    path: '/api/v1/wrapped/jobs',
                    headers: { 'cf-connecting-ip': '203.0.113.10' }
                },
                controller.createJob,
                TestController
            );
            expect(await guard.canActivate(req2.context)).toBe(true);
            expect(req2.headers['X-RateLimit-Remaining']).toBe('0');

            const req3 = createMockContext(
                {
                    path: '/api/v1/wrapped/jobs',
                    headers: { 'cf-connecting-ip': '203.0.113.10' }
                },
                controller.createJob,
                TestController
            );
            await expect(guard.canActivate(req3.context)).rejects.toMatchObject({
                status: HttpStatus.TOO_MANY_REQUESTS
            });
            expect(req3.headers['Retry-After']).toBe('60');
        });

        it('fails open when REDIS_CACHE_CLIENT throws connection or command errors', async () => {
            const brokenRedis = {
                status: 'wait',
                connect: vi.fn(async () => {
                    throw new Error('ECONNREFUSED redis-cache:6379');
                }),
                incr: vi.fn(async () => {
                    throw new Error('Command timed out');
                })
            } as unknown as Redis;

            class TestController {
                @RateLimit({ bucket: 'jobs', max: 1, windowSec: 60 })
                createJob() {
                    return true;
                }
            }

            const guard = new RateLimitGuard(brokenRedis, createConfig(), new Reflector());
            const controller = new TestController();
            const req = createMockContext(
                { path: '/api/v1/wrapped/jobs', headers: {}, ip: '127.0.0.1' },
                controller.createJob,
                TestController
            );

            await expect(guard.canActivate(req.context)).resolves.toBe(true);
        });

        it('skips /api/v1/health when no @RateLimit override is applied', async () => {
            const incr = vi.fn();
            const redisMock = { status: 'ready', incr } as unknown as Redis;
            const guard = new RateLimitGuard(redisMock, createConfig(), new Reflector());

            const health = createMockContext({ path: '/api/v1/health', headers: {} });
            await expect(guard.canActivate(health.context)).resolves.toBe(true);
            expect(incr).not.toHaveBeenCalled();
        });

        it('uses x-forwarded-for only when trustProxy is true', async () => {
            const seenKeys: string[] = [];
            const redisMock = {
                status: 'ready',
                incr: vi.fn(async (key: string) => {
                    seenKeys.push(key);
                    return 1;
                }),
                expire: vi.fn(async () => 1)
            } as unknown as Redis;

            const untrusted = new RateLimitGuard(
                redisMock,
                createConfig({ trustProxy: false }),
                new Reflector()
            );
            await untrusted.canActivate(
                createMockContext({
                    path: '/api/v1/wrapped/count',
                    ip: '127.0.0.1',
                    headers: { 'x-forwarded-for': '198.51.100.42' }
                }).context
            );

            const trusted = new RateLimitGuard(
                redisMock,
                createConfig({ trustProxy: true }),
                new Reflector()
            );
            await trusted.canActivate(
                createMockContext({
                    path: '/api/v1/wrapped/count',
                    ip: '127.0.0.1',
                    headers: { 'x-forwarded-for': '198.51.100.42, 10.0.0.1' }
                }).context
            );

            expect(seenKeys).toEqual(['rl:api:127.0.0.1', 'rl:api:198.51.100.42']);
        });
    });

    describe('ZodValidationPipe', () => {
        it('validates inputs via @osu-wrapped/contracts schemas and throws BadRequestException on failure', () => {
            const pipe = new ZodValidationPipe(GameModeSchema);
            expect(pipe.transform('osu')).toBe('osu');
            expect(() => pipe.transform('invalid')).toThrow(BadRequestException);
            try {
                pipe.transform('invalid');
            } catch (err) {
                expect(err).toBeInstanceOf(HttpException);
                expect((err as BadRequestException).getStatus()).toBe(400);
            }
        });
    });
});
