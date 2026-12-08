import { z } from 'zod';
import { GameModeSchema } from './modes.js';

const posInt = z.number().int().positive();
const nonNegInt = z.number().int().nonnegative();
const nonNeg = z.number().nonnegative();
const str = z.string();
const optStr = str.nullish();

export const WrappedUserSchema = z.object({
    id: nonNegInt,
    username: str,
    avatar: optStr,
    country: optStr,
    pp: z.number().nullish(),
    rank: z.number().int().nullish()
});
export type WrappedUser = z.infer<typeof WrappedUserSchema>;

export const MonthActivitySchema = z.object({
    month: z.number().int().min(0).max(11),
    count: nonNegInt,
    available: z.boolean()
});
export type MonthActivity = z.infer<typeof MonthActivitySchema>;

export const UniqueCountsSchema = z.object({
    mappers: nonNegInt,
    artists: nonNegInt,
    beatmaps: nonNegInt,
    mapsets: nonNegInt
});
export type UniqueCounts = z.infer<typeof UniqueCountsSchema>;

export const BeatmapMetricValueSchema = z.object({
    value: z.number().nullable(),
    count: nonNegInt
});
export type BeatmapMetricValue = z.infer<typeof BeatmapMetricValueSchema>;

export const BeatmapMetricPairSchema = z.object({
    base: BeatmapMetricValueSchema,
    adjusted: BeatmapMetricValueSchema.optional()
});
export type BeatmapMetricPair = z.infer<typeof BeatmapMetricPairSchema>;

const pair = BeatmapMetricPairSchema;
export const BeatmapAveragesSchema = z.object({
    total: nonNegInt,
    mode: GameModeSchema,
    metrics: z.object({
        stars: pair,
        ar: pair,
        hp: pair,
        bpm: pair,
        od: pair,
        length: pair,
        cs: pair
    })
});
export type BeatmapAverages = z.infer<typeof BeatmapAveragesSchema>;

export const SelectedBeatmapEntrySchema = z.object({
    id: posInt,
    setId: posInt.nullish(),
    title: str,
    artist: str,
    creator: str,
    version: str,
    cover: optStr,
    count: posInt.optional()
});
export type SelectedBeatmapEntry = z.infer<typeof SelectedBeatmapEntrySchema>;

export const SkillsetRowSchema = z.object({
    tag: str,
    name: str,
    count: nonNegInt,
    maps: z.array(SelectedBeatmapEntrySchema),
    percentage: nonNeg
});
export type SkillsetRow = z.infer<typeof SkillsetRowSchema>;

export const SkillsetSummarySchema = z.object({
    status: z.enum(['ready', 'partial', 'unavailable', 'skipped']),
    total: nonNegInt,
    checked: nonNegInt,
    tagged: nonNegInt,
    unavailable: nonNegInt.optional(),
    rows: z.array(SkillsetRowSchema)
});
export type SkillsetSummary = z.infer<typeof SkillsetSummarySchema>;

export const ComboScoreSummarySchema = z.object({
    id: z.union([z.number(), str]),
    title: str,
    artist: str,
    creator: str,
    version: str,
    cover: optStr
});
export type ComboScoreSummary = z.infer<typeof ComboScoreSummarySchema>;

export const FavoriteModSchema = z.object({
    mods: z.array(str),
    count: nonNegInt,
    total: nonNegInt
});
export type FavoriteMod = z.infer<typeof FavoriteModSchema>;

export const ModRankingRowSchema = z.object({
    mod: str,
    count: nonNegInt,
    total: nonNegInt,
    percentage: nonNeg,
    rank: posInt
});
export type ModRankingRow = z.infer<typeof ModRankingRowSchema>;

export const ClubMatchSchema = z.object({
    id: str,
    baseStrength: z.number(),
    evidenceCount: nonNegInt,
    evidenceWeight: z.number(),
    strength: z.number(),
    reason: str,
    support: z.number()
});
export type ClubMatch = z.infer<typeof ClubMatchSchema>;

export const ClubAssignmentSchema = ClubMatchSchema.extend({
    total: posInt,
    provisional: z.boolean(),
    sampleNote: str.nullable(),
    secondary: ClubMatchSchema.nullable(),
    matches: z.array(ClubMatchSchema),
    badge: z.null().optional()
});
export type ClubAssignment = z.infer<typeof ClubAssignmentSchema>;

export const ClubCommunityEntrySchema = z.object({ id: str, count: nonNegInt, percentage: nonNeg });
export type ClubCommunityEntry = z.infer<typeof ClubCommunityEntrySchema>;

export const ClubCommunityStatsSchema = z.discriminatedUnion('status', [
    z.object({ status: z.literal('unavailable') }),
    z.object({ status: z.literal('collecting'), minimum: posInt }),
    z.object({
        status: z.literal('ready'),
        total: nonNegInt,
        year: z.number().int(),
        mode: z.union([GameModeSchema, z.literal('all')]),
        rulesVersion: str,
        updatedAt: str,
        clubs: z.array(ClubCommunityEntrySchema)
    })
]);
export type ClubCommunityStats = z.infer<typeof ClubCommunityStatsSchema>;
