import type { ClubCommunityStats, GameMode } from '@osu-wrapped/contracts';
import { GAME_MODES } from '@osu-wrapped/contracts';
import { MAPPING_CLUBS } from '@osu-wrapped/domain';

export const COMMUNITY_MINIMUM = 1;
export const CACHE_TTL_SECONDS = 60;
export const MIN_SECRET_LENGTH = 32;
export const ONE_DAY_MS = 24 * 60 * 60 * 1000;
export const MAPPING_CLUB_IDS: readonly string[] = MAPPING_CLUBS.map((club) => club.id);

export const isPositiveInt = (v: unknown): v is number =>
    typeof v === 'number' && Number.isSafeInteger(v) && v > 0;

export const isValidMode = (m: unknown): m is GameMode =>
    typeof m === 'string' && (GAME_MODES as readonly string[]).includes(m);

export function formatSafeDbError(err: unknown): string {
    const code = (err as { code?: unknown } | null)?.code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) {
        return `PostgreSQL code ${code}`;
    }
    return err instanceof Error ? err.name : 'UnknownError';
}

export interface StatsMeta {
    orderedIds: readonly string[];
    year: number;
    mode: GameMode | 'all';
    rulesVersion: string;
}

export function aggregateClubStats(
    rows: Array<{ clubId: string; count: number }>,
    meta: StatsMeta
): ClubCommunityStats {
    const allowed = new Set(meta.orderedIds);
    const counts = new Map<string, number>();
    let total = 0;
    for (const row of rows) {
        const count = Number(row.count);
        if (allowed.has(row.clubId) && Number.isSafeInteger(count) && count >= 0) {
            counts.set(row.clubId, count);
            total += count;
        }
    }
    if (total < COMMUNITY_MINIMUM) {
        return { status: 'collecting', minimum: COMMUNITY_MINIMUM };
    }
    return {
        status: 'ready',
        total,
        year: meta.year,
        mode: meta.mode,
        rulesVersion: meta.rulesVersion,
        updatedAt: new Date().toISOString(),
        clubs: meta.orderedIds.map((id) => {
            const count = counts.get(id) ?? 0;
            return { id, count, percentage: (count / total) * 100 };
        })
    };
}
