import {
    BadGatewayException,
    BadRequestException,
    ForbiddenException,
    HttpException,
    HttpStatus,
    ServiceUnavailableException,
    UnauthorizedException
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
    GAME_MODES,
    type GameMode,
    type SiteSettings,
    type WrappedReview
} from '@osu-wrapped/contracts';
import { DEFAULT_SITE_SETTINGS_MESSAGE } from '@osu-wrapped/db';
import type { AppConfig } from '../../../common/env/config.js';
import type { ReleaseGateService } from '../../admin/release-gate.service.js';
import type { SiteSettingsService } from '../../admin/site-settings.service.js';
import type { AuthSession } from '../../auth/session-crypto.js';
import type { CommunityService } from '../../community/community.service.js';
import type { OsuClientService } from '../../osu-api/osu-client.service.js';
import { isPositiveInt } from '../wrapped.constants.js';

export const JOB_ID_PATTERN = /^wrap-([1-9]\d*)-([1-9]\d*)-(osu|taiko|fruits|mania)$/;
export const PLAYER_LOOKUP_PATTERN = /^[a-zA-Z0-9_ [\]-]{1,32}$/;
const NUMERIC_ID_PATTERN = /^[1-9]\d*$/;

interface OsuUserLookupResponse {
    id?: unknown;
    playmode?: unknown;
}

export function normalizeGameMode(raw: unknown): GameMode | undefined {
    return typeof raw === 'string' && (GAME_MODES as readonly string[]).includes(raw)
        ? (raw as GameMode)
        : undefined;
}

export function parseWrappedJobId(jobId: string): {
    year: number;
    userId: number;
    mode: GameMode;
} {
    const match = typeof jobId === 'string' ? JOB_ID_PATTERN.exec(jobId) : null;
    if (!match) {
        throw new BadRequestException('Invalid wrapped job ID.');
    }
    const year = Number(match[1]);
    const ownerUserId = Number(match[2]);
    const mode = match[3] as GameMode;
    if (!Number.isSafeInteger(year) || !Number.isSafeInteger(ownerUserId)) {
        throw new BadRequestException('Invalid wrapped job ID.');
    }
    return { year, userId: ownerUserId, mode };
}

export async function ensureQueueRedisReady(queueRedis: Redis): Promise<void> {
    if (queueRedis.status === 'wait') {
        await queueRedis.connect();
    }
}

export async function grantLookupAccess(
    queueRedis: Redis,
    jobId: string,
    viewerUserId: number
): Promise<void> {
    await ensureQueueRedisReady(queueRedis).catch(() => undefined);
    await queueRedis
        .set(`wrap:lookup:${jobId}:${viewerUserId}`, '1', 'EX', 3600)
        .catch(() => undefined);
}

export async function verifyLookupGrant(opts: {
    queueRedis: Redis;
    config: AppConfig;
    jobId: string;
    viewerUserId: number;
}): Promise<{ year: number; userId: number; mode: GameMode } | null> {
    if (opts.config.localPlayerLookup !== true) return null;
    const match = JOB_ID_PATTERN.exec(opts.jobId);
    if (!match) return null;
    await ensureQueueRedisReady(opts.queueRedis).catch(() => undefined);
    const granted = await opts.queueRedis
        .get(`wrap:lookup:${opts.jobId}:${opts.viewerUserId}`)
        .catch(() => null);
    if (granted !== '1') return null;
    return {
        year: Number(match[1]),
        userId: Number(match[2]),
        mode: match[3] as GameMode
    };
}

export async function assertWrappedGateOpen(opts: {
    session: AuthSession;
    config: AppConfig;
    siteSettings: SiteSettingsService;
    releaseGate: ReleaseGateService;
}): Promise<SiteSettings> {
    const [settings, release] = await Promise.all([
        opts.siteSettings.getStatus({ bypassCache: true }),
        opts.releaseGate.getStatus(Date.now(), opts.session)
    ]);
    if (!release.publicAccess && !release.admin) {
        throw new HttpException(
            {
                statusCode: HttpStatus.LOCKED,
                message: 'osu! Wrapped is not open to the public yet.',
                releaseAt: opts.config.releaseAt
            },
            HttpStatus.LOCKED
        );
    }
    if (settings.seasonClosed) {
        throw new HttpException(
            {
                statusCode: HttpStatus.LOCKED,
                message: `osu! Wrapped ${opts.config.wrappedYear} has concluded. Thank you for playing!`
            },
            HttpStatus.LOCKED
        );
    }
    if (settings.maintenance && !release.owner) {
        throw new HttpException(
            {
                statusCode: HttpStatus.LOCKED,
                message: settings.noticeEnabled ? settings.message : DEFAULT_SITE_SETTINGS_MESSAGE
            },
            HttpStatus.LOCKED
        );
    }
    return settings;
}

