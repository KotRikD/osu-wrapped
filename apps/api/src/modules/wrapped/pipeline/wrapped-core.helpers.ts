import { BadGatewayException } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type {
    DetailLevel,
    GameMode,
    OsuScore,
    OsuUserProfile,
    WrappedJobCheck,
    WrappedJobPayload,
    WrappedReview
} from '@osu-wrapped/contracts';
import {
    type DomainScoreInput,
    beatmapAverages,
    inYear,
    skillsetSummary,
    summarize
} from '@osu-wrapped/domain';
import type { SessionCrypto } from '../../auth/session-crypto.js';
import type { CommunityService } from '../../community/community.service.js';
import type { OsuClientService } from '../../osu-api/osu-client.service.js';
import type { OsuCacheRepository } from '../cache/osu-cache.repository.js';
import type { StoredWrappedReview } from '../queue/wrapped-review.repository.js';
import { WRAP_SCHEMA_VERSION, isPositiveInt } from '../wrapped.constants.js';
import { type MedalEnrichment, buildUpstreamHttpError } from './wrapped-contextual.helpers.js';

export function selectYearScores(
    scores: ReadonlyArray<DomainScoreInput>,
    year: number
): DomainScoreInput[] {
    const unique = new Map<string, DomainScoreInput>();
    for (const score of scores) {
        if (inYear(score.ended_at || score.created_at, year)) {
            unique.set(String(score.id), score);
        }
    }
    return [...unique.values()];
}

export interface CoreLoaderDeps {
    queueRedis: Redis;
    sessionCrypto: SessionCrypto;
    cacheRepo: OsuCacheRepository;
    osuClient: OsuClientService;
}

async function resolveEphemeralToken(
    queueRedis: Redis,
    sessionCrypto: SessionCrypto,
    key?: string
): Promise<string | undefined> {
    if (!key) return undefined;
    try {
        if (queueRedis.status === 'wait' && typeof queueRedis.connect === 'function') {
            await queueRedis.connect();
        }
        const sealed = await queueRedis.get(key);
        if (!sealed) return undefined;
        const unsealed = sessionCrypto.unseal<{ token?: unknown; exp: number }>(sealed);
        return unsealed && typeof unsealed.token === 'string' && unsealed.token.length > 0
            ? unsealed.token
            : undefined;
    } catch {
        return undefined;
    }
}

export async function loadPlayerCore(
    payload: WrappedJobPayload,
    deps: CoreLoaderDeps,
    signal?: AbortSignal
): Promise<{ user: OsuUserProfile; best: OsuScore[] }> {
    const { userId, mode, fresh, ephemeralTokenKey } = payload;
    try {
        if (!fresh) {
            const cached = await deps.cacheRepo.getUserCore(userId, mode);
            if (cached) return cached;
        }
        const userToken = await resolveEphemeralToken(
            deps.queueRedis,
            deps.sessionCrypto,
            ephemeralTokenKey
        );
        const [userRes, p0, p1] = await Promise.all([
            deps.osuClient.fetchJson<OsuUserProfile>(`/users/${userId}/${mode}`, {
                lane: 'player',
                token: userToken,
                signal
            }),
            deps.osuClient.fetchJson<OsuScore[]>(
                `/users/${userId}/scores/best?mode=${mode}&limit=100&offset=0&legacy_only=0`,
                { lane: 'player', signal }
            ),
            deps.osuClient.fetchJson<OsuScore[]>(
                `/users/${userId}/scores/best?mode=${mode}&limit=100&offset=100&legacy_only=0`,
                { lane: 'player', signal }
            )
        ]);
        if (userRes.status < 200 || userRes.status >= 300) {
            throw buildUpstreamHttpError(userRes.status, 'That osu! player could not be found.');
        }
        if (!isPositiveInt(userRes.data?.id) || typeof userRes.data?.username !== 'string') {
            throw new BadGatewayException('Incomplete profile data. Please retry.');
        }
        for (const page of [p0, p1]) {
            if (page.status < 200 || page.status >= 300) {
                throw buildUpstreamHttpError(page.status, 'Unable to fetch player top scores.');
            }
            if (!Array.isArray(page.data)) {
                throw new BadGatewayException('Incomplete score data. Please retry.');
            }
        }
        const core = { user: userRes.data, best: [...p0.data!, ...p1.data!] };
        await deps.cacheRepo.putUserCore(userId, mode, core);
        return core;
    } finally {
        if (ephemeralTokenKey) {
            if (
                deps.queueRedis.status === 'wait' &&
                typeof deps.queueRedis.connect === 'function'
            ) {
                await deps.queueRedis.connect().catch(() => undefined);
            }
            await deps.queueRedis.del(ephemeralTokenKey).catch(() => undefined);
        }
    }
}

