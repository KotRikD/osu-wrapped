import { z } from 'zod';
import { GameModeSchema } from './modes.js';

export const GlobalTopScoreSchema = z.object({
    scoreId: z.number().int().positive(),
    bpm: z.number().nullable(),
    replayAvailable: z.boolean(),
    previewUrl: z.string().nullable(),
    userId: z.number().int().positive(),
    username: z.string(),
    beatmapId: z.number().int().positive(),
    title: z.string(),
    artist: z.string(),
    version: z.string(),
    creator: z.string(),
    cover: z.string().nullable(),
    pp: z.number(),
    combo: z.number().int().nonnegative().nullable(),
    fullCombo: z.boolean(),
    accuracy: z.number().nullable(),
    mods: z.string(),
    rank: z.string(),
    date: z.string()
});
export type GlobalTopScore = z.infer<typeof GlobalTopScoreSchema>;

export const PopularBeatmapsetSchema = z.object({
    id: z.number().int().positive(),
    genreId: z.number().int().positive().nullable(),
    beatmapId: z.number().int().positive().nullable(),
    previewUrl: z.string().nullable(),
    title: z.string(),
    artist: z.string(),
    creator: z.string(),
    creatorId: z.number().int().positive().nullable(),
    plays: z.number().int().nonnegative(),
    rankedDate: z.string(),
    cover: z.string().nullable()
});
export type PopularBeatmapset = z.infer<typeof PopularBeatmapsetSchema>;

export const RankedGenreEntrySchema = z.object({
    id: z.number().int().nullable(),
    count: z.number().int().nonnegative()
});
export type RankedGenreEntry = z.infer<typeof RankedGenreEntrySchema>;

export const RankedGenresSummarySchema = z.object({
    rows: z.array(RankedGenreEntrySchema),
    totalSets: z.number().int().nonnegative(),
    updatedAt: z.string()
});
export type RankedGenresSummary = z.infer<typeof RankedGenresSummarySchema>;

export const RankedMapperEntrySchema = z.object({
    userId: z.number().int().positive(),
    username: z.string(),
    count: z.number().int().nonnegative(),
    rank: z.number().int().positive()
});
export type RankedMapperEntry = z.infer<typeof RankedMapperEntrySchema>;

export const RankedMappersSummarySchema = z.object({
    genres: z.array(RankedGenreEntrySchema).optional(),
    totalSets: z.number().int().nonnegative(),
    totalMappers: z.number().int().nonnegative(),
    top: z.array(RankedMapperEntrySchema),
    updatedAt: z.string(),
    coverage: z.string()
});
export type RankedMappersSummary = z.infer<typeof RankedMappersSummarySchema>;

export const GlobalStatsResponseSchema = z.object({
    year: z.number().int(),
    mode: GameModeSchema,
    top: z.array(GlobalTopScoreSchema),
    popularBeatmapsets: z.array(PopularBeatmapsetSchema).nullable(),
    popularUpdatedAt: z.string().optional(),
    rankedGenres: RankedGenresSummarySchema.nullable(),
    rankedMappers: RankedMappersSummarySchema.nullable(),
    source: z.string(),
    sourceUrl: z.string(),
    updatedAt: z.string(),
    coverage: z.string(),
    stale: z.boolean().optional(),
    demoSnapshot: z.boolean().optional(),
    snapshotAt: z.string().optional()
});
export type GlobalStatsResponse = z.infer<typeof GlobalStatsResponseSchema>;
