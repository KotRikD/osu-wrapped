import {
    type CanActivate,
    type ExecutionContext,
    HttpException,
    HttpStatus,
    Inject,
    Injectable,
    Optional,
    SetMetadata
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import type { Redis } from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../env/config.js';
import { REDIS_CACHE_CLIENT } from '../redis/redis.module.js';

export const RATE_LIMIT_METADATA_KEY = 'osu_wrapped:rate_limit';

export interface RateLimitOptions {
    bucket?: string;
    max: number;
    windowSec?: number;
}

interface BucketPolicy {
    bucket: string;
    max: number;
    windowSec: number;
}

export function RateLimit(options: RateLimitOptions): MethodDecorator & ClassDecorator {
    return SetMetadata(RATE_LIMIT_METADATA_KEY, options);
}

export function resolveClientIp(req: Request, trustProxy: boolean): string {
    const cfIp = req.headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) {
        return cfIp.trim();
    }
    if (trustProxy) {
        const forwarded = req.headers['x-forwarded-for'];
        if (typeof forwarded === 'string' && forwarded.trim()) {
            const first = forwarded.split(',')[0]?.trim();
            if (first) {
                return first;
            }
        }
    }
    return req.ip || req.socket?.remoteAddress || 'unknown';
}

function normalizePath(req: Request): string {
    const raw = req.path || req.originalUrl || req.url || '';
    return raw.split('?')[0] ?? '';
}

@Injectable()
export class RateLimitGuard implements CanActivate {
    constructor(
        @Inject(REDIS_CACHE_CLIENT) private readonly cacheRedis: Redis,
        @Inject(APP_CONFIG) private readonly config: AppConfig,
        @Optional() @Inject(Reflector) private readonly reflector?: Reflector
    ) {}

    private readMetadata(context: ExecutionContext): RateLimitOptions | undefined {
        if (this.reflector) {
            return this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_METADATA_KEY, [
                context.getHandler(),
                context.getClass()
            ]);
        }
        return (
            (Reflect.getMetadata(RATE_LIMIT_METADATA_KEY, context.getHandler()) as
                RateLimitOptions | undefined) ??
            (Reflect.getMetadata(RATE_LIMIT_METADATA_KEY, context.getClass()) as
                RateLimitOptions | undefined)
        );
    }

    private resolvePolicy(context: ExecutionContext, path: string): BucketPolicy | null {
        if (!this.config.rateLimitEnabled) {
            return null;
        }
        const meta = this.readMetadata(context);
        if (meta) {
            return {
                bucket: meta.bucket?.trim() || 'route',
                max: meta.max,
                windowSec: meta.windowSec ?? 60
            };
        }
        if (path === '/api/v1/health') {
            return null;
        }
        if (path.startsWith('/api/v1/')) {
            return { bucket: 'api', max: this.config.rateLimitPerMin, windowSec: 60 };
        }
        return null;
    }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const http = context.switchToHttp();
        const req = http.getRequest<Request>();
        const res = http.getResponse<Response>();
        const policy = this.resolvePolicy(context, normalizePath(req));
        if (!policy) {
            return true;
        }

        const ip = resolveClientIp(req, this.config.trustProxy);
        const key = `rl:${policy.bucket}:${ip}`;

        try {
            if (this.cacheRedis.status === 'wait') {
                await this.cacheRedis.connect();
            }
            const count = await this.cacheRedis.incr(key);
            if (count === 1) {
                await this.cacheRedis.expire(key, policy.windowSec);
            }

            const remaining = Math.max(0, policy.max - count);
            res.setHeader('X-RateLimit-Limit', String(policy.max));
            res.setHeader('X-RateLimit-Remaining', String(remaining));

            if (count > policy.max) {
                res.setHeader('Retry-After', String(policy.windowSec));
                throw new HttpException(
                    {
                        statusCode: HttpStatus.TOO_MANY_REQUESTS,
                        message: 'Rate limit exceeded. Please slow down.'
                    },
                    HttpStatus.TOO_MANY_REQUESTS
                );
            }
        } catch (err) {
            if (err instanceof HttpException) {
                throw err;
            }
            // Fail open when cache Redis is unreachable or times out
        }

        return true;
    }
}
