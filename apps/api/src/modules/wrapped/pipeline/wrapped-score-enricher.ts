import type { GameMode, OsuBeatmapset, OsuWrappedAttributes } from '@osu-wrapped/contracts';
import type { DomainScoreInput } from '@osu-wrapped/domain';
import type { AppConfig } from '../../../common/env/config.js';
import type { OsuClientService } from '../../osu-api/osu-client.service.js';
import type { CachedBeatmapset, OsuCacheRepository } from '../cache/osu-cache.repository.js';
import {
    DEFAULT_ATTR_CACHE_VERSION,
    formatAttributeLookupKey,
    isPositiveInt,
    runPooled
} from '../wrapped.constants.js';
import {
    attachRankedDateToScore,
    enrichScoreOwners,
    resolveMissingRankedDatesByBatch
} from './wrapped-beatmap-batch.helpers.js';
import { buildUpstreamHttpError } from './wrapped-contextual.helpers.js';
import {
    applyBeatmapsetToScore,
    buildAttributeRequest,
    parseBeatmapsetCacheEntry
} from './wrapped-enrichment.helpers.js';

export { enrichScoreOwners };

const ENRICH_CONCURRENCY = 4;

export interface EnrichDeps {
    osuClient: OsuClientService;
    cacheRepo: OsuCacheRepository;
    config: AppConfig;
    signal?: AbortSignal;
    isDowngraded?: () => Promise<boolean>;
}

async function fetchBeatmapsetsById(opts: {
    setIds: number[];
    deps: EnrichDeps;
    cached: Map<number, CachedBeatmapset>;
    abortOnDowngrade: boolean;
    onFetched: () => void;
}): Promise<boolean> {
    let downgraded = false;
    await runPooled(
        opts.setIds,
        ENRICH_CONCURRENCY,
        async (setId) => {
            if (opts.abortOnDowngrade && (downgraded || (await opts.deps.isDowngraded?.()))) {
                downgraded = true;
                return;
            }
            const res = await opts.deps.osuClient.fetchJson<OsuBeatmapset>(
                `/beatmapsets/${setId}`,
                {
                    lane: 'player',
                    coalesceKey: `beatmapset:${setId}`,
                    apiVersion: '20220705',
                    signal: opts.deps.signal
                }
            );
            const entry = parseBeatmapsetCacheEntry(setId, res.status, res.data);
            if (!entry) {
                throw buildUpstreamHttpError(res.status, 'Unable to fetch beatmapset metadata.');
            }
            await opts.deps.cacheRepo.putBeatmapset(entry);
            opts.cached.set(setId, entry);
            opts.onFetched();
        },
        opts.deps.signal
    );
    return downgraded;
}

export async function enrichScoreBeatmapsets(opts: {
    scores: DomainScoreInput[];
    mode: GameMode;
    includeSkillsets: boolean;
    deps: EnrichDeps;
    skipBatchSetIds?: ReadonlySet<number>;
    onProgress?: (checked: number, total: number) => void;
}): Promise<{ scores: DomainScoreInput[]; totalSets: number }> {
    const { scores, mode, includeSkillsets, deps, skipBatchSetIds, onProgress } = opts;
    const setIds = [
        ...new Set(
            scores
                .filter(
                    (s) =>
                        !Object.hasOwn(s.beatmapset ?? {}, 'ranked_date') ||
                        (includeSkillsets && !s.wrappedSkillsets)
                )
                .map((s) => s.beatmapset?.id ?? s.beatmap?.beatmapset_id)
                .filter(isPositiveInt)
        )
    ];
    if (!setIds.length) return { scores, totalSets: 0 };
    const neededForDate = new Set(
        scores
            .filter((s) => !Object.hasOwn(s.beatmapset ?? {}, 'ranked_date'))
            .map((s) => s.beatmapset?.id ?? s.beatmap?.beatmapset_id)
            .filter(isPositiveInt)
    );
    const cached = await deps.cacheRepo.getBeatmapsets(setIds);
    const missing = setIds.filter((id) => !cached.has(id));
    const cachedDates = await deps.cacheRepo.getBeatmapsetRankedDates(
        missing.filter((id) => neededForDate.has(id))
    );
    let completedSets = setIds.length - missing.length + (includeSkillsets ? 0 : cachedDates.size);
    const advanceProgress = (delta = 1) => {
        completedSets += delta;
        onProgress?.(completedSets, setIds.length);
    };
    onProgress?.(completedSets, setIds.length);

    let downgraded = false;
    if (includeSkillsets) {
        downgraded = await fetchBeatmapsetsById({
            setIds: missing,
            deps,
            cached,
            abortOnDowngrade: true,
            onFetched: () => advanceProgress(1)
        });
    }
    if (!includeSkillsets || downgraded) {
        const remainingDateIds = [...neededForDate].filter(
            (id) => !cached.has(id) && !cachedDates.has(id)
        );
        const batched = await resolveMissingRankedDatesByBatch({
            scores,
            missingSetIds: remainingDateIds,
            skipSetIds: skipBatchSetIds,
            deps,
            onBatchResolved: (count) => advanceProgress(count)
        });
        for (const [id, date] of batched) cachedDates.set(id, date);
        const fallbackIds = remainingDateIds.filter((id) => !cachedDates.has(id));
        if (fallbackIds.length) {
            await fetchBeatmapsetsById({
                setIds: fallbackIds,
                deps,
                cached,
                abortOnDowngrade: false,
                onFetched: () => advanceProgress(1)
            });
        }
    }

    const applySkillsets = includeSkillsets && !downgraded && !(await deps.isDowngraded?.());
    return {
        totalSets: applySkillsets ? setIds.length : neededForDate.size,
        scores: scores.map((score) => {
            const setId = score.beatmapset?.id ?? score.beatmap?.beatmapset_id;
            const cachedSet = isPositiveInt(setId) ? cached.get(setId) : undefined;
            if (cachedSet) {
                return applyBeatmapsetToScore({
                    score,
                    cached: cachedSet,
                    mode,
                    includeSkillsets: applySkillsets
                });
            }
            if (
                isPositiveInt(setId) &&
                !Object.hasOwn(score.beatmapset ?? {}, 'ranked_date') &&
                cachedDates.has(setId)
            ) {
                return attachRankedDateToScore(score, cachedDates.get(setId)!);
            }
            return score;
        })
    };
}

