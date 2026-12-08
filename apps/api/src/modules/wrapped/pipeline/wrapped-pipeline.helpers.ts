import type { Redis } from 'ioredis';
import type {
    DetailLevel,
    OsuUserAchievement,
    WrappedJobCheck,
    WrappedJobPayload,
    WrappedJobSseEvent,
    WrappedReview
} from '@osu-wrapped/contracts';
import type { DrizzleDb } from '@osu-wrapped/db';
import { type DomainScoreInput, isEligibleReview } from '@osu-wrapped/domain';
import type { CommunityService } from '../../community/community.service.js';
import type { OsuClientService } from '../../osu-api/osu-client.service.js';
import type { OsuCacheRepository } from '../cache/osu-cache.repository.js';
import type {
    StoredWrappedReview,
    WrappedReviewRepository
} from '../queue/wrapped-review.repository.js';
import { WRAP_SCHEMA_VERSION, wrapDowngradeKey } from '../wrapped.constants.js';
import {
    buildProgressEvent,
    fetchMappingCatalogue,
    fetchPopularBeatmapsetsSnapshot,
    resolveOsekaiMedals
} from './wrapped-contextual.helpers.js';
import { buildUpgradedReview, selectYearScores } from './wrapped-core.helpers.js';
import type { toCompactUpgradeScores } from './wrapped-enrichment.helpers.js';
import {
    type EnrichDeps,
    enrichScoreAttributes,
    enrichScoreBeatmapsets
} from './wrapped-score-enricher.js';

export function createDowngradeChecker(
    queueRedis: Redis,
    jobId: string,
    initialDetail: DetailLevel
): () => Promise<boolean> {
    let downgraded = initialDetail === 'essential';
    return async (): Promise<boolean> => {
        if (downgraded) return true;
        try {
            if (queueRedis.status === 'wait') {
                await queueRedis.connect();
            }
            if ((await queueRedis.get(wrapDowngradeKey(jobId))) === '1') {
                downgraded = true;
            }
        } catch {
            // Keep current detail level if Redis is transiently unreachable
        }
        return downgraded;
    };
}

export async function clearDowngradeFlag(queueRedis: Redis, jobId: string): Promise<void> {
    try {
        if (queueRedis.status === 'wait') {
            await queueRedis.connect();
        }
        await queueRedis.del(wrapDowngradeKey(jobId));
    } catch {
        // Best-effort cleanup on completion
    }
}

export function buildUpgradeChecks(opts: {
    skillsetChecked: number;
    scoreCount: number;
    totalAttrs: number;
    totalSets: number;
}): WrappedJobCheck[] {
    return [
        {
            name: 'Community user tags',
            complete: true,
            checked: opts.skillsetChecked,
            total: opts.scoreCount
        },
        {
            name: 'Mod-adjusted attributes',
            complete: true,
            checked: opts.totalAttrs,
            total: opts.totalAttrs
        },
        { name: 'Ranked dates', complete: true, checked: opts.totalSets, total: opts.totalSets }
    ];
}

export async function loadContextualSnapshots(opts: {
    db: DrizzleDb;
    osuClient: OsuClientService;
    cacheRepo: OsuCacheRepository;
    payload: WrappedJobPayload;
    achievements: ReadonlyArray<OsuUserAchievement> | undefined;
    userProfile?: Record<string, unknown>;
    signal?: AbortSignal;
}) {
    const [popularBeatmapsets, mappingResult, medalResult] = await Promise.all([
        fetchPopularBeatmapsetsSnapshot(opts.db, opts.payload.year, opts.payload.mode),
        fetchMappingCatalogue({
            userId: opts.payload.userId,
            year: opts.payload.year,
            fresh: Boolean(opts.payload.fresh),
            osuClient: opts.osuClient,
            cacheRepo: opts.cacheRepo,
            userProfile: opts.userProfile,
            signal: opts.signal
        }),
        resolveOsekaiMedals({
            db: opts.db,
            cacheRepo: opts.cacheRepo,
            achievements: opts.achievements,
            year: opts.payload.year,
            signal: opts.signal
        })
    ]);
    return { popularBeatmapsets, mappingResult, medalResult };
}

