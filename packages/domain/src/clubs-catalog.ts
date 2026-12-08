export const CLUB_RULES_VERSION = '2026-v29' as const;

export interface ClubDefinition {
    readonly name: string;
    readonly motto: string;
    readonly icon: string;
}

export const CLUBS = {
    overdrive: {
        name: 'Overdrive',
        motto: 'The song wasn’t fast enough.',
        icon: 'M31 36L49 50L31 64ZM51 36L69 50L51 64Z'
    },
    slowtempo: {
        name: 'Easy Tempo',
        motto: 'Good music deserves a little more time.',
        icon: 'M49 36L31 50L49 64ZM69 36L51 50L69 64Z'
    },
    precision: {
        name: 'Precision Society',
        motto: 'Every hit has to count.',
        icon: 'M50 20V34M50 66V80M20 50H34M66 50H80M35 50A15 15 0 1 0 65 50A15 15 0 1 0 35 50'
    },
    hardmode: {
        name: 'Hardrock Headquarters',
        motto: 'Comfort zones are overrated.',
        icon: 'M35 47V25Q35 19 40 19Q45 19 45 25V45Q45 39 50 39Q55 39 55 45Q55 39 60 39Q65 39 65 45V25Q65 19 70 19Q75 19 75 25V59Q75 79 56 81Q42 81 36 69L26 52Q23 46 28 43Q32 41 35 47L43 59M45 45V54Q45 60 50 60Q55 60 55 54V45M55 54Q55 60 60 60Q65 60 65 54V45'
    },
    afterdark: {
        name: 'Afterdark',
        motto: 'You know the notes before they disappear.',
        icon: 'M65 25A30 30 0 1 0 75 68A31 31 0 0 1 65 25Z'
    },
    loyalist: {
        name: 'Mapper Loyalists',
        motto: 'You know who makes your favorite patterns.',
        icon: 'M23 63V55C23 41 32 31 44 30M56 30C68 31 77 41 77 55V63M44 48V29Q50 26 56 29V48M33 52V62M67 52V62M20 63H80Q83 63 83 67V70H17V67Q17 63 20 63Z'
    },
    artistloyalist: {
        name: 'Artist Loyalists',
        motto: 'You know who makes your favorite songs.',
        icon: 'M43 66V30L72 24V59M43 38L72 32M43 66C43 76 25 79 25 69C25 60 43 57 43 66ZM72 59C72 69 54 72 54 62C54 53 72 50 72 59Z'
    },
    onemap: {
        name: 'One-Map Wonders',
        motto: 'Different difficulties. Same obsession.',
        icon: 'M20 31L40 23L60 31L80 23V69L60 77L40 69L20 77ZM40 23V69M60 31V77M27 48L33 44M47 47L53 51M67 53L73 47'
    },
    shortmaps: {
        name: 'Short & Sweet',
        motto: 'Straight to the good part.',
        icon: 'M39 22H61M50 22V30M68 31L74 25M27 55A23 23 0 1 0 73 55A23 23 0 1 0 27 55M50 41V55L60 61'
    },
    longmaps: {
        name: 'Long Haul Club',
        motto: 'You’re here for the whole song.',
        icon: 'M28 22H72M28 78H72M33 22V31C33 41 43 44 50 50C57 56 67 59 67 69V78M67 22V31C67 41 57 44 50 50C43 56 33 59 33 69V78M40 32H60L50 42ZM40 70L50 60L60 70Z'
    },
    wanderer: {
        name: 'The Wanderers',
        motto: 'Your next favorite could be anywhere.',
        icon: 'M62 35L54 56L34 66L43 45ZM50 20V26M50 74V80M20 50H26M74 50H80'
    },
    nomod: {
        name: 'No Mod, No Problem',
        motto: 'Just you and the beatmap.',
        icon: 'M29 50A21 21 0 1 0 71 50A21 21 0 1 0 29 50M40 51L47 58L62 42'
    },
    replay: {
        name: 'Replay Society',
        motto: 'Your plays deserve another look.',
        icon: 'M22 50Q50 18 78 50Q50 82 22 50ZM43 38L62 50L43 62Z'
    },
    repeat: {
        name: 'The Repeat Offenders',
        motto: 'One more try became a lifestyle.',
        icon: 'M72 40A24 24 0 0 0 30 32L23 41M23 25V41H39M28 60A24 24 0 0 0 70 68L77 59M61 59H77V75'
    },
    easy: {
        name: 'EZ Does It',
        motto: 'Smaller score. Bigger mind games.',
        icon: 'M28 34H72L42 66H72M28 50H58'
    },
    closeenough: {
        name: 'Close Enough Club',
        motto: 'Not every hit was perfect. The story still counts.',
        icon: 'M22 50A28 28 0 1 0 78 50A28 28 0 1 0 22 50M34 50A16 16 0 1 0 66 50A16 16 0 1 0 34 50M47 50A3 3 0 1 0 53 50A3 3 0 1 0 47 50M58 34L68 44M58 44L68 34'
    },
    choke: {
        name: 'Choke Artists',
        motto: 'One note away. Every time.',
        icon: 'M47 30C35 13 15 25 20 43C24 57 39 69 50 78C61 69 76 57 80 43C85 25 65 13 53 30M51 32L45 43L55 49L46 62L50 78'
    },
    oneshot: {
        name: 'One Shot Society',
        motto: 'One miss. Back to the beginning.',
        icon: 'M30 50A20 20 0 1 0 70 50A20 20 0 1 0 30 50M50 23V35M50 65V77M23 50H35M65 50H77M43 50L49 56L60 43'
    },
    safetynet: {
        name: 'Safety Net Society',
        motto: 'A little backup. Another chance to play.',
        icon: 'M50 22L73 31V49Q73 67 50 78Q27 67 27 49V31ZM38 49L47 58L63 40'
    },
    quality: {
        name: 'Quality Over Quantity',
        motto: 'A few plays. A lasting impression.',
        icon: 'M50 22L58 40L78 43L63 57L67 78L50 68L33 78L37 57L22 43L42 40ZM40 50L48 58L61 43'
    },
    timecapsule: {
        name: 'Time Capsule',
        motto: 'Great patterns never get old.',
        icon: 'M29 27H71M29 73H71M34 27Q34 42 50 50Q66 58 66 73M66 27Q66 42 50 50Q34 58 34 73'
    },
    class2026: {
        name: 'Class of 2026',
        motto: 'Freshly ranked. Already unforgettable.',
        icon: 'M18 40L50 25L82 40L50 55ZM30 46V64Q50 79 70 64V46M82 40V64M78 72L82 62L86 72Z'
    },
    crowdfavorites: {
        name: 'Crowd Favorites',
        motto: 'The community hits different. You agree.',
        icon: 'M50 35L39 24C30 14 41 8 50 18C59 8 70 14 61 24ZM42 51A8 8 0 1 0 58 51A8 8 0 1 0 42 51M36 79V74C36 59 64 59 64 74V79ZM23 55A6 6 0 1 0 35 55A6 6 0 1 0 23 55M65 55A6 6 0 1 0 77 55A6 6 0 1 0 65 55M29 79H18V74Q18 64 29 64M71 79H82V74Q82 64 71 64'
    },
    stable: {
        name: 'Stable Loyalists',
        motto: 'A classic client. Your kind of rhythm.',
        icon: 'M27 35H73V65H27ZM38 44H62M38 54H54M39 74H61M50 65V74'
    },
    lazer: {
        name: 'Lazer Pioneers',
        motto: 'The next chapter is already yours.',
        icon: 'M50 20V80M20 50H80M29 29L71 71M29 71L71 29'
    },
    moddedonly: {
        name: 'Modded Only',
        motto: 'Vanilla was never on the menu.',
        icon: 'M42 22H58V42H78V58H58V78H42V58H22V42H42Z'
    },
    allrounder: {
        name: 'All-Rounder',
        motto: 'A little of everything. A style all your own.',
        icon: 'M50 22.5L58 41.5L79 42.5L63 55.5L69 77.5L50 65.5L31 77.5L37 55.5L21 42.5L42 41.5Z'
    }
} as const satisfies Record<string, ClubDefinition>;