export async function enrichScoreAttributes(opts: {
    scores: DomainScoreInput[];
    mode: GameMode;
    deps: EnrichDeps;
    onProgress?: (checked: number, total: number) => void;
}): Promise<{ scores: DomainScoreInput[]; total: number }> {
    const { scores, mode, deps, onProgress } = opts;
    const requests = new Map<string, NonNullable<ReturnType<typeof buildAttributeRequest>>>();
    for (const score of scores) {
        const req = buildAttributeRequest(score, mode);
        if (req) requests.set(formatAttributeLookupKey(req.key), req);
    }
    if (!requests.size) return { scores, total: 0 };
    const cached = await deps.cacheRepo.getAttributes([...requests.values()].map((r) => r.key));
    const missing = [...requests.entries()].filter(([k]) => !cached.has(k));
    let completedAttrs = requests.size - missing.length;
    onProgress?.(completedAttrs, requests.size);
    const version = deps.config.attrCacheVersion || DEFAULT_ATTR_CACHE_VERSION;
    let downgraded = false;
    await runPooled(
        missing,
        ENRICH_CONCURRENCY,
        async ([lookupKey, req]) => {
            if (downgraded || (await deps.isDowngraded?.())) {
                downgraded = true;
                return;
            }
            const res = await deps.osuClient.fetchJson<{ attributes?: OsuWrappedAttributes }>(
                `/beatmaps/${req.key.beatmapId}/attributes`,
                {
                    method: 'POST',
                    body: { mods: req.mods, ruleset: mode },
                    lane: 'player',
                    coalesceKey: `attr:${version}:${lookupKey}`,
                    signal: deps.signal
                }
            );
            let entry: { unsupported: boolean; attributes: OsuWrappedAttributes | null };
            if (res.status === 400 || res.status === 404) {
                entry = { unsupported: true, attributes: null };
            } else if (res.status >= 200 && res.status < 300) {
                const attrs = res.data?.attributes;
                const valid =
                    attrs &&
                    typeof attrs.star_rating === 'number' &&
                    Number.isFinite(attrs.star_rating) &&
                    attrs.star_rating >= 0;
                entry = valid
                    ? { unsupported: false, attributes: attrs }
                    : { unsupported: true, attributes: null };
            } else {
                throw buildUpstreamHttpError(res.status, 'Unable to fetch beatmap attributes.');
            }
            await deps.cacheRepo.putAttribute(req.key, entry);
            cached.set(lookupKey, entry);
            completedAttrs += 1;
            onProgress?.(completedAttrs, requests.size);
        },
        deps.signal
    );
    if (downgraded || (await deps.isDowngraded?.())) {
        return { scores, total: 0 };
    }
    return {
        total: requests.size,
        scores: scores.map((score) => {
            const req = buildAttributeRequest(score, mode);
            if (!req) return score;
            const entry = cached.get(formatAttributeLookupKey(req.key));
            return entry && !entry.unsupported && entry.attributes
                ? { ...score, wrappedAttributes: entry.attributes }
                : score;
        })
    };
}
