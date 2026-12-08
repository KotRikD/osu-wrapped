import { z } from 'zod';

export const SiteSettingsSchema = z.object({
    generationPaused: z.boolean(),
    maintenance: z.boolean(),
    seasonClosed: z.boolean(),
    noticeEnabled: z.boolean(),
    message: z.string().trim().min(1).max(500),
    siteSettingsAt: z.number()
});
export type SiteSettings = z.infer<typeof SiteSettingsSchema>;

export const SiteSettingsUpdateSchema = z.object({
    generationPaused: z.boolean(),
    maintenance: z.boolean(),
    seasonClosed: z.boolean().optional(),
    noticeEnabled: z.boolean(),
    message: z
        .string()
        .trim()
        .min(1, 'Notice must not be empty.')
        .max(500, 'Notice must be at most 500 characters.')
});
export type SiteSettingsUpdate = z.infer<typeof SiteSettingsUpdateSchema>;

export const PublicSiteSettingsSchema = z.object({
    maintenance: z.boolean(),
    seasonClosed: z.boolean(),
    generationPaused: z.boolean(),
    siteSettingsAt: z.number(),
    notice: z.string()
});
export type PublicSiteSettings = z.infer<typeof PublicSiteSettingsSchema>;

export const PublicCountResponseSchema = z.object({
    ...PublicSiteSettingsSchema.shape,
    count: z.number().int().nonnegative().nullable()
});
export type PublicCountResponse = z.infer<typeof PublicCountResponseSchema>;

export const AdminReleaseStatusSchema = z.object({
    publicAccess: z.boolean(),
    countdownEnabled: z.boolean(),
    scheduledRelease: z.boolean()
});
export type AdminReleaseStatus = z.infer<typeof AdminReleaseStatusSchema>;

export const AdminReleaseActionSchema = z.enum(['open', 'restore']);
export type AdminReleaseAction = z.infer<typeof AdminReleaseActionSchema>;

export const ReleaseStatusSchema = z.object({
    ...AdminReleaseStatusSchema.shape,
    ...PublicSiteSettingsSchema.shape,
    allowed: z.boolean(),
    authenticated: z.boolean(),
    admin: z.boolean(),
    owner: z.boolean(),
    releaseAt: z.string(),
    serverNow: z.number()
});
export type ReleaseStatus = z.infer<typeof ReleaseStatusSchema>;

export const AdminUserSchema = z.object({
    id: z.number().int().positive(),
    username: z.string().min(1),
    owner: z.boolean(),
    addedAt: z.string().optional()
});
export type AdminUser = z.infer<typeof AdminUserSchema>;

export const AdminUsersResponseSchema = z.object({
    users: z.array(AdminUserSchema)
});
export type AdminUsersResponse = z.infer<typeof AdminUsersResponseSchema>;

export const AdminUserMutationSchema = z.object({
    action: z.enum(['add', 'remove']),
    user: z.string().trim().min(1).max(32)
});
export type AdminUserMutation = z.infer<typeof AdminUserMutationSchema>;

export const AdminSnapshotRefreshResponseSchema = z.object({
    queued: z.array(z.string()),
    alreadyRunning: z.array(z.string())
});
export type AdminSnapshotRefreshResponse = z.infer<typeof AdminSnapshotRefreshResponseSchema>;
