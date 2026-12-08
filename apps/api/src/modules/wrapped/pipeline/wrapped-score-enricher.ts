import type {
    GameMode,
    OsuBeatmap,
    OsuBeatmapOwner,
    OsuBeatmapset,
    OsuWrappedAttributes
} from '@osu-wrapped/contracts';
import type { DomainScoreInput } from '@osu-wrapped/domain';
import type { AppConfig } from '../../../common/env/config.js';
import type { OsuClientService } from '../../osu-api/osu-client.service.js';
import type { OsuCacheRepository } from '../cache/osu-cache.repository.js';
import {
    DEFAULT_ATTR_CACHE_VERSION,
    formatAttributeLookupKey,
    isPositiveInt,
    runPooled,
    throwIfAborted
} from '../wrapped.constants.js';
import { buildUpstreamHttpError } from './wrapped-contextual.helpers.js';
import {
    applyBeatmapsetToScore,
    buildAttributeRequest,
    parseBeatmapsetCacheEntry
} from './wrapped-enrichment.helpers.js';

const OWNERS_BATCH_SIZE = 50;
const ENRICH_CONCURRENCY = 4;

export interface EnrichDeps {
    osuClient: OsuClientService;
    cacheRepo: OsuCacheRepository;
    config: AppConfig;
    signal?: AbortSignal;
    isDowngraded?: () => Promise<boolean>;
}

export async function enrichScoreOwners(
    scores: DomainScoreInput[],
    deps: EnrichDeps
): Promise<{ scores: DomainScoreInput[]; total: number }> {
    const ids = [
        ...new Set(
            scores
                .filter((s) => !Array.isArray(s.beatmap?.owners))
                .map((s) => s.beatmap?.id ?? s.beatmap_id)
                .filter(isPositiveInt)
        )
    ];
    if (!ids.length) return { scores, total: 0 };
    const cached = await deps.cacheRepo.getBeatmapOwners(ids);
    const missing = ids.filter((id) => !cached.has(id));
    for (let i = 0; i < missing.length; i += OWNERS_BATCH_SIZE) {
        throwIfAborted(deps.signal);
        const batch = missing.slice(i, i + OWNERS_BATCH_SIZE);
        const params = new URLSearchParams();
        for (const id of batch) params.append('ids[]', String(id));
        const res = await deps.osuClient.fetchJson<{ beatmaps?: OsuBeatmap[] }>(
            `/beatmaps?${params.toString()}`,
            { lane: 'player', signal: deps.signal }
        );
        if (res.status < 200 || res.status >= 300 || !Array.isArray(res.data?.beatmaps)) {
            throw buildUpstreamHttpError(res.status, 'Unable to fetch beatmap owners.');
        }
        const byId = new Map(
            res.data.beatmaps.filter((m) => isPositiveInt(m.id)).map((m) => [m.id!, m])
        );
        const batchMap = new Map<number, OsuBeatmapOwner[]>();
        for (const id of batch) {
            const row = byId.get(id);
            if (row && !Array.isArray(row.owners)) continue;
            const list = (row?.owners ?? []).filter(
                (o): o is OsuBeatmapOwner => isPositiveInt(o?.id) && typeof o?.username === 'string'
            );
            batchMap.set(id, list);
            cached.set(id, list);
        }
        await deps.cacheRepo.putBeatmapOwners(batchMap);
    }
    return {
        total: ids.length,
        scores: scores.map((s) => {
            if (Array.isArray(s.beatmap?.owners)) return s;
            const bmId = s.beatmap?.id ?? s.beatmap_id;
            const owners = isPositiveInt(bmId) ? cached.get(bmId) : undefined;
            return owners ? { ...s, beatmap: { ...s.beatmap, owners } } : s;
        })
    };
}

export async function enrichScoreBeatmapsets(opts: {
    scores: DomainScoreInput[];
    mode: GameMode;
    includeSkillsets: boolean;
    deps: EnrichDeps;
    onProgress?: (checked: number, total: number) => void;
}): Promise<{ scores: DomainScoreInput[]; totalSets: number }> {
    const { scores, mode, includeSkillsets, deps, onProgress } = opts;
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
    let completedSets = setIds.length - missing.length;
    onProgress?.(completedSets, setIds.length);
    let downgraded = false;
    await runPooled(
        missing,
        ENRICH_CONCURRENCY,
        async (setId) => {
            if (!neededForDate.has(setId) && (downgraded || (await deps.isDowngraded?.()))) {
                downgraded = true;
                return;
            }
            const res = await deps.osuClient.fetchJson<OsuBeatmapset>(`/beatmapsets/${setId}`, {
                lane: 'player',
                coalesceKey: `beatmapset:${setId}`,
                apiVersion: '20220705',
                signal: deps.signal
            });
            const entry = parseBeatmapsetCacheEntry(setId, res.status, res.data);
            if (!entry)
                throw buildUpstreamHttpError(res.status, 'Unable to fetch beatmapset metadata.');
            await deps.cacheRepo.putBeatmapset(entry);
            cached.set(setId, entry);
            completedSets += 1;
            onProgress?.(completedSets, setIds.length);
        },
        deps.signal
    );
    const applySkillsets = includeSkillsets && !downgraded && !(await deps.isDowngraded?.());
    return {
        totalSets: applySkillsets ? setIds.length : neededForDate.size,
        scores: scores.map((score) => {
            const setId = score.beatmapset?.id ?? score.beatmap?.beatmapset_id;
            return applyBeatmapsetToScore({
                score,
                cached: isPositiveInt(setId) ? cached.get(setId) : undefined,
                mode,
                includeSkillsets: applySkillsets
            });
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
