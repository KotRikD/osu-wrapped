import type { OsuBeatmap, OsuBeatmapOwner, OsuBeatmapset } from '@osu-wrapped/contracts';
import type { DomainScoreInput } from '@osu-wrapped/domain';
import type { OsuClientService } from '../../osu-api/osu-client.service.js';
import type { OsuCacheRepository } from '../cache/osu-cache.repository.js';
import { isPositiveInt, throwIfAborted } from '../wrapped.constants.js';
import { buildUpstreamHttpError } from './wrapped-contextual.helpers.js';

export const BEATMAPS_BATCH_SIZE = 50;

export type OsuBeatmapBatchItem = OsuBeatmap & {
    beatmapset?: OsuBeatmapset | null;
};

export interface BeatmapBatchDeps {
    osuClient: OsuClientService;
    cacheRepo: OsuCacheRepository;
    signal?: AbortSignal;
}

export function parseOptionalRankedDate(
    set: OsuBeatmapset | null | undefined
): { present: true; value: string | null } | { present: false } {
    if (!set || !Object.hasOwn(set, 'ranked_date')) {
        return { present: false };
    }
    if (set.ranked_date === null) {
        return { present: true, value: null };
    }
    if (typeof set.ranked_date === 'string' && Number.isFinite(Date.parse(set.ranked_date))) {
        return { present: true, value: new Date(set.ranked_date).toISOString() };
    }
    return { present: false };
}

export async function fetchBeatmapBatchChunk(
    batch: number[],
    deps: BeatmapBatchDeps,
    errorMessage: string
): Promise<Map<number, OsuBeatmapBatchItem>> {
    const params = new URLSearchParams();
    for (const id of batch) params.append('ids[]', String(id));
    const res = await deps.osuClient.fetchJson<{ beatmaps?: OsuBeatmapBatchItem[] }>(
        `/beatmaps?${params.toString()}`,
        { lane: 'player', signal: deps.signal }
    );
    if (res.status < 200 || res.status >= 300 || !Array.isArray(res.data?.beatmaps)) {
        throw buildUpstreamHttpError(res.status, errorMessage);
    }
    return new Map(res.data.beatmaps.filter((m) => isPositiveInt(m.id)).map((m) => [m.id!, m]));
}

export function extractRankedDatesFromBatch(
    items: Iterable<OsuBeatmapBatchItem>
): Map<number, string | null> {
    const dates = new Map<number, string | null>();
    for (const item of items) {
        const setId = item.beatmapset?.id ?? item.beatmapset_id;
        if (!isPositiveInt(setId)) continue;
        const parsed = parseOptionalRankedDate(item.beatmapset);
        if (parsed.present) dates.set(setId, parsed.value);
    }
    return dates;
}

export function attachRankedDateToScore(
    score: DomainScoreInput,
    rankedDate: string | null
): DomainScoreInput {
    const setId = score.beatmapset?.id ?? score.beatmap?.beatmapset_id;
    return {
        ...score,
        beatmapset: {
            ...score.beatmapset,
            ...(isPositiveInt(setId) && !score.beatmapset?.id ? { id: setId } : {}),
            ranked_date: rankedDate
        }
    };
}

function parseOwnersBatch(
    batch: number[],
    byId: Map<number, OsuBeatmapBatchItem>
): Map<number, OsuBeatmapOwner[]> {
    const batchMap = new Map<number, OsuBeatmapOwner[]>();
    for (const id of batch) {
        const row = byId.get(id);
        if (row && !Array.isArray(row.owners)) continue;
        const list = (row?.owners ?? []).filter(
            (o): o is OsuBeatmapOwner => isPositiveInt(o?.id) && typeof o?.username === 'string'
        );
        batchMap.set(id, list);
    }
    return batchMap;
}

function applyOwnersAndDates(
    scores: DomainScoreInput[],
    ownersByBeatmap: Map<number, OsuBeatmapOwner[]>,
    rankedDates: Map<number, string | null>
): { scores: DomainScoreInput[]; rankedDateSetIds: Set<number> } {
    const rankedDateSetIds = new Set<number>();
    const enriched = scores.map((score) => {
        let next = score;
        if (!Array.isArray(next.beatmap?.owners)) {
            const bmId = next.beatmap?.id ?? next.beatmap_id;
            const owners = isPositiveInt(bmId) ? ownersByBeatmap.get(bmId) : undefined;
            if (owners) next = { ...next, beatmap: { ...next.beatmap, owners } };
        }
        const setId = next.beatmapset?.id ?? next.beatmap?.beatmapset_id;
        if (
            isPositiveInt(setId) &&
            !Object.hasOwn(next.beatmapset ?? {}, 'ranked_date') &&
            rankedDates.has(setId)
        ) {
            rankedDateSetIds.add(setId);
            next = attachRankedDateToScore(next, rankedDates.get(setId)!);
        }
        return next;
    });
    return { scores: enriched, rankedDateSetIds };
}

