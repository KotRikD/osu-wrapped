import { sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DrizzleDb } from '@osu-wrapped/db';
import { HealthController } from '../health.controller.js';

function createDbMock(shouldFail: boolean = false): DrizzleDb {
    return {
        execute: vi.fn(async (query: unknown) => {
            expect(query).toEqual(sql`SELECT 1`);
            if (shouldFail) {
                throw new Error('DB connection refused');
            }
            return { rows: [{ '?column?': 1 }] };
        })
    } as unknown as DrizzleDb;
}

describe('HealthController', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('returns ok when DB, queue Redis, and cache Redis respond cleanly', async () => {
        const queueRedis = {
            status: 'wait',
            connect: vi.fn(async () => {
                queueRedis.status = 'ready';
            }),
            ping: vi.fn(async () => 'PONG')
        } as unknown as Redis;
        const cacheRedis = {
            status: 'ready',
            ping: vi.fn(async () => 'PONG')
        } as unknown as Redis;

        const controller = new HealthController(createDbMock(false), queueRedis, cacheRedis);
        await expect(controller.check()).resolves.toEqual({
            status: 'ok',
            db: true,
            redis: true,
            redisCache: true
        });
    });

    it('short-circuits without hanging when queue Redis is reconnecting, closed, or end', async () => {
        for (const badStatus of ['reconnecting', 'close', 'end'] as const) {
            const pingNeverResolves = vi.fn(() => new Promise<string>(() => undefined));
            const connectSpy = vi.fn(async () => undefined);
            const queueRedis = {
                status: badStatus,
                connect: connectSpy,
                ping: pingNeverResolves
            } as unknown as Redis;
            const cacheRedis = {
                status: 'ready',
                ping: vi.fn(async () => 'PONG')
            } as unknown as Redis;

            const controller = new HealthController(createDbMock(false), queueRedis, cacheRedis);
            const result = await controller.check();

            expect(result).toEqual({
                status: 'degraded',
                db: true,
                redis: false,
                redisCache: true
            });
            expect(connectSpy).not.toHaveBeenCalled();
            expect(pingNeverResolves).not.toHaveBeenCalled();
        }
    });

    it('times out hung queue Redis ping instead of blocking indefinitely', async () => {
        vi.useFakeTimers();

        const queueRedis = {
            status: 'ready',
            ping: vi.fn(() => new Promise<string>(() => undefined))
        } as unknown as Redis;
        const cacheRedis = {
            status: 'ready',
            ping: vi.fn(async () => 'PONG')
        } as unknown as Redis;

        const controller = new HealthController(createDbMock(false), queueRedis, cacheRedis);
        let settled = false;
        const checkPromise = controller.check().then((res) => {
            settled = true;
            return res;
        });

        await vi.advanceTimersByTimeAsync(1_400);
        expect(settled).toBe(false);

        await vi.advanceTimersByTimeAsync(200);
        const result = await checkPromise;
        expect(settled).toBe(true);
        expect(result).toEqual({
            status: 'degraded',
            db: true,
            redis: false,
            redisCache: true
        });
    });
});
