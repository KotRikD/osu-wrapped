import { z } from 'zod';
import { GameModeSchema } from './modes.js';
import {
    BeatmapAveragesSchema,
    ClubAssignmentSchema,
    ClubCommunityStatsSchema,
    ComboScoreSummarySchema,
    FavoriteModSchema,
    ModRankingRowSchema,
    MonthActivitySchema,
    SelectedBeatmapEntrySchema,
    SkillsetSummarySchema,
    UniqueCountsSchema,
    WrappedUserSchema
} from './review-parts.js';

export * from './review-parts.js';

const posInt = z.number().int().positive();
const nonNegInt = z.number().int().nonnegative();

export const TopScoreEntrySchema = z.object({
    id: z.union([z.number(), z.string()]),
    bpm: z.number().nullable(),
    replayAvailable: z.boolean(),
    beatmapId: posInt.nullish(),
    previewUrl: z.string().nullish(),
    title: z.string(),
    artist: z.string(),
    creator: z.string(),
    version: z.string(),
    pp: z.number(),
    accuracy: z.number(),
    combo: nonNegInt.nullable(),
    fullCombo: z.boolean(),
    rank: z.string(),
    date: z.string(),
    mods: z.string(),
    cover: z.string().nullish()
});
export type TopScoreEntry = z.infer<typeof TopScoreEntrySchema>;

export const MapperCreditSummarySchema = z.object({
    name: z.string(),
    userId: posInt.nullable(),
    count: posInt
});
export type MapperCreditSummary = z.infer<typeof MapperCreditSummarySchema>;

export const ArtistSummarySchema = z.object({
    name: z.string(),
    count: posInt,
    previewUrl: z.string().nullish(),
    cover: z.string().nullish(),
    demoImage: z.string().nullish()
});
export type ArtistSummary = z.infer<typeof ArtistSummarySchema>;

export const FavoriteScoreMapsSchema = z.object({
    mappers: z.array(z.array(SelectedBeatmapEntrySchema)),
    artists: z.array(z.array(SelectedBeatmapEntrySchema))
});
export type FavoriteScoreMaps = z.infer<typeof FavoriteScoreMapsSchema>;

export const RarestMedalSchema = z.object({
    id: posInt,
    name: z.string(),
    description: z.string().optional(),
    image: z.string(),
    rarityPercent: z.number().min(0).max(100),
    url: z.string().optional(),
    raritySnapshot: z.string().optional(),
    earnedAt: z.string()
});
export type RarestMedal = z.infer<typeof RarestMedalSchema>;

export const MappingMostPopularSchema = z.object({
    id: posInt,
    title: z.string(),
    artist: z.string(),
    status: z.string().optional(),
    creator: z.string().optional(),
    cover: z.string().nullable(),
    plays: nonNegInt,
    previewUrl: z.string().nullable()
});
export type MappingMostPopular = z.infer<typeof MappingMostPopularSchema>;

export const MappingStatsSchema = z.discriminatedUnion('status', [
    z.object({ status: z.literal('pending'), community: ClubCommunityStatsSchema.optional() }),
    z.object({
        status: z.literal('unavailable'),
        checkedPages: nonNegInt.optional(),
        community: ClubCommunityStatsSchema.optional()
    }),
    z.object({
        status: z.literal('ready'),
        genreCount: nonNegInt,
        created: nonNegInt,
        totalPlays: nonNegInt.nullable(),
        ranked: nonNegInt,
        mostPopular: MappingMostPopularSchema.nullable(),
        updatedAt: z.string().optional(),
        community: ClubCommunityStatsSchema.optional()
    })
]);
export type MappingStats = z.infer<typeof MappingStatsSchema>;

export const WrappedReviewSchema = z.object({
    year: z.number().int(),
    mode: GameModeSchema,
    generatedAt: z.string(),
    schemaVersion: z.string().optional(),
    essentialsOnly: z.boolean().optional(),
    demo: z.boolean().optional(),
    snapshotAt: z.string().optional(),
    skillsetsSnapshotAt: z.string().optional(),
    user: WrappedUserSchema,
    months: z.array(MonthActivitySchema),
    playcount: nonNegInt.nullable(),
    replayViews: nonNegInt.nullable(),
    medals: nonNegInt.nullable(),
    accuracy: z.number().nullable(),
    combo: nonNegInt.nullable(),
    comboScoreId: z.union([z.number(), z.string()]).nullable(),
    comboScore: ComboScoreSummarySchema.nullable(),
    favoriteMod: FavoriteModSchema.nullable(),
    modUsage: z.array(ModRankingRowSchema),
    club: ClubAssignmentSchema.nullable(),
    clubCommunity: ClubCommunityStatsSchema.optional(),
    top: z.array(TopScoreEntrySchema),
    mappers: z.array(MapperCreditSummarySchema),
    artists: z.array(ArtistSummarySchema),
    uniqueCounts: UniqueCountsSchema,
    skillsets: SkillsetSummarySchema,
    beatmapAverages: BeatmapAveragesSchema,
    favoriteScoreMaps: FavoriteScoreMapsSchema,
    sampleCount: nonNegInt,
    passedCount: nonNegInt,
    coverage: z.string(),
    mapping: MappingStatsSchema.optional(),
    rarestMedal: RarestMedalSchema.nullable().optional(),
    rarestMedalStatus: z.enum(['available', 'partial', 'none', 'unavailable']).optional(),
    medalRarityUpdatedAt: z.string().optional()
});
export type WrappedReview = z.infer<typeof WrappedReviewSchema>;