export type ClubId = keyof typeof CLUBS;

/** Deterministic assignment tie-break order matching CLUBS definition order. */
export const CLUB_ORDER: readonly ClubId[] = Object.keys(CLUBS) as ClubId[];

/** Display order in the playstyle legend (by strength range, with All-Rounder last). */
export const CLUB_LEGEND_ORDER: readonly ClubId[] = [
    'timecapsule',
    'class2026',
    'crowdfavorites',
    'choke',
    'precision',
    'closeenough',
    'wanderer',
    'loyalist',
    'artistloyalist',
    'onemap',
    'shortmaps',
    'longmaps',
    'repeat',
    'quality',
    'replay',
    'stable',
    'lazer',
    'moddedonly',
    'overdrive',
    'slowtempo',
    'hardmode',
    'afterdark',
    'nomod',
    'easy',
    'safetynet',
    'oneshot',
    'allrounder'
];

export const CLUB_COLORS: Record<ClubId, string> = {
    slowtempo: '#9cc9ea',
    overdrive: '#ff9a66',
    precision: '#8edcff',
    hardmode: '#ff777f',
    afterdark: '#bd9aff',
    loyalist: '#b7e58b',
    artistloyalist: '#a6b8f5',
    onemap: '#c9a5e8',
    shortmaps: '#f3a98c',
    longmaps: '#8bc9c1',
    wanderer: '#71dfcb',
    nomod: '#ffd46b',
    moddedonly: '#a8d4f0',
    replay: '#ffffff',
    repeat: '#f6ac69',
    allrounder: '#fa82b5',
    easy: '#87d89a',
    closeenough: '#f2bf78',
    safetynet: '#9db7ff',
    oneshot: '#d4e579',
    choke: '#e8a6b2',
    quality: '#f5d88a',
    timecapsule: '#dcb995',
    class2026: '#83e5cf',
    crowdfavorites: '#e0a0ef',
    stable: '#e9c38a',
    lazer: '#ff95c8'
};