export async function enrichScoreOwners(
    scores: DomainScoreInput[],
    deps: BeatmapBatchDeps
): Promise<{
    scores: DomainScoreInput[];
    total: number;
    rankedDateSetIds: Set<number>;
    attemptedSetIds: Set<number>;
}> {
    const ids = [
        ...new Set(
            scores
                .filter((s) => !Array.isArray(s.beatmap?.owners))
                .map((s) => s.beatmap?.id ?? s.beatmap_id)
                .filter(isPositiveInt)
        )
    ];
    const attemptedSetIds = new Set<number>();
    if (!ids.length) {
        return { scores, total: 0, rankedDateSetIds: new Set(), attemptedSetIds };
    }

    const setIdByBeatmapId = new Map<number, number>();
    for (const s of scores) {
        const bmId = s.beatmap?.id ?? s.beatmap_id;
        const setId = s.beatmapset?.id ?? s.beatmap?.beatmapset_id;
        if (isPositiveInt(bmId) && isPositiveInt(setId)) setIdByBeatmapId.set(bmId, setId);
    }

    const cached = await deps.cacheRepo.getBeatmapOwners(ids);
    const missing = ids.filter((id) => !cached.has(id));
    const rankedDates = new Map<number, string | null>();
    for (let i = 0; i < missing.length; i += BEATMAPS_BATCH_SIZE) {
        throwIfAborted(deps.signal);
        const batch = missing.slice(i, i + BEATMAPS_BATCH_SIZE);
        for (const id of batch) {
            const setId = setIdByBeatmapId.get(id);
            if (setId) attemptedSetIds.add(setId);
        }
        const byId = await fetchBeatmapBatchChunk(batch, deps, 'Unable to fetch beatmap owners.');
        const batchMap = parseOwnersBatch(batch, byId);
        for (const [id, list] of batchMap) cached.set(id, list);
        const batchDates = extractRankedDatesFromBatch(byId.values());
        for (const [setId, rankedDate] of batchDates) rankedDates.set(setId, rankedDate);
        await Promise.all([
            deps.cacheRepo.putBeatmapOwners(batchMap),
            deps.cacheRepo.putBeatmapsetRankedDates(batchDates)
        ]);
    }
    const applied = applyOwnersAndDates(scores, cached, rankedDates);
    return {
        total: ids.length,
        attemptedSetIds,
        rankedDateSetIds: applied.rankedDateSetIds,
        scores: applied.scores
    };
}

export async function resolveMissingRankedDatesByBatch(opts: {
    scores: DomainScoreInput[];
    missingSetIds: number[];
    skipSetIds?: ReadonlySet<number>;
    deps: BeatmapBatchDeps;
    onBatchResolved?: (count: number) => void;
}): Promise<Map<number, string | null>> {
    const resolved = new Map<number, string | null>();
    const missingSet = new Set(opts.missingSetIds.filter((id) => !opts.skipSetIds?.has(id)));
    if (!missingSet.size) return resolved;

    const repBeatmapBySet = new Map<number, number>();
    for (const score of opts.scores) {
        const setId = score.beatmapset?.id ?? score.beatmap?.beatmapset_id;
        const beatmapId = score.beatmap?.id ?? score.beatmap_id;
        if (
            isPositiveInt(setId) &&
            isPositiveInt(beatmapId) &&
            missingSet.has(setId) &&
            !repBeatmapBySet.has(setId)
        ) {
            repBeatmapBySet.set(setId, beatmapId);
        }
    }

    const repBeatmapIds = [...repBeatmapBySet.values()];
    for (let i = 0; i < repBeatmapIds.length; i += BEATMAPS_BATCH_SIZE) {
        throwIfAborted(opts.deps.signal);
        const batch = repBeatmapIds.slice(i, i + BEATMAPS_BATCH_SIZE);
        const byId = await fetchBeatmapBatchChunk(
            batch,
            opts.deps,
            'Unable to fetch beatmapset metadata.'
        );
        const batchDates = new Map<number, string | null>();
        for (const [setId, rankedDate] of extractRankedDatesFromBatch(byId.values())) {
            if (missingSet.has(setId)) {
                batchDates.set(setId, rankedDate);
                resolved.set(setId, rankedDate);
            }
        }
        if (batchDates.size) {
            await opts.deps.cacheRepo.putBeatmapsetRankedDates(batchDates);
            opts.onBatchResolved?.(batchDates.size);
        }
    }
    return resolved;
}
