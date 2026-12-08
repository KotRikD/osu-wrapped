import { z } from 'zod';
import { DetailLevelSchema, GameModeSchema } from './modes.js';
import { WrappedReviewSchema } from './review.js';

export const WrappedJobRequestSchema = z.object({
    mode: GameModeSchema.optional(),
    detail: DetailLevelSchema.default('full'),
    playerLookup: z
        .string()
        .trim()
        .regex(/^[a-zA-Z0-9_ [\]-]{1,32}$/, 'Invalid osu! username or user ID')
        .optional()
});
export type WrappedJobRequest = z.infer<typeof WrappedJobRequestSchema>;

export const WrappedRefreshRequestSchema = z.object({
    mode: GameModeSchema,
    upgrade: z.boolean().default(false)
});
export type WrappedRefreshRequest = z.infer<typeof WrappedRefreshRequestSchema>;

export const WrappedJobStageSchema = z.enum(['core', 'enrich', 'compute', 'persist']);
export type WrappedJobStage = z.infer<typeof WrappedJobStageSchema>;

export const WrappedJobCheckSchema = z.object({
    name: z.string(),
    complete: z.boolean(),
    checked: z.number().int().nonnegative().optional(),
    total: z.number().int().nonnegative().optional(),
    unit: z.string().optional(),
    unavailableCount: z.number().int().nonnegative().optional()
});
export type WrappedJobCheck = z.infer<typeof WrappedJobCheckSchema>;

export const WrappedJobProgressSchema = z.object({
    stage: WrappedJobStageSchema,
    message: z.string().optional(),
    checks: z.array(WrappedJobCheckSchema).default([])
});
export type WrappedJobProgress = z.infer<typeof WrappedJobProgressSchema>;

export const WrappedJobStateSchema = z.enum(['queued', 'active', 'complete', 'error']);
export type WrappedJobState = z.infer<typeof WrappedJobStateSchema>;

export const WrappedJobStatusSchema = z.object({
    jobId: z.string().min(1),
    mode: GameModeSchema,
    detail: DetailLevelSchema,
    status: WrappedJobStateSchema,
    position: z.number().int().nonnegative().nullable(),
    totalQueued: z.number().int().nonnegative(),
    estimatedWaitSec: z.number().nonnegative().nullable(),
    progress: WrappedJobProgressSchema.nullable().optional(),
    result: WrappedReviewSchema.optional(),
    error: z.string().optional(),
    retryAfterSec: z.number().nonnegative().optional()
});
export type WrappedJobStatus = z.infer<typeof WrappedJobStatusSchema>;

export const WrappedJobSseEventSchema = z.discriminatedUnion('type', [
    z.object({
        type: z.literal('queued'),
        jobId: z.string().min(1),
        position: z.number().int().nonnegative(),
        totalQueued: z.number().int().nonnegative(),
        estimatedWaitSec: z.number().nonnegative().nullable(),
        progress: WrappedJobProgressSchema.optional()
    }),
    z.object({
        type: z.literal('progress'),
        jobId: z.string().min(1),
        stage: WrappedJobStageSchema,
        message: z.string().optional(),
        checks: z.array(WrappedJobCheckSchema).optional(),
        position: z.number().int().nonnegative().nullable().optional(),
        totalQueued: z.number().int().nonnegative().optional(),
        estimatedWaitSec: z.number().nonnegative().nullable().optional()
    }),
    z.object({
        type: z.literal('complete'),
        jobId: z.string().min(1),
        review: WrappedReviewSchema
    }),
    z.object({
        type: z.literal('error'),
        jobId: z.string().min(1),
        message: z.string().min(1),
        statusCode: z.number().int().optional(),
        retryAfterSec: z.number().nonnegative().optional()
    })
]);
export type WrappedJobSseEvent = z.infer<typeof WrappedJobSseEventSchema>;

export const WrappedJobPayloadSchema = z.object({
    year: z.number().int(),
    userId: z.number().int().positive(),
    mode: GameModeSchema,
    detail: DetailLevelSchema,
    upgrade: z.boolean().optional(),
    fresh: z.boolean().optional(),
    ephemeralTokenKey: z.string().optional()
});
export type WrappedJobPayload = z.infer<typeof WrappedJobPayloadSchema>;
