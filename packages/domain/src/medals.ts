import type { RarestMedal } from '@osu-wrapped/contracts';
import { inUtcYear, isFiniteNumber, isPositiveInt, tryParseUrl } from './runtime-helpers.js';
import type { DomainUserAchievementInput } from './types.js';

export interface OsekaiMedalRow {
    MedalID?: unknown;
    Name?: unknown;
    Description?: unknown;
    Rarity?: unknown;
    Link?: unknown;
}

export interface RarestMedalResult {
    rarestMedal: RarestMedal | null;
    rarestMedalStatus: 'available' | 'partial' | 'none' | 'unavailable';
}

const VALID_MEDAL_PATH_RE = /^\/medals\/web\/[a-zA-Z0-9_-]+(?:@2x)?\.png$/;

function parseOsekaiRarity(raw: unknown): number {
    if (typeof raw === 'number') {
        return raw;
    }
    if (typeof raw === 'string' && raw.trim()) {
        return Number(raw);
    }
    return NaN;
}

function parseOsekaiMedal(row: OsekaiMedalRow): Omit<RarestMedal, 'earnedAt'> | null {
    const id = Number(row.MedalID);
    const rarity = parseOsekaiRarity(row.Rarity);
    const url = typeof row.Link === 'string' ? tryParseUrl(row.Link) : null;
    if (
        !url ||
        url.origin !== 'https://assets.ppy.sh' ||
        url.username ||
        url.password ||
        !VALID_MEDAL_PATH_RE.test(url.pathname)
    ) {
        return null;
    }
    if (
        !isPositiveInt(id) ||
        !isFiniteNumber(rarity) ||
        rarity < 0 ||
        rarity > 100 ||
        typeof row.Name !== 'string' ||
        row.Name.length > 200
    ) {
        return null;
    }
    return {
        id,
        name: row.Name,
        description: typeof row.Description === 'string' ? row.Description.slice(0, 500) : '',
        image: url.origin + url.pathname,
        rarityPercent: rarity,
        url: 'https://osekai.net/medals/?medal=' + id
    };
}

/** Select the rarest medal earned within the given UTC year from Osekai metadata. */
export function selectRarestMedal(
    achievements: ReadonlyArray<DomainUserAchievementInput> | null | undefined,
    rows: ReadonlyArray<OsekaiMedalRow>,
    year = 2026
): RarestMedalResult {
    if (!Array.isArray(achievements)) {
        return { rarestMedal: null, rarestMedalStatus: 'unavailable' };
    }
    const earned = achievements.filter((a) => inUtcYear(a.achieved_at, year));
    if (!earned.length) {
        return { rarestMedal: null, rarestMedalStatus: 'none' };
    }

    const medals = new Map<number, Omit<RarestMedal, 'earnedAt'>>();
    for (const row of rows) {
        const parsed = parseOsekaiMedal(row);
        if (parsed) {
            medals.set(parsed.id, parsed);
        }
    }

    let best: RarestMedal | null = null;
    let matched = 0;
    for (const item of earned) {
        const medal = medals.get(Number(item.achievement_id));
        if (!medal) {
            continue;
        }
        matched++;
        const isBetter =
            !best ||
            medal.rarityPercent < best.rarityPercent ||
            (medal.rarityPercent === best.rarityPercent && medal.id < best.id);
        if (isBetter) {
            best = { ...medal, earnedAt: item.achieved_at as string };
        }
    }

    if (!best) {
        return { rarestMedal: null, rarestMedalStatus: 'unavailable' };
    }
    return {
        rarestMedal: best,
        rarestMedalStatus: matched === earned.length ? 'available' : 'partial'
    };
}

/** Format medal rarity percentage truncated to two decimal places. */
export function rarityText(value: number | null | undefined): string {
    return isFiniteNumber(value)
        ? new Intl.NumberFormat('en-US', {
              maximumFractionDigits: 2,
              roundingMode: 'trunc'
          }).format(value) + '%'
        : 'Unavailable';
}

/** Convert a validated osu! medal asset URL to the local API proxy path. */
export function medalImageUrl(medal: { image?: string | null } | null | undefined): string {
    const url = typeof medal?.image === 'string' ? tryParseUrl(medal.image) : null;
    if (url && url.origin === 'https://assets.ppy.sh' && VALID_MEDAL_PATH_RE.test(url.pathname)) {
        return '/api/medal-image?file=' + encodeURIComponent(url.pathname.split('/').pop() || '');
    }
    return '';
}
