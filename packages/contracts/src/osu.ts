import { z } from 'zod';
import { GameModeSchema } from './modes.js';

export const OsuModObjectSchema = z.looseObject({
    acronym: z.string(),
    settings: z.record(z.string(), z.unknown()).optional()
});
export type OsuModObject = z.infer<typeof OsuModObjectSchema>;

export const OsuModSchema = z.union([z.string(), OsuModObjectSchema]);
export type OsuMod = z.infer<typeof OsuModSchema>;

export const OsuBeatmapOwnerSchema = z.looseObject({
    id: z.number().int().positive(),
    username: z.string()
});
export type OsuBeatmapOwner = z.infer<typeof OsuBeatmapOwnerSchema>;

export const OsuBeatmapCoversSchema = z.looseObject({
    cover: z.string().optional(),
    'cover@2x': z.string().optional()
});
export type OsuBeatmapCovers = z.infer<typeof OsuBeatmapCoversSchema>;

export const OsuTopTagRefSchema = z.looseObject({
    tag_id: z.number().int(),
    count: z.number()
});
export type OsuTopTagRef = z.infer<typeof OsuTopTagRefSchema>;

export const OsuBeatmapsetTagSchema = z.looseObject({
    id: z.number().int(),
    name: z.string(),
    ruleset_id: z.number().int().nullable()
});
export type OsuBeatmapsetTag = z.infer<typeof OsuBeatmapsetTagSchema>;

export const OsuBeatmapSchema = z.looseObject({
    id: z.number().int().positive().optional(),
    beatmapset_id: z.number().int().positive().optional(),
    mode: z.string().optional(),
    version: z.string().optional(),
    difficulty_rating: z.number().optional(),
    ar: z.number().optional(),
    drain: z.number().optional(),
    bpm: z.number().optional(),
    accuracy: z.number().optional(),
    total_length: z.number().optional(),
    cs: z.number().optional(),
    convert: z.boolean().optional(),
    playcount: z.number().optional(),
    owners: z.array(OsuBeatmapOwnerSchema).optional(),
    top_tag_ids: z.array(OsuTopTagRefSchema).optional()
});
export type OsuBeatmap = z.infer<typeof OsuBeatmapSchema>;

export const OsuBeatmapsetSchema = z.looseObject({
    id: z.number().int().positive().optional(),
    user_id: z.number().int().positive().optional(),
    title: z.string().optional(),
    artist: z.string().optional(),
    creator: z.string().optional(),
    bpm: z.number().optional(),
    preview_url: z.string().nullable().optional(),
    ranked_date: z.string().nullable().optional(),
    submitted_date: z.string().optional(),
    status: z.string().optional(),
    play_count: z.number().optional(),
    genre_id: z.number().int().nullable().optional(),
    genre: z.looseObject({ id: z.number().int() }).optional(),
    covers: OsuBeatmapCoversSchema.optional(),
    beatmaps: z.array(OsuBeatmapSchema).optional(),
    converts: z.array(OsuBeatmapSchema).optional(),
    related_tags: z.array(OsuBeatmapsetTagSchema).optional()
});
export type OsuBeatmapset = z.infer<typeof OsuBeatmapsetSchema>;

export const OsuWrappedAttributesSchema = z.looseObject({
    star_rating: z.number().optional(),
    approach_rate: z.number().optional(),
    overall_difficulty: z.number().optional(),
    unsupported: z.boolean().optional(),
    unavailable: z.boolean().optional()
});
export type OsuWrappedAttributes = z.infer<typeof OsuWrappedAttributesSchema>;

export const OsuWrappedSkillsetsSchema = z.object({
    status: z.enum(['ready', 'unavailable']),
    mode: GameModeSchema,
    names: z.array(z.string()),
    final: z.boolean().optional()
});
export type OsuWrappedSkillsets = z.infer<typeof OsuWrappedSkillsetsSchema>;

export const OsuScoreSchema = z.looseObject({
    id: z.union([z.number(), z.string()]),
    user_id: z.number().int().positive().optional(),
    beatmap_id: z.number().int().positive().optional(),
    pp: z.number().nullable().optional(),
    accuracy: z.number(),
    max_combo: z.number().int().nonnegative().optional(),
    combo: z.number().int().nonnegative().optional(),
    rank: z.string().optional(),
    passed: z.boolean().optional(),
    has_replay: z.boolean().optional(),
    is_lazer: z.boolean().optional(),
    legacy_score_id: z.number().int().nullable().optional(),
    build_id: z.number().int().nullable().optional(),
    type: z.string().optional(),
    is_perfect_combo: z.boolean().optional(),
    perfect: z.boolean().optional(),
    fullCombo: z.boolean().optional(),
    ended_at: z.string().nullable().optional(),
    created_at: z.string().optional(),
    mods: z.array(OsuModSchema).optional(),
    statistics: z.record(z.string(), z.unknown()).optional(),
    beatmap: OsuBeatmapSchema.optional(),
    beatmapset: OsuBeatmapsetSchema.optional(),
    wrappedAttributes: OsuWrappedAttributesSchema.optional(),
    wrappedSkillsets: OsuWrappedSkillsetsSchema.optional()
});
export type OsuScore = z.infer<typeof OsuScoreSchema>;

export const OsuUserMonthlyCountSchema = z.object({
    start_date: z.string(),
    count: z.number().int()
});
export type OsuUserMonthlyCount = z.infer<typeof OsuUserMonthlyCountSchema>;

export const OsuUserAchievementSchema = z.object({
    achievement_id: z.number().int(),
    achieved_at: z.string()
});
export type OsuUserAchievement = z.infer<typeof OsuUserAchievementSchema>;

export const OsuUserProfileSchema = z.looseObject({
    id: z.number().int().positive(),
    username: z.string(),
    avatar_url: z.string().optional(),
    country_code: z.string().optional(),
    playmode: z.string().optional(),
    statistics: z
        .looseObject({
            pp: z.number().nullable().optional(),
            global_rank: z.number().int().nullable().optional()
        })
        .optional(),
    monthly_playcounts: z.array(OsuUserMonthlyCountSchema).optional(),
    replays_watched_counts: z.array(OsuUserMonthlyCountSchema).optional(),
    user_achievements: z.array(OsuUserAchievementSchema).optional()
});
export type OsuUserProfile = z.infer<typeof OsuUserProfileSchema>;

export const UpgradeScoreEntrySchema = z.looseObject({
    id: z.union([z.number(), z.string()]),
    ended_at: z.string().nullable().optional(),
    created_at: z.string().optional(),
    mods: z.array(OsuModSchema).optional(),
    beatmap_id: z.number().int().positive().optional(),
    beatmap: OsuBeatmapSchema.optional(),
    beatmapset: OsuBeatmapsetSchema.optional()
});
export type UpgradeScoreEntry = z.infer<typeof UpgradeScoreEntrySchema>;
