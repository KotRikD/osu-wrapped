import {
    BadGatewayException,
    BadRequestException,
    ForbiddenException,
    HttpException,
    HttpStatus,
    Inject,
    Injectable,
    Logger,
    NotFoundException,
    ServiceUnavailableException,
    UnauthorizedException
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { type GameMode, GameModeSchema } from '@osu-wrapped/contracts';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import { REDIS_CACHE_CLIENT, REDIS_QUEUE_CLIENT } from '../../common/redis/redis.module.js';
import type { AuthSession } from '../auth/session-crypto.js';
import { GlobalService } from '../global/global.service.js';
import { OsuClientService } from '../osu-api/osu-client.service.js';
import { ResilientRedisCache } from '../wrapped/wrapped.constants.js';
import {
    MEDIA_REDIS_HIT_TTL_SEC,
    type MediaDiskEntry,
    type MediaRedisMeta,
    acquireArtistLookupQuota,
    cacheArtistNotFound,
    mediaRedisMetaKey,
    persistMediaEntry,
    readMediaDiskCache
} from './media-disk-cache.js';
import {
    ARTIST_MIME_TYPES,
    AVATAR_MIME_TYPES,
    COVER_MIME_TYPES,
    type ImageFetchPolicy,
    MAX_ARTIST_BYTES,
    MAX_AVATAR_BYTES,
    MAX_COVER_BYTES,
    MAX_MEDAL_BYTES,
    MEDAL_MIME_TYPES,
    fetchBoundedUpstreamImage,
    lookupAudioDbThumbUrl,
    validateArtistName,
    validateAvatarId,
    validateCoverUrl,
    validateMedalFile,
    validateScoreId
} from './media-hardening.js';

interface ReplayScoreDto {
    id?: unknown;
    user_id?: unknown;
    has_replay?: unknown;
}

@Injectable()
export class MediaService {
    private readonly logger = new Logger(MediaService.name);
    private readonly cache: ResilientRedisCache;
    private readonly inFlight = new Map<string, Promise<MediaDiskEntry>>();

    constructor(
        @Inject(APP_CONFIG) private readonly config: AppConfig,
        @Inject(REDIS_CACHE_CLIENT) cacheRedis: Redis,
        @Inject(REDIS_QUEUE_CLIENT) private readonly queueRedis: Redis,
        @Inject(OsuClientService) private readonly osuClient: OsuClientService,
        @Inject(GlobalService) private readonly globalService: GlobalService
    ) {
        this.cache = new ResilientRedisCache(cacheRedis, this.logger);
    }

    private coalesce(key: string, work: () => Promise<MediaDiskEntry>): Promise<MediaDiskEntry> {
        const existing = this.inFlight.get(key);
        if (existing) {
            return existing;
        }
        const task = work().finally(() => {
            if (this.inFlight.get(key) === task) {
                this.inFlight.delete(key);
            }
        });
        this.inFlight.set(key, task);
        return task;
    }

    private async loadCachedImage(policy: ImageFetchPolicy): Promise<MediaDiskEntry> {
        return this.coalesce(policy.cacheKey, async () => {
            const fromDisk = await readMediaDiskCache(this.config.mediaCacheDir, policy.cacheKey);
            if (fromDisk) {
                return fromDisk;
            }
            const fetched = await fetchBoundedUpstreamImage(policy);
            await persistMediaEntry({
                cacheDir: this.config.mediaCacheDir,
                cache: this.cache,
                cacheKey: policy.cacheKey,
                entry: fetched
            });
            return fetched;
        });
    }

    async getCover(rawUrl: unknown): Promise<MediaDiskEntry> {
        const url = validateCoverUrl(rawUrl);
        return this.loadCachedImage({
            cacheKey: `cover:${url}`,
            upstreamUrl: url,
            timeoutMs: 10_000,
            maxBytes: MAX_COVER_BYTES,
            allowedMime: COVER_MIME_TYPES,
            label: 'Cover'
        });
    }

    async getAvatar(rawId: unknown): Promise<MediaDiskEntry> {
        const id = validateAvatarId(rawId);
        return this.loadCachedImage({
            cacheKey: `avatar:${id}`,
            upstreamUrl: `https://a.ppy.sh/${id}`,
            timeoutMs: 10_000,
            maxBytes: MAX_AVATAR_BYTES,
            allowedMime: AVATAR_MIME_TYPES,
            label: 'Avatar'
        });
    }

    async getMedalImage(rawFile: unknown): Promise<MediaDiskEntry> {
        const file = validateMedalFile(rawFile);
        return this.loadCachedImage({
            cacheKey: `medal:${file}`,
            upstreamUrl: `https://assets.ppy.sh/medals/web/${file}`,
            timeoutMs: 5_000,
            maxBytes: MAX_MEDAL_BYTES,
            allowedMime: MEDAL_MIME_TYPES,
            label: 'Medal image',
            map404ToNotFound: true
        });
    }

    async getArtistImage(rawName: unknown): Promise<MediaDiskEntry> {
        const { trimmed, normalizedKey } = validateArtistName(rawName);
        const cacheKey = `artist:${normalizedKey}`;
        return this.coalesce(cacheKey, async () => {
            const metaKey = mediaRedisMetaKey(cacheKey);
            const meta = await this.cache.getJson<MediaRedisMeta>(metaKey);
            if (meta?.status === 'not_found') {
                throw new NotFoundException('Artist image not found');
            }

            const fromDisk = await readMediaDiskCache(this.config.mediaCacheDir, cacheKey);
            if (fromDisk) {
                if (meta?.status !== 'hit') {
                    await this.cache.setJson(
                        metaKey,
                        {
                            status: 'hit',
                            contentType: fromDisk.contentType
                        } satisfies MediaRedisMeta,
                        MEDIA_REDIS_HIT_TTL_SEC
                    );
                }
                return fromDisk;
            }

            await acquireArtistLookupQuota(this.queueRedis);
            const thumbUrl = await lookupAudioDbThumbUrl(trimmed, normalizedKey);
            if (!thumbUrl) {
                return cacheArtistNotFound(this.cache, cacheKey);
            }

            try {
                const fetched = await fetchBoundedUpstreamImage({
                    cacheKey,
                    upstreamUrl: thumbUrl,
                    timeoutMs: 5_000,
                    maxBytes: MAX_ARTIST_BYTES,
                    allowedMime: ARTIST_MIME_TYPES,
                    label: 'Artist image',
                    map404ToNotFound: true
                });
                await persistMediaEntry({
                    cacheDir: this.config.mediaCacheDir,
                    cache: this.cache,
                    cacheKey,
                    entry: fetched
                });
                return fetched;
            } catch (err) {
                if (err instanceof NotFoundException) {
                    return cacheArtistNotFound(this.cache, cacheKey);
                }
                throw err;
            }
        });
    }

    private async fetchScoreMeta(scoreId: number, token: string): Promise<ReplayScoreDto> {
        const res = await this.osuClient.fetchJson<ReplayScoreDto>(`/scores/${scoreId}`, {
            lane: 'signin',
            token
        });
        if (res.status === 401)
            throw new UnauthorizedException('Sign in again to watch this replay.');
        if (res.status === 404) throw new NotFoundException('Score not found.');
        if (res.status === 429) {
            throw new HttpException(
                'osu! is busy. Please wait a minute and try again.',
                HttpStatus.TOO_MANY_REQUESTS
            );
        }
        if (res.status === 503)
            throw new ServiceUnavailableException('osu! is temporarily unavailable.');
        if (res.status < 200 || res.status >= 300 || !res.data) {
            throw new BadGatewayException('Unable to retrieve score metadata.');
        }
        return res.data;
    }

    async getPersonalReplay(scoreIdInput: unknown, session: AuthSession): Promise<Buffer> {
        const scoreId = validateScoreId(scoreIdInput);
        const score = await this.fetchScoreMeta(scoreId, session.token);
        if (score.user_id !== session.userId) {
            throw new ForbiddenException('Only your own replays can be loaded here.');
        }
        if (score.has_replay === false) {
            throw new NotFoundException('osu! has no replay available for this score.');
        }
        return this.osuClient.fetchReplayBytes(scoreId, session.token);
    }

    async getGlobalReplay(
        scoreIdInput: unknown,
        modeInput: unknown,
        session: AuthSession
    ): Promise<Buffer> {
        const scoreId = validateScoreId(scoreIdInput);
        const modeParsed = GameModeSchema.safeParse(modeInput ?? 'osu');
        if (!modeParsed.success) {
            throw new BadRequestException('Invalid game mode');
        }
        const mode: GameMode = modeParsed.data;

        const stats = await this.globalService.getGlobalStats(mode);
        const listed = stats.top.find((row) => row.scoreId === scoreId);
        if (!listed) {
            throw new ForbiddenException(
                'This score is not in the current global top 25 for this mode.'
            );
        }
        if (!listed.replayAvailable) {
            throw new NotFoundException('osu! has no replay available for this score.');
        }

        const score = await this.fetchScoreMeta(scoreId, session.token);
        if (score.has_replay === false) {
            throw new NotFoundException('osu! has no replay available for this score.');
        }
        return this.osuClient.fetchReplayBytes(scoreId, session.token);
    }
}