export async function emitAndPersistReview(opts: {
    emit: (event: WrappedJobSseEvent) => Promise<void>;
    jobId: string;
    computeMessage: string;
    persistMessage: string;
    checks: WrappedJobCheck[];
    reviewRepo: WrappedReviewRepository;
    communityService: CommunityService;
    queueRedis?: Redis;
    payload: WrappedJobPayload;
    review: WrappedReview;
    essentialsOnly: boolean;
    upgradeScores: ReturnType<typeof toCompactUpgradeScores> | null;
}): Promise<WrappedReview> {
    await opts.emit(
        buildProgressEvent({
            jobId: opts.jobId,
            stage: 'compute',
            message: opts.computeMessage,
            checks: opts.checks
        })
    );
    await opts.emit(
        buildProgressEvent({
            jobId: opts.jobId,
            stage: 'persist',
            message: opts.persistMessage,
            checks: opts.checks
        })
    );
    const now = new Date();
    await opts.reviewRepo.save({
        year: opts.payload.year,
        userId: opts.payload.userId,
        mode: opts.payload.mode,
        schemaVersion: WRAP_SCHEMA_VERSION,
        essentialsOnly: opts.essentialsOnly,
        payload: opts.review,
        upgradeScores: opts.upgradeScores,
        generatedAt: now,
        expiresAt: new Date(now.getTime() + opts.reviewRepo.defaultTtlMs()),
        updatedAt: now
    });
    if (opts.queueRedis) {
        await clearDowngradeFlag(opts.queueRedis, opts.jobId);
    }
    if (isEligibleReview(opts.review)) {
        await opts.communityService.recordGenerationEvent(
            opts.payload.year,
            opts.payload.userId,
            opts.payload.mode
        );
    }
    await opts.emit({ type: 'complete', jobId: opts.jobId, review: opts.review });
    return opts.review;
}

async function finishDowngradedUpgrade(
    queueRedis: Redis,
    emit: (event: WrappedJobSseEvent) => Promise<void>,
    jobId: string,
    review: WrappedReview
): Promise<WrappedReview> {
    await clearDowngradeFlag(queueRedis, jobId);
    await emit({ type: 'complete', jobId, review });
    return review;
}

export async function runUpgradePipeline(opts: {
    payload: WrappedJobPayload;
    existing: StoredWrappedReview;
    jobId: string;
    deps: EnrichDeps;
    emit: (event: WrappedJobSseEvent) => Promise<void>;
    queueRedis: Redis;
    reviewRepo: WrappedReviewRepository;
    communityService: CommunityService;
    isDowngraded: () => Promise<boolean>;
}): Promise<WrappedReview> {
    const { payload, existing, jobId, deps, emit, queueRedis, isDowngraded } = opts;
    if (await isDowngraded()) {
        return finishDowngradedUpgrade(queueRedis, emit, jobId, existing.payload);
    }
    await emit(
        buildProgressEvent({
            jobId,
            stage: 'core',
            message: 'Reusing saved top plays...',
            checks: []
        })
    );
    const baseScores = selectYearScores(existing.upgradeScores as DomainScoreInput[], payload.year);
    const { scores: tagged, totalSets } = await enrichScoreBeatmapsets({
        scores: baseScores,
        mode: payload.mode,
        includeSkillsets: true,
        deps
    });
    if (await isDowngraded()) {
        return finishDowngradedUpgrade(queueRedis, emit, jobId, existing.payload);
    }
    const { scores: enriched, total: totalAttrs } = await enrichScoreAttributes({
        scores: tagged,
        mode: payload.mode,
        deps
    });
    if (await isDowngraded()) {
        return finishDowngradedUpgrade(queueRedis, emit, jobId, existing.payload);
    }
    const review = buildUpgradedReview(existing, enriched, payload.mode);
    const checks = buildUpgradeChecks({
        skillsetChecked: review.skillsets.checked,
        scoreCount: baseScores.length,
        totalAttrs,
        totalSets
    });
    return emitAndPersistReview({
        emit,
        jobId,
        computeMessage: 'Updating skillsets and mod-adjusted averages...',
        persistMessage: 'Saving upgraded Wrapped...',
        checks,
        reviewRepo: opts.reviewRepo,
        communityService: opts.communityService,
        queueRedis,
        payload,
        review,
        essentialsOnly: false,
        upgradeScores: null
    });
}
