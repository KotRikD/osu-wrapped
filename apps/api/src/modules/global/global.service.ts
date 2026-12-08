import {
    BadRequestException,
    Inject,
    Injectable,
    Logger,
    ServiceUnavailableException
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import {
    GAME_MODES,
    type GameMode,
    GameModeSchema,
    type GlobalStatsResponse
} from '@osu-wrapped/contracts';
import { type DrizzleDb, type GlobalSnapshotKind, globalSnapshots } from '@osu-wrapped/db';
import {
    type DomainScoreInput,
    normalizeGlobalScores,
    parseOfficialScores
} from '@osu-wrapped/domain';
import { DRIZZLE_DB } from '../../common/drizzle/drizzle.module.js';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import { REDIS_CACHE_CLIENT } from '../../common/redis/redis.module.js';
import { readBoundedBytes } from '../media/media-hardening.js';
import { ResilientRedisCache } from '../wrapped/wrapped.constants.js';
import {
    GLOBAL_HTML_MAX_BYTES,
    GLOBAL_HTML_TIMEOUT_MS,
    GLOBAL_MAX_PAGES,
    GLOBAL_TOP_CACHE_TTL_SEC,
    GLOBAL_TOP_FRESH_MS,
    type HydratedMappers,
    type HydratedPopular,
    buildGlobalCoverage,
    extractMappersFromPayload,
    extractPopularFromPayload,
    getPopularSeed,
    getRankedMappersSeed,
    globalTopCacheKey,
    hydrateTopPlaysFromSnapshot
} from './global-seed.helpers.js';

type SnapshotRow = typeof globalSnapshots.$inferSelect;

@Injectable()
export class GlobalService {
    private readonly logger = new Logger(GlobalService.name);
    private readonly cache: ResilientRedisCache;
    private readonly inFlightTop = new Map<GameMode, Promise<GlobalStatsResponse>>();

    constructor(
        @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
        @Inject(REDIS_CACHE_CLIENT) cacheRedis: Redis,
        @Inject(APP_CONFIG) private readonly config: AppConfig
    ) {
        this.cache = new ResilientRedisCache(cacheRedis, this.logger);
    }

    private assertValidMode(mode: GameMode): void {
        if (!GameModeSchema.safeParse(mode).success) {
            throw new BadRequestException('Invalid game mode');
        }
    }

    private async readYearSnapshots(year: number): Promise<SnapshotRow[]> {
        try {
            return await this.db
                .select()
                .from(globalSnapshots)
                .where(eq(globalSnapshots.year, year));
        } catch {
            return [];
        }
    }

    private resolveContextFromRows(
        rows: ReadonlyArray<SnapshotRow>,
        mode: GameMode
    ): { topRow: SnapshotRow | null; popular: HydratedPopular; mappers: HydratedMappers } {
        const topRow = rows.find((row) => row.kind === 'top_plays' && row.mode === mode) ?? null;
        const popularRow =
            rows.find((row) => row.kind === 'popular_mapsets' && row.mode === mode) ?? null;
        const mapperRow =
            rows.find((row) => row.kind === 'ranked_mappers' && row.mode === mode) ??
            rows.find((row) => row.kind === 'ranked_mappers' && row.mode === 'all') ??
            null;

        const popular =
            (popularRow
                ? extractPopularFromPayload(
                      popularRow.payload,
                      new Date(popularRow.updatedAt).toISOString()
                  )
                : null) ?? getPopularSeed(mode);

        const mappers =
            (mapperRow
                ? extractMappersFromPayload(
                      mapperRow.payload,
                      mode,
                      new Date(mapperRow.updatedAt).toISOString()
                  )
                : null) ?? getRankedMappersSeed(mode);

        return { topRow, popular, mappers };
    }

    private async fetchOfficialTopScores(mode: GameMode, year: number) {
        const rows: DomainScoreInput[] = [];
        let top = normalizeGlobalScores([], mode, year);
        for (let page = 1; page <= GLOBAL_MAX_PAGES; page++) {
            const url = `https://osu.ppy.sh/rankings/top-plays/${mode}?page=${page}`;
            const response = await fetch(url, {
                redirect: 'error',
                headers: { Accept: 'text/html' },
                signal: AbortSignal.timeout(GLOBAL_HTML_TIMEOUT_MS)
            });
            if (!response.ok) {
                await response.body?.cancel().catch(() => undefined);
                throw new Error(`Official leaderboard unavailable (${response.status})`);
            }
            const html = (
                await readBoundedBytes(response, GLOBAL_HTML_MAX_BYTES, 'Global rankings')
            ).toString('utf8');
            const scores = parseOfficialScores(html);
            rows.push(...scores);
            top = normalizeGlobalScores(rows, mode, year);
            if (top.length >= 25 || scores.length < 100) {
                break;
            }
        }
        return top;
    }

    async getGlobalStats(mode: GameMode = 'osu'): Promise<GlobalStatsResponse> {
        this.assertValidMode(mode);
        const year = this.config.wrappedYear;
        const cacheKey = globalTopCacheKey(year, mode);

        const cached = await this.cache.getJson<GlobalStatsResponse>(cacheKey);
        if (cached) {
            return cached;
        }

        const rows = await this.readYearSnapshots(year);
        const { topRow, popular, mappers } = this.resolveContextFromRows(rows, mode);
        const nowMs = Date.now();
        const topUpdatedMs = topRow ? new Date(topRow.updatedAt).getTime() : NaN;
        const ageMs = Number.isFinite(topUpdatedMs) ? nowMs - topUpdatedMs : Infinity;

        if (topRow && ageMs >= 0 && ageMs < GLOBAL_TOP_FRESH_MS) {
            const hydrated = hydrateTopPlaysFromSnapshot({
                payload: topRow.payload,
                updatedAt: new Date(topRow.updatedAt),
                year,
                mode,
                popular,
                mappers
            });
            if (hydrated) {
                const remainingSec = Math.max(1, Math.floor((GLOBAL_TOP_FRESH_MS - ageMs) / 1000));
                await this.cache.setJson(cacheKey, hydrated, remainingSec);
                return hydrated;
            }
        }

        try {
            return await this.refreshTopPlays(mode);
        } catch {
            if (topRow) {
                const stale = hydrateTopPlaysFromSnapshot({
                    payload: topRow.payload,
                    updatedAt: new Date(topRow.updatedAt),
                    year,
                    mode,
                    popular,
                    mappers,
                    stale: true
                });
                if (stale) {
                    return stale;
                }
            }
            throw new ServiceUnavailableException(
                'Global plays are temporarily unavailable. Your personal Wrapped is still available.'
            );
        }
    }

    async refreshTopPlays(mode: GameMode): Promise<GlobalStatsResponse> {
        this.assertValidMode(mode);
        const existing = this.inFlightTop.get(mode);
        if (existing) {
            return existing;
        }

        const task = this.executeTopPlaysRefresh(mode).finally(() => {
            if (this.inFlightTop.get(mode) === task) {
                this.inFlightTop.delete(mode);
            }
        });
        this.inFlightTop.set(mode, task);
        return task;
    }

    private async executeTopPlaysRefresh(mode: GameMode): Promise<GlobalStatsResponse> {
        const year = this.config.wrappedYear;
        const top = await this.fetchOfficialTopScores(mode, year);
        const rows = await this.readYearSnapshots(year);
        const { popular, mappers } = this.resolveContextFromRows(rows, mode);

        const response: GlobalStatsResponse = {
            year,
            mode,
            top,
            popularBeatmapsets: popular.popularBeatmapsets,
            ...(popular.popularUpdatedAt ? { popularUpdatedAt: popular.popularUpdatedAt } : {}),
            rankedGenres: mappers.rankedGenres,
            rankedMappers: mappers.rankedMappers,
            source: 'osu!',
            sourceUrl: `https://osu.ppy.sh/rankings/top-plays/${mode}`,
            updatedAt: new Date().toISOString(),
            coverage: buildGlobalCoverage(year)
        };

        await this.saveSnapshot('top_plays', year, mode, response);
        await this.cache.setJson(globalTopCacheKey(year, mode), response, GLOBAL_TOP_CACHE_TTL_SEC);
        return response;
    }

    async refreshAllTopPlays(): Promise<void> {
        const failures: string[] = [];
        for (const mode of GAME_MODES) {
            try {
                await this.refreshTopPlays(mode);
            } catch (err) {
                const msg = err instanceof Error ? err.message : 'UnknownError';
                failures.push(`${mode}: ${msg}`);
            }
        }
        if (failures.length > 0) {
            throw new Error(`Failed refreshing global top plays (${failures.join('; ')})`);
        }
    }

    async saveSnapshot(
        kind: GlobalSnapshotKind,
        year: number,
        mode: string,
        payload: unknown
    ): Promise<void> {
        const now = new Date();
        await this.db
            .insert(globalSnapshots)
            .values({ kind, year, mode, payload, updatedAt: now })
            .onConflictDoUpdate({
                target: [globalSnapshots.kind, globalSnapshots.year, globalSnapshots.mode],
                set: { payload, updatedAt: now }
            });

        if (kind === 'popular_mapsets' || kind === 'ranked_mappers') {
            const targetModes = mode === 'all' ? GAME_MODES : ([mode] as GameMode[]);
            await Promise.all(
                targetModes
                    .filter((m) => GameModeSchema.safeParse(m).success)
                    .map((m) => this.cache.del(globalTopCacheKey(year, m)))
            );
        }
    }
}
