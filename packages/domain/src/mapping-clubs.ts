import type { MappingStats } from '@osu-wrapped/contracts';

export const MAPPING_CLUB_RULES_VERSION = 'mapping-2026-v1' as const;

export type ReadyMappingStats = Extract<MappingStats, { status: 'ready' }>;

export interface MappingClubDefinition {
    readonly id: 'soundtrack' | 'ranked' | 'breakthrough' | 'factory' | 'gems' | 'draft';
    readonly name: string;
    readonly motto: string;
    readonly rule: string;
    readonly color: string;
    readonly symbol: string;
    matches(mapping: ReadyMappingStats): boolean;
}

export const MAPPING_CLUBS: readonly MappingClubDefinition[] = [
    {
        id: 'soundtrack',
        name: 'Crowd Pleasers',
        motto: 'Someone’s favorite started in your editor.',
        rule: 'At least 100,000 combined all-time plays on your 2026 submissions.',
        color: '#ffd46b',
        symbol: '♫',
        matches: (m) => Number.isSafeInteger(m.totalPlays) && (m.totalPlays as number) >= 100000
    },
    {
        id: 'ranked',
        name: 'Ranked & Recognized',
        motto: 'Your patterns earned their place.',
        rule: 'At least 3 of your 2026 submissions are currently ranked.',
        color: '#b7e58b',
        symbol: '★',
        matches: (m) => m.ranked >= 3
    },
    {
        id: 'breakthrough',
        name: 'Ranked Debut',
        motto: 'Your ideas made the ranked list.',
        rule: 'At least 1 of your 2026 submissions is currently ranked. Earlier ranked mapsets do not affect eligibility.',
        color: '#c4a3ff',
        symbol: '◇',
        matches: (m) => m.ranked >= 1
    },
    {
        id: 'factory',
        name: 'Pattern Factory',
        motto: 'The editor barely had time to close.',
        rule: 'At least 10 mapsets first submitted in 2026.',
        color: '#ffad76',
        symbol: '▦',
        matches: (m) => m.created >= 10
    },
    {
        id: 'gems',
        name: 'Hidden Gems',
        motto: 'Great patterns don’t always make the spotlight.',
        rule: 'At least 5 mapsets first submitted in 2026, with none currently ranked.',
        color: '#67ded0',
        symbol: '◆',
        matches: (m) => m.created >= 5 && m.ranked === 0
    },
    {
        id: 'draft',
        name: 'First Draft Society',
        motto: 'Every mapper starts with one idea.',
        rule: 'At least 1 mapset first submitted in 2026. This need not be your first-ever mapset.',
        color: '#8edcff',
        symbol: '✎',
        matches: (m) => m.created >= 1
    }
];

const MAPPING_ICON_PATHS: Record<MappingClubDefinition['id'], string> = {
    ranked: 'M12 3L14.8 8.7L21 9.6L16.5 14L17.6 20.2L12 17.3L6.4 20.2L7.5 14L3 9.6L9.2 8.7Z',
    soundtrack:
        'M10 10A2 2 0 1 0 14 10A2 2 0 1 0 10 10M9 21V16L5 11M15 21V16L19 11M9 16Q12 13 15 16M3 8A1.5 1.5 0 1 0 6 8A1.5 1.5 0 1 0 3 8M18 8A1.5 1.5 0 1 0 21 8A1.5 1.5 0 1 0 18 8M4 20V14L2 11M20 20V14L22 11M12 3V5M7 3L8 5M17 3L16 5',
    breakthrough: 'M6 9A6 6 0 1 0 18 9A6 6 0 1 0 6 9M9 9L11 11L15 7M8 14L6 21L12 18L18 21L16 14',
    factory: 'M4 20V10L10 6V10L16 6V20ZM16 10H20V20H4M7 14H8M11 14H12M7 17H8M11 17H12',
    gems: 'M7 4H17L21 10L12 21L3 10ZM3 10H21M7 4L9 10L12 21L15 10L17 4',
    draft: 'M5 15L16 4L20 8L9 19L4 20ZM14 6L18 10M5 15L9 19'
};

const MAPPING_ICON_Y_OFFSETS: Partial<Record<MappingClubDefinition['id'], number>> = {
    ranked: 0.4,
    factory: -1
};

/** Return centered 24x24 vector icon path and alignment offset for a mapping club. */
export function mappingClubArtwork(id: string): { path: string; x: number; y: number } {
    const knownId = id as MappingClubDefinition['id'];
    return {
        path: MAPPING_ICON_PATHS[knownId] || MAPPING_ICON_PATHS.draft,
        x: 0,
        y: MAPPING_ICON_Y_OFFSETS[knownId] ?? 0
    };
}

/** Return all mapping clubs satisfied by the given mapping summary. */
export function mappingClubMatches(
    mapping: MappingStats | null | undefined
): MappingClubDefinition[] {
    if (
        mapping?.status !== 'ready' ||
        !Number.isSafeInteger(mapping.created) ||
        mapping.created < 1
    ) {
        return [];
    }
    return MAPPING_CLUBS.filter((club) => club.matches(mapping));
}

/** Return the highest-priority qualifying mapping club or null. */
export function assignMappingClub(
    mapping: MappingStats | null | undefined
): MappingClubDefinition | null {
    return mappingClubMatches(mapping)[0] || null;
}