export const CLUB_SIGNALS: Record<ClubId, string> = {
    slowtempo: 'HT or DC on at least 40% of selected scores.',
    choke: 'At least 30% of selected scores are passes with exactly one miss, or osu!standard passes with no misses and exactly one reported slider combo-break event.',
    oneshot: 'SD, PF or AC on at least 40% of selected scores.',
    stable: '100% of selected scores are confirmed osu!stable scores.',
    lazer: '100% of selected scores are confirmed osu!lazer scores.',
    timecapsule: 'At least 60% of selected scores are on mapsets ranked in 2016 or earlier.',
    class2026: 'At least 60% of selected scores are on mapsets ranked in 2026.',
    crowdfavorites:
        'At least 40% of selected scores are on this mode’s 25 most-played mapsets ranked in 2026, spanning at least two distinct mapsets.',
    quality:
        '1-99 recorded plays across available 2026 monthly profile counts (all modes). Unavailable or zero history does not qualify.',
    easy: 'EZ on at least 40% of selected scores.',
    closeenough:
        'At least 50% of selected scores are valid passes, averaging below 90% accuracy in osu!, taiko, or mania, or below 95% in catch.',
    safetynet: 'SO or NF on at least 50% of selected scores (NF only outside osu!).',
    overdrive: 'DT or NC on at least 40% of selected scores.',
    hardmode: 'HR on at least 40% of selected scores. This club does not apply to mania.',
    afterdark: 'HD or FL (also FI or CO in osu!mania) on at least 50% of selected scores.',
    moddedonly: 'Every selected score uses at least one gameplay mod, with zero No Mod scores.',
    nomod: 'No Mod on at least 60% of selected scores.',
    precision:
        'Average accuracy of at least 99% in osu! or taiko, 99.5% in catch, or 98% in mania, with valid passed scores covering at least 50% of selected scores.',
    replay: 'At least 500 recorded views of your replays by others in available 2026 monthly profile history (all modes).',
    repeat: 'At least 10,000 recorded 2026 plays across available monthly profile counts (all modes).',
    loyalist:
        'At least 25% of selected scores credit one difficulty mapper, across at least two distinct mapsets. Includes guest mappers and collaborators; falls back to the mapset host when credits are unavailable.',
    shortmaps:
        'At least 60% of selected scores are on maps 1:30 or shorter. Uses mod-adjusted total map length, including breaks.',
    longmaps:
        'At least 60% of selected scores are on maps 3:30 or longer. Uses mod-adjusted total map length, including breaks.',
    onemap: 'At least 25% of selected scores come from one mapset, spanning at least two distinct beatmap difficulties.',
    artistloyalist:
        'At least 25% of selected scores feature one song artist, across at least two distinct mapsets. Artist credits are matched as listed on the mapsets.',
    wanderer:
        'At least 10 unique difficulty mappers and 10 artists; each unique count must be at least half your selected score count. Includes guest mappers and collaborators, with mapset-host fallback.',
    allrounder:
        'Selected scores span at least three mod combinations, five mapper hosts, and five artists, with every mod family below 40%; also the fallback if no specialist signal qualifies.'
};