export async function lookupOsuPlayerForWrap(
    osuClient: OsuClientService,
    playerQuery: string,
    token: string
): Promise<{ id: number; playmode?: GameMode }> {
    const keyType = NUMERIC_ID_PATTERN.test(playerQuery) ? 'id' : 'username';
    const res = await osuClient.fetchJson<OsuUserLookupResponse>(
        `/users/${encodeURIComponent(playerQuery)}?key=${keyType}`,
        { lane: 'player', token }
    );
    if (res.status === 404) {
        throw new BadRequestException('That osu! player could not be found.');
    }
    if (res.status === 429 || res.status === 503) {
        throw new HttpException(
            'osu! is busy. Please wait a minute and try again.',
            res.status === 429 ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.SERVICE_UNAVAILABLE
        );
    }
    if (res.status === 401) {
        throw new UnauthorizedException('Sign in again to look up osu! players.');
    }
    if (res.status < 200 || res.status >= 300 || !isPositiveInt(res.data?.id)) {
        throw new BadGatewayException('Unable to retrieve osu! player data.');
    }
    const playmode = normalizeGameMode(res.data.playmode);
    return { id: res.data.id, ...(playmode ? { playmode } : {}) };
}

export async function resolveWrapTarget(opts: {
    session: AuthSession;
    mode?: GameMode;
    rawLookup?: string;
    config: AppConfig;
    osuClient: OsuClientService;
}): Promise<{ targetUserId: number; mode: GameMode; isLookup: boolean }> {
    if (opts.rawLookup === undefined) {
        return {
            targetUserId: opts.session.userId,
            mode: opts.mode ?? opts.session.playmode ?? 'osu',
            isLookup: false
        };
    }
    if (opts.config.localPlayerLookup !== true) {
        throw new ForbiddenException('Player lookup is only available on the local server.');
    }
    const trimmed = opts.rawLookup.trim();
    if (!PLAYER_LOOKUP_PATTERN.test(trimmed)) {
        throw new BadRequestException('Enter a valid osu! username or numeric user ID.');
    }
    const lookedUp = await lookupOsuPlayerForWrap(opts.osuClient, trimmed, opts.session.token);
    return {
        targetUserId: lookedUp.id,
        mode: opts.mode ?? lookedUp.playmode ?? 'osu',
        isLookup: true
    };
}

export async function refreshReviewCommunityPercentages(
    review: WrappedReview,
    communityService: CommunityService
): Promise<WrappedReview> {
    const [playstyle, mapping] = await Promise.all([
        review.club?.id
            ? communityService.readPlaystyleCounts(review.year, review.mode)
            : Promise.resolve(null),
        review.mapping?.status === 'ready'
            ? communityService.readMappingCounts(review.year)
            : Promise.resolve(null)
    ]);
    const updated: WrappedReview = { ...review };
    if (playstyle && (playstyle.status !== 'unavailable' || !updated.clubCommunity)) {
        updated.clubCommunity = playstyle;
    }
    if (
        mapping &&
        updated.mapping?.status === 'ready' &&
        (mapping.status !== 'unavailable' || !updated.mapping.community)
    ) {
        updated.mapping = { ...updated.mapping, community: mapping };
    }
    return updated;
}

export async function enforceRefreshCooldown(opts: {
    queueRedis: Redis;
    userId: number;
    mode: GameMode;
    cooldownMinutes: number;
}): Promise<void> {
    const cooldownSec = Math.max(1, Math.floor(opts.cooldownMinutes * 60));
    const cdKey = `wrap:refresh_cd:${opts.userId}:${opts.mode}`;
    let acquired: 'OK' | null;
    try {
        await ensureQueueRedisReady(opts.queueRedis);
        acquired = await opts.queueRedis.set(cdKey, String(Date.now()), 'EX', cooldownSec, 'NX');
    } catch {
        throw new ServiceUnavailableException('Refresh cooldown store is unavailable.');
    }
    if (acquired !== 'OK') {
        const remaining =
            typeof opts.queueRedis.ttl === 'function'
                ? await opts.queueRedis.ttl(cdKey).catch(() => cooldownSec)
                : cooldownSec;
        const retryAfterSec = remaining > 0 ? remaining : cooldownSec;
        throw new HttpException(
            {
                statusCode: HttpStatus.TOO_MANY_REQUESTS,
                message: 'Please wait before refreshing your Wrapped again.',
                retryAfterSec
            },
            HttpStatus.TOO_MANY_REQUESTS
        );
    }
}
