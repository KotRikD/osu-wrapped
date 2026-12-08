import {
    BadGatewayException,
    BadRequestException,
    HttpException,
    HttpStatus,
    Inject,
    Injectable,
    Logger,
    NotFoundException
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import { OsuAppTokenService } from './osu-app-token.service.js';
import {
    normalizeContentType,
    raceWithSignal,
    readBoundedBytes,
    throwIfAborted
} from './osu-client.helpers.js';
import { OsuRateLimiterService } from './osu-rate-limiter.service.js';

const DEFAULT_API_VERSION = '20220705';
const MAX_JSON_BYTES = 5 * 1024 * 1024;
const MAX_REPLAY_BYTES = 4 * 1024 * 1024;
const MAX_RATE_LIMIT_RETRIES = 2;
const ALLOWED_REPLAY_MIME_TYPES = new Set(['application/octet-stream', 'application/x-osu-replay']);

export interface OsuJsonFetchOptions {
    lane: 'signin' | 'player' | 'background';
    token?: string;
    method?: 'GET' | 'POST';
    body?: unknown;
    signal?: AbortSignal;
    coalesceKey?: string;
    apiVersion?: string;
}

export interface OsuJsonResponse<T> {
    status: number;
    data: T | null;
    headers: Headers;
}

@Injectable()
export class OsuClientService {
    private readonly logger = new Logger(OsuClientService.name);
    private readonly inFlightJson = new Map<string, Promise<OsuJsonResponse<unknown>>>();

    constructor(
        @Inject(APP_CONFIG) private readonly config: AppConfig,
        @Inject(OsuRateLimiterService) private readonly rateLimiter: OsuRateLimiterService,
        @Inject(OsuAppTokenService) private readonly appTokenService: OsuAppTokenService
    ) {}

    private resolveApiUrl(rawPath: string): string {
        if (!rawPath || /^https?:/i.test(rawPath)) {
            throw new BadRequestException('osu! API path must be relative');
        }
        const normalizedPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
        const fullPath =
            normalizedPath.startsWith('/api/v2/') || normalizedPath.startsWith('/oauth/')
                ? normalizedPath
                : `/api/v2${normalizedPath}`;
        const url = new URL(fullPath, this.config.osuApiBaseUrl);
        if (url.origin !== new URL(this.config.osuApiBaseUrl).origin) {
            throw new BadRequestException('Invalid osu! API target origin');
        }
        return url.toString();
    }

    private buildUpstreamSignal(
        callerSignal?: AbortSignal,
        timeoutMs: number = 12_000
    ): AbortSignal {
        const timeoutSignal = AbortSignal.timeout(timeoutMs);
        return callerSignal ? AbortSignal.any([callerSignal, timeoutSignal]) : timeoutSignal;
    }

    private async performJsonRequest(
        url: string,
        opts: OsuJsonFetchOptions,
        forceTokenRefresh: boolean
    ): Promise<Response> {
        const token = opts.token ?? (await this.appTokenService.getAppToken(forceTokenRefresh));
        await this.rateLimiter.acquire(opts.lane, opts.signal);

        const headers: Record<string, string> = {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
            'x-api-version': opts.apiVersion ?? DEFAULT_API_VERSION
        };
        if (opts.body !== undefined) {
            headers['Content-Type'] = 'application/json';
        }

        const response = await fetch(url, {
            method: opts.method ?? 'GET',
            headers,
            ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
            redirect: 'error',
            signal: this.buildUpstreamSignal(opts.signal)
        });

        if (response.status === 429 || response.status === 503) {
            const retryAfter = response.headers.get('retry-after');
            const remaining = response.headers.get('x-ratelimit-remaining');
            const limit = response.headers.get('x-ratelimit-limit');
            const report = await this.rateLimiter.reportRateLimit(retryAfter);
            this.logger.warn(
                `osu! API ${response.status} on ${new URL(url).pathname} ` +
                    `(retry-after=${retryAfter ?? 'none'}, limit=${limit ?? '?'}, remaining=${remaining ?? '?'}, ` +
                    `cooldown=${Math.round(report.cooldownMs / 1000)}s, effectiveRpm=${report.effectiveRpm})`
            );
        } else if (response.ok) {
            await this.rateLimiter.reportSuccess();
        }

        return response;
    }

    private async executeJsonFetch<T>(
        url: string,
        opts: OsuJsonFetchOptions
    ): Promise<OsuJsonResponse<T>> {
        let response = await this.performJsonRequest(url, opts, false);
        if (response.status === 401 && !opts.token) {
            await response.body?.cancel().catch(() => undefined);
            response = await this.performJsonRequest(url, opts, true);
        }
        const maxRetries = opts.lane === 'signin' ? 0 : MAX_RATE_LIMIT_RETRIES;
        for (let attempt = 0; attempt < maxRetries; attempt++) {
            if (response.status !== 429 && response.status !== 503) break;
            await response.body?.cancel().catch(() => undefined);
            response = await this.performJsonRequest(url, opts, false);
        }

        const bytes = await readBoundedBytes(response, MAX_JSON_BYTES, 'osu! API JSON response');
        let data: T | null = null;
        if (response.status !== 204 && bytes.length > 0) {
            try {
                data = JSON.parse(bytes.toString('utf8')) as T;
            } catch {
                if (response.ok) {
                    throw new BadGatewayException('osu! returned invalid JSON');
                }
            }
        }

        return {
            status: response.status,
            data,
            headers: response.headers
        };
    }

    async fetchJson<T>(path: string, opts: OsuJsonFetchOptions): Promise<OsuJsonResponse<T>> {
        throwIfAborted(opts.signal);
        const url = this.resolveApiUrl(path);

        if (!opts.coalesceKey) {
            return this.executeJsonFetch<T>(url, opts);
        }

        const existing = this.inFlightJson.get(opts.coalesceKey);
        if (existing) {
            return raceWithSignal(existing as Promise<OsuJsonResponse<T>>, opts.signal);
        }

        // Detached signal so a single aborted caller does not cancel shared coalesced work
        const sharedOpts: OsuJsonFetchOptions = { ...opts, signal: undefined };
        const task = this.executeJsonFetch<T>(url, sharedOpts).finally(() => {
            if (this.inFlightJson.get(opts.coalesceKey!) === task) {
                this.inFlightJson.delete(opts.coalesceKey!);
            }
        });
        this.inFlightJson.set(opts.coalesceKey, task);

        return raceWithSignal(task, opts.signal);
    }

    async fetchReplayBytes(
        scoreId: number,
        userToken: string,
        signal?: AbortSignal
    ): Promise<Buffer> {
        throwIfAborted(signal);
        if (!Number.isSafeInteger(scoreId) || scoreId <= 0) {
            throw new BadRequestException('Invalid score ID');
        }
        if (!userToken || !userToken.trim()) {
            throw new BadRequestException('User OAuth token is required for replay downloads');
        }

        await this.rateLimiter.acquire('replay', signal);
        const url = this.resolveApiUrl(`/scores/${scoreId}/download`);
        const response = await fetch(url, {
            headers: { Authorization: `Bearer ${userToken}` },
            redirect: 'error',
            signal: this.buildUpstreamSignal(signal, 15_000)
        });

        if (response.status === 429 || response.status === 503) {
            await this.rateLimiter.reportRateLimit(response.headers.get('retry-after'));
            await response.body?.cancel().catch(() => undefined);
            throw new HttpException(
                'osu! replay downloads are rate limited. Please try later.',
                response.status === 429
                    ? HttpStatus.TOO_MANY_REQUESTS
                    : HttpStatus.SERVICE_UNAVAILABLE
            );
        }
        if (response.status === 404) {
            await response.body?.cancel().catch(() => undefined);
            throw new NotFoundException('This replay cannot be downloaded from osu!.');
        }
        if (!response.ok) {
            await response.body?.cancel().catch(() => undefined);
            throw new BadGatewayException('Unable to download replay from osu!.');
        }

        const contentType = normalizeContentType(response.headers.get('content-type'));
        if (!ALLOWED_REPLAY_MIME_TYPES.has(contentType)) {
            await response.body?.cancel().catch(() => undefined);
            throw new BadGatewayException('osu! returned an unexpected replay format.');
        }

        const bytes = await readBoundedBytes(response, MAX_REPLAY_BYTES, 'Replay');
        await this.rateLimiter.reportSuccess();
        return bytes;
    }
}
