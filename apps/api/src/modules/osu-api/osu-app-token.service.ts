import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import { REDIS_QUEUE_CLIENT } from '../../common/redis/redis.module.js';
import {
    type CachedTokenRecord,
    type OAuthTokenResponse,
    type RedisTokenEntry,
    isTokenUsable,
    parseTokenRecord
} from './osu-client.helpers.js';
import { OSU_RELEASE_LOCK_SCRIPT } from './osu-rate-limiter.lua.js';
import { OsuRateLimiterService, abortableSleep } from './osu-rate-limiter.service.js';

const APP_TOKEN_KEY = 'osu:app_token';
const APP_TOKEN_LOCK_KEY = 'osu:app_token:refresh_lock';
const LOCK_TTL_MS = 15_000;
const PEER_POLL_ATTEMPTS = 10;
const PEER_POLL_DELAY_MS = 150;

@Injectable()
export class OsuAppTokenService {
    private inMemory: CachedTokenRecord | null = null;
    private inFlightRefresh: Promise<string> | null = null;
    private inFlightIsForced = false;

    constructor(
        @Inject(REDIS_QUEUE_CLIENT) private readonly queueRedis: Redis,
        @Inject(APP_CONFIG) private readonly config: AppConfig,
        @Inject(OsuRateLimiterService) private readonly rateLimiter: OsuRateLimiterService
    ) {}

    private async ensureConnected(): Promise<void> {
        if (this.queueRedis.status === 'wait') {
            await this.queueRedis.connect();
        }
    }

    private async readRedisTokenEntry(): Promise<RedisTokenEntry | null> {
        const raw = await this.queueRedis.get(APP_TOKEN_KEY);
        const record = parseTokenRecord(raw);
        return raw && record ? { raw, record } : null;
    }

    private async writeToken(record: CachedTokenRecord): Promise<void> {
        this.inMemory = record;
        const ttlMs = Math.max(1_000, record.expiresAtMs - Date.now());
        await this.queueRedis.set(APP_TOKEN_KEY, JSON.stringify(record), 'PX', ttlMs);
    }

    private async clearStaleRedisToken(
        existingEntry: RedisTokenEntry | null,
        knownSuperseded: string | null
    ): Promise<void> {
        if (!existingEntry) {
            return;
        }
        if (knownSuperseded && existingEntry.record.accessToken !== knownSuperseded) {
            return;
        }
        try {
            await this.queueRedis.eval(
                OSU_RELEASE_LOCK_SCRIPT,
                1,
                APP_TOKEN_KEY,
                existingEntry.raw
            );
        } catch {
            // Best-effort deletion before issuing replacement token
        }
    }

