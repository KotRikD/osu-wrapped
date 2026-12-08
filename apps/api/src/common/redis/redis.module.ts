import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import { APP_CONFIG, type AppConfig, loadAppConfig } from '../env/config.js';

export const REDIS_QUEUE_CLIENT = Symbol('REDIS_QUEUE_CLIENT');
export const REDIS_CACHE_CLIENT = Symbol('REDIS_CACHE_CLIENT');

export interface QueueRedisConnectionOptions {
    host: string;
    port: number;
    password?: string;
    maxRetriesPerRequest: null;
}

export function getQueueRedisConnectionOptions(
    config: AppConfig = loadAppConfig()
): QueueRedisConnectionOptions {
    return {
        host: config.redisHost,
        port: config.redisPort,
        ...(config.redisPassword ? { password: config.redisPassword } : {}),
        maxRetriesPerRequest: null
    };
}

@Global()
@Module({
    providers: [
        {
            provide: REDIS_QUEUE_CLIENT,
            useFactory: (config: AppConfig): Redis => {
                const logger = new Logger('RedisQueueClient');
                const client = new Redis({
                    ...getQueueRedisConnectionOptions(config),
                    lazyConnect: true
                });
                client.on('error', (err) => {
                    logger.warn(`Queue Redis error: ${err.message}`);
                });
                return client;
            },
            inject: [APP_CONFIG]
        },
        {
            provide: REDIS_CACHE_CLIENT,
            useFactory: (config: AppConfig): Redis => {
                const logger = new Logger('RedisCacheClient');
                const client = new Redis({
                    host: config.redisCacheHost,
                    port: config.redisCachePort,
                    ...(config.redisCachePassword ? { password: config.redisCachePassword } : {}),
                    commandTimeout: 1500,
                    connectTimeout: 1500,
                    maxRetriesPerRequest: 1,
                    lazyConnect: true
                });
                client.on('error', (err) => {
                    logger.warn(`Cache Redis error: ${err.message}`);
                });
                return client;
            },
            inject: [APP_CONFIG]
        }
    ],
    exports: [REDIS_QUEUE_CLIENT, REDIS_CACHE_CLIENT]
})
export class RedisModule implements OnApplicationShutdown {
    constructor(
        @Inject(REDIS_QUEUE_CLIENT) private readonly queueRedis: Redis,
        @Inject(REDIS_CACHE_CLIENT) private readonly cacheRedis: Redis
    ) {}

    async onApplicationShutdown(): Promise<void> {
        this.queueRedis.disconnect();
        this.cacheRedis.disconnect();
    }
}
