import { Controller, Get, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import type { DrizzleDb } from '@osu-wrapped/db';
import { DRIZZLE_DB } from '../../common/drizzle/drizzle.module.js';
import { REDIS_CACHE_CLIENT, REDIS_QUEUE_CLIENT } from '../../common/redis/redis.module.js';

const PING_TIMEOUT_MS = 1500;
const DISCONNECTED_STATUSES = new Set<Redis['status']>(['reconnecting', 'close', 'end']);

async function pingRedis(client: Redis): Promise<boolean> {
    if (DISCONNECTED_STATUSES.has(client.status)) {
        return false;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const pingPromise = (async (): Promise<boolean> => {
            if (client.status === 'wait') {
                await client.connect();
            }
            if (DISCONNECTED_STATUSES.has(client.status)) {
                return false;
            }
            return (await client.ping()) === 'PONG';
        })().catch(() => false);

        const timeoutPromise = new Promise<boolean>((resolve) => {
            timer = setTimeout(() => resolve(false), PING_TIMEOUT_MS);
        });

        return await Promise.race([pingPromise, timeoutPromise]);
    } catch {
        return false;
    } finally {
        if (timer !== undefined) {
            clearTimeout(timer);
        }
    }
}

@Controller('health')
export class HealthController {
    constructor(
        @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
        @Inject(REDIS_QUEUE_CLIENT) private readonly queueRedis: Redis,
        @Inject(REDIS_CACHE_CLIENT) private readonly cacheRedis: Redis
    ) {}

    @Get()
    async check(): Promise<{
        status: 'ok' | 'degraded';
        db: boolean;
        redis: boolean;
        redisCache: boolean;
    }> {
        let dbOk = false;
        try {
            await this.db.execute(sql`SELECT 1`);
            dbOk = true;
        } catch {
            dbOk = false;
        }

        const [redisOk, redisCacheOk] = await Promise.all([
            pingRedis(this.queueRedis),
            pingRedis(this.cacheRedis)
        ]);

        return {
            status: dbOk && redisOk && redisCacheOk ? 'ok' : 'degraded',
            db: dbOk,
            redis: redisOk,
            redisCache: redisCacheOk
        };
    }
}
