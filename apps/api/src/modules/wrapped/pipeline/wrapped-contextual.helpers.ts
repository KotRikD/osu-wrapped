import { BadGatewayException, HttpException, NotFoundException } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import type {
    GameMode,
    MappingStats,
    PopularBeatmapset,
    RarestMedal,
    WrappedJobCheck,
    WrappedJobSseEvent,
    WrappedJobStage
} from '@osu-wrapped/contracts';
import { type DrizzleDb, globalSnapshots } from '@osu-wrapped/db';
import {
    type DomainBeatmapsetInput,
    type DomainUserAchievementInput,
    type OsekaiMedalRow,
    inYear,
    mappingCounts,
    selectRarestMedal
} from '@osu-wrapped/domain';
import type { OsuClientService } from '../../osu-api/osu-client.service.js';
import type { OsuCacheRepository } from '../cache/osu-cache.repository.js';
import { isPositiveInt, throwIfAborted } from '../wrapped.constants.js';
import { fetchOsekaiMedalsDirect } from './wrapped-enrichment.helpers.js';

const MAPPING_TYPES = ['ranked', 'loved', 'pending', 'graveyard'] as const;
const MAX_MAPPING_PAGES = 40;

export type MedalEnrichment = {
    rarestMedal: RarestMedal | null;
    rarestMedalStatus: 'available' | 'partial' | 'none' | 'unavailable';
    medalRarityUpdatedAt?: string;
};

export function buildUpstreamHttpError(status: number, fallbackMessage: string): Error {
    if (status === 404) return new NotFoundException(fallbackMessage);
    if (status === 429 || status === 503) {
        return new HttpException('osu! is busy. Please wait a minute and try again.', status);
    }
    return new BadGatewayException(fallbackMessage);
}

export function buildProgressEvent(opts: {
    jobId: string;
    stage: WrappedJobStage;
    message: string;
    checks: WrappedJobCheck[];
}): WrappedJobSseEvent {
    return {
        type: 'progress',
        jobId: opts.jobId,
        stage: opts.stage,
        message: opts.message,
        checks: opts.checks,
        position: 0
    };
}

export function extractPopularSnapshotList(payload: unknown): PopularBeatmapset[] | null {
    if (Array.isArray(payload)) return payload as PopularBeatmapset[];
    if (payload && typeof payload === 'object') {
        const list = (payload as { popularBeatmapsets?: unknown }).popularBeatmapsets;
        if (Array.isArray(list)) return list as PopularBeatmapset[];
    }
    return null;
}

export async function fetchPopularBeatmapsetsSnapshot(
    db: DrizzleDb,
    year: number,
    mode: GameMode
): Promise<PopularBeatmapset[] | null> {
    try {
        const rows = await db
            .select()
            .from(globalSnapshots)
            .where(
                and(
                    eq(globalSnapshots.kind, 'popular_mapsets'),
                    eq(globalSnapshots.year, year),
                    eq(globalSnapshots.mode, mode)
                )
            )
            .limit(1);
        return rows[0] ? extractPopularSnapshotList(rows[0].payload) : null;
    } catch {
        return null;
    }
}

function extractOsekaiRows(payload: unknown): OsekaiMedalRow[] | null {
    if (Array.isArray(payload)) return payload as OsekaiMedalRow[];
    if (payload && typeof payload === 'object') {
        const rows = (payload as { rows?: unknown }).rows;
        if (Array.isArray(rows)) return rows as OsekaiMedalRow[];
    }
    return null;
}