    private async exchangeClientCredentials(): Promise<CachedTokenRecord> {
        if (!this.config.osuClientId || !this.config.osuClientSecret) {
            throw new Error('osu! OAuth client credentials are not configured');
        }

        await this.rateLimiter.acquire('signin');
        const tokenUrl = `${this.config.osuApiBaseUrl}/oauth/token`;
        const response = await fetch(tokenUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json'
            },
            body: JSON.stringify({
                client_id: this.config.osuClientId,
                client_secret: this.config.osuClientSecret,
                grant_type: 'client_credentials',
                scope: 'public'
            }),
            redirect: 'error',
            signal: AbortSignal.timeout(12_000)
        });

        if (response.status === 429 || response.status === 503) {
            await this.rateLimiter.reportRateLimit(response.headers.get('retry-after'));
            throw new Error(`osu! token exchange rate limited (${response.status})`);
        }
        if (!response.ok) {
            throw new Error(`osu! token exchange failed (${response.status})`);
        }

        await this.rateLimiter.reportSuccess();
        const body = (await response.json()) as OAuthTokenResponse;
        if (
            typeof body.access_token !== 'string' ||
            !body.access_token ||
            typeof body.expires_in !== 'number' ||
            !Number.isFinite(body.expires_in) ||
            body.expires_in <= 0
        ) {
            throw new Error('osu! returned invalid client_credentials token payload');
        }

        return {
            accessToken: body.access_token,
            expiresAtMs: Date.now() + Math.floor(body.expires_in * 1000)
        };
    }

    private async releaseLock(lockToken: string): Promise<void> {
        try {
            await this.queueRedis.eval(OSU_RELEASE_LOCK_SCRIPT, 1, APP_TOKEN_LOCK_KEY, lockToken);
        } catch {
            // Lock expires via PX TTL if release fails
        }
    }

    private async waitForPeerToken(
        supersededToken: string | null
    ): Promise<CachedTokenRecord | null> {
        for (let attempt = 0; attempt < PEER_POLL_ATTEMPTS; attempt++) {
            await abortableSleep(PEER_POLL_DELAY_MS);
            const entry = await this.readRedisTokenEntry();
            const record = entry?.record ?? null;
            if (isTokenUsable(record) && record.accessToken !== supersededToken) {
                this.inMemory = record;
                return record;
            }
        }
        return null;
    }

    private async refreshWithDistributedLock(
        forceRefresh: boolean,
        knownSuperseded: string | null
    ): Promise<string> {
        await this.ensureConnected();
        const existingEntry = await this.readRedisTokenEntry();
        const supersededToken = knownSuperseded ?? existingEntry?.record.accessToken ?? null;
        const lockToken = randomUUID();
        const acquired = await this.queueRedis.set(
            APP_TOKEN_LOCK_KEY,
            lockToken,
            'PX',
            LOCK_TTL_MS,
            'NX'
        );

        if (acquired === 'OK') {
            try {
                if (!forceRefresh) {
                    const latest = await this.readRedisTokenEntry();
                    if (isTokenUsable(latest?.record ?? null)) {
                        this.inMemory = latest!.record;
                        return latest!.record.accessToken;
                    }
                } else {
                    await this.clearStaleRedisToken(existingEntry, knownSuperseded);
                }
                const fresh = await this.exchangeClientCredentials();
                await this.writeToken(fresh);
                return fresh.accessToken;
            } finally {
                await this.releaseLock(lockToken);
            }
        }

        const peer = await this.waitForPeerToken(forceRefresh ? supersededToken : null);
        if (peer) {
            return peer.accessToken;
        }

        const fallback = await this.exchangeClientCredentials();
        await this.writeToken(fallback);
        return fallback.accessToken;
    }

    private startRefresh(
        forceRefresh: boolean,
        knownSuperseded: string | null,
        afterTask: Promise<string> | null
    ): Promise<string> {
        const refreshTask = (async (): Promise<string> => {
            if (afterTask) {
                await afterTask.catch(() => undefined);
            }
            return this.refreshWithDistributedLock(forceRefresh, knownSuperseded);
        })().finally(() => {
            if (this.inFlightRefresh === refreshTask) {
                this.inFlightRefresh = null;
                this.inFlightIsForced = false;
            }
        });
        this.inFlightIsForced = forceRefresh;
        this.inFlightRefresh = refreshTask;
        return refreshTask;
    }

    async getAppToken(forceRefresh: boolean = false): Promise<string> {
        if (forceRefresh) {
            const superseded = this.inMemory?.accessToken ?? null;
            this.inMemory = null;
            if (this.inFlightRefresh && this.inFlightIsForced) {
                return this.inFlightRefresh;
            }
            return this.startRefresh(true, superseded, this.inFlightRefresh);
        }

        if (isTokenUsable(this.inMemory)) {
            return this.inMemory.accessToken;
        }
        if (this.inFlightRefresh) {
            return this.inFlightRefresh;
        }

        await this.ensureConnected();
        if (this.inFlightRefresh) {
            return this.inFlightRefresh;
        }

        const cached = await this.readRedisTokenEntry();
        if (isTokenUsable(cached?.record ?? null)) {
            this.inMemory = cached!.record;
            return cached!.record.accessToken;
        }
        if (this.inFlightRefresh) {
            return this.inFlightRefresh;
        }

        return this.startRefresh(false, null, null);
    }
}