export function buildReviewSummary(opts: {
    user: OsuUserProfile;
    scores: DomainScoreInput[];
    mode: GameMode;
    year: number;
    detail: DetailLevel;
    popularBeatmapsets: ReadonlyArray<{ id: number }> | null;
    mapping: WrappedReview['mapping'];
    medal: MedalEnrichment;
}): WrappedReview {
    const isEssential = opts.detail === 'essential';
    const summary = summarize(opts.user, opts.scores, opts.mode, {
        popularBeatmapsets: opts.popularBeatmapsets,
        year: opts.year,
        schemaVersion: WRAP_SCHEMA_VERSION,
        essentialsOnly: isEssential
    });
    if (isEssential) {
        for (const pair of Object.values(summary.beatmapAverages.metrics)) {
            delete pair.adjusted;
        }
        summary.skillsets = {
            status: 'skipped',
            total: summary.sampleCount,
            checked: 0,
            tagged: 0,
            rows: []
        };
    }
    return { ...summary, mapping: opts.mapping, ...opts.medal };
}

export function buildFinalChecks(opts: {
    isEssential: boolean;
    ownerTotal: number;
    totalSets: number;
    attrTotal: number;
    mappingResult: { stats: NonNullable<WrappedReview['mapping']>; checkedPages: number };
    review: WrappedReview;
}): WrappedJobCheck[] {
    const checks: WrappedJobCheck[] = [
        {
            name: 'Difficulty mapper credits',
            complete: true,
            checked: opts.ownerTotal,
            total: opts.ownerTotal
        },
        { name: 'Ranked dates', complete: true, checked: opts.totalSets, total: opts.totalSets },
        {
            name: 'Mapping catalogue',
            complete: opts.mappingResult.stats.status === 'ready',
            checked: opts.mappingResult.checkedPages,
            unit: 'pages'
        },
        { name: 'Medal rarity', complete: true }
    ];
    if (!opts.isEssential) {
        checks.push(
            {
                name: 'Mod-adjusted attributes',
                complete: true,
                checked: opts.attrTotal,
                total: opts.attrTotal
            },
            {
                name: 'Community user tags',
                complete: true,
                checked: opts.review.skillsets.checked,
                total: opts.review.sampleCount
            }
        );
    }
    return checks;
}

export function buildUpgradedReview(
    existing: StoredWrappedReview,
    enriched: DomainScoreInput[],
    mode: GameMode
): WrappedReview {
    return {
        ...existing.payload,
        generatedAt: new Date().toISOString(),
        schemaVersion: WRAP_SCHEMA_VERSION,
        essentialsOnly: false,
        skillsets: skillsetSummary(enriched, mode),
        beatmapAverages: beatmapAverages(enriched, mode)
    };
}

export async function attachCommunityStats(
    review: WrappedReview,
    communityService: CommunityService
): Promise<void> {
    if (review.club?.id) {
        const clubStats = await communityService.recordPlaystyleClub(review);
        if (clubStats && (clubStats.status !== 'unavailable' || !review.clubCommunity)) {
            review.clubCommunity = clubStats;
        }
    }
    if (review.mapping?.status === 'ready') {
        const mapStats = await communityService.recordMappingClub(review);
        if (mapStats && (mapStats.status !== 'unavailable' || !review.mapping.community)) {
            review.mapping.community = mapStats;
        }
    }
}