export async function resolveOsekaiMedals(opts: {
    db: DrizzleDb;
    cacheRepo: OsuCacheRepository;
    achievements: ReadonlyArray<DomainUserAchievementInput> | null | undefined;
    year: number;
    signal?: AbortSignal;
}): Promise<MedalEnrichment> {
    const { db, cacheRepo, achievements, year, signal } = opts;
    if (!Array.isArray(achievements) || !achievements.some((a) => inYear(a.achieved_at, year))) {
        return selectRarestMedal(achievements, [], year);
    }

    try {
        const snapshotRows = await db
            .select()
            .from(globalSnapshots)
            .where(eq(globalSnapshots.kind, 'osekai_medals'))
            .orderBy(desc(globalSnapshots.updatedAt))
            .limit(1);
        const snap = snapshotRows[0];
        const snapRows = snap ? extractOsekaiRows(snap.payload) : null;
        if (snap && snapRows?.length) {
            return {
                ...selectRarestMedal(achievements, snapRows, year),
                medalRarityUpdatedAt: new Date(snap.updatedAt).toISOString()
            };
        }
    } catch {
        // Fall through to Redis / direct fetch if snapshot lookup fails
    }

    try {
        const cached = await cacheRepo.getOsekaiMedals();
        if (cached?.rows.length) {
            return {
                ...selectRarestMedal(achievements, cached.rows, year),
                medalRarityUpdatedAt: cached.updatedAt
            };
        }
        const directRows = await fetchOsekaiMedalsDirect(signal);
        const updatedAt = new Date().toISOString();
        await cacheRepo.putOsekaiMedals(directRows, updatedAt);
        return {
            ...selectRarestMedal(achievements, directRows, year),
            medalRarityUpdatedAt: updatedAt
        };
    } catch (err) {
        if (signal?.aborted) throw err;
        return { rarestMedal: null, rarestMedalStatus: 'unavailable' };
    }
}

async function fetchMappingTypePages(opts: {
    userId: number;
    type: (typeof MAPPING_TYPES)[number];
    osuClient: OsuClientService;
    onPageChecked: () => void;
    signal?: AbortSignal;
}): Promise<DomainBeatmapsetInput[]> {
    const rows: DomainBeatmapsetInput[] = [];
    const seenSignatures = new Set<string>();
    for (let page = 0; page < MAX_MAPPING_PAGES; page++) {
        throwIfAborted(opts.signal);
        const path = `/users/${opts.userId}/beatmapsets/${opts.type}?limit=100&offset=${page * 100}`;
        const res = await opts.osuClient.fetchJson<DomainBeatmapsetInput[]>(path, {
            lane: 'player',
            signal: opts.signal
        });
        if (res.status < 200 || res.status >= 300 || !Array.isArray(res.data)) {
            throw buildUpstreamHttpError(res.status, 'Mapping catalogue unavailable');
        }
        opts.onPageChecked();
        const chunk = res.data;
        const signature = chunk.map((r) => r.id).join(',');
        if (chunk.length && seenSignatures.has(signature)) {
            throw new Error('Repeated mapping page');
        }
        seenSignatures.add(signature);
        rows.push(...chunk);
        if (chunk.length < 100) return rows;
    }
    throw new Error('Incomplete mapping catalogue');
}

function isKnownEmptyMappingType(
    type: (typeof MAPPING_TYPES)[number],
    userProfile?: Record<string, unknown>
): boolean {
    if (!userProfile) return false;
    if (type === 'ranked') {
        const ranked = userProfile['ranked_beatmapset_count'];
        const approved = userProfile['ranked_and_approved_beatmapset_count'];
        if (typeof approved === 'number' && approved > 0) return false;
        return ranked === 0;
    }
    return userProfile[`${type}_beatmapset_count`] === 0;
}

export async function fetchMappingCatalogue(opts: {
    userId: number;
    year: number;
    fresh: boolean;
    osuClient: OsuClientService;
    cacheRepo: OsuCacheRepository;
    userProfile?: Record<string, unknown>;
    signal?: AbortSignal;
}): Promise<{ stats: MappingStats; checkedPages: number }> {
    const { userId, year, fresh, osuClient, cacheRepo, userProfile, signal } = opts;
    if (!isPositiveInt(userId)) {
        return { stats: { status: 'unavailable', checkedPages: 0 }, checkedPages: 0 };
    }
    if (!fresh) {
        const cached = await cacheRepo.getUserMapping(userId);
        if (cached?.status === 'ready') {
            return { stats: cached, checkedPages: 0 };
        }
    }
    const activeTypes = MAPPING_TYPES.filter((type) => !isKnownEmptyMappingType(type, userProfile));
    let checkedPages = 0;
    try {
        const groups = await Promise.all(
            activeTypes.map((type) =>
                fetchMappingTypePages({
                    userId,
                    type,
                    osuClient,
                    onPageChecked: () => {
                        checkedPages++;
                    },
                    signal
                })
            )
        );
        const stats: MappingStats = {
            ...mappingCounts(groups.flat(), userId, year),
            updatedAt: new Date().toISOString()
        };
        await cacheRepo.putUserMapping(userId, stats);
        return { stats, checkedPages };
    } catch (err) {
        if (signal?.aborted) throw err;
        return { stats: { status: 'unavailable', checkedPages }, checkedPages };
    }
}
