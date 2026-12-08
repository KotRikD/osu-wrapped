import type { ReleaseStatus } from '@osu-wrapped/contracts';

export type {
    AdminReleaseAction,
    AdminReleaseStatus,
    AdminUser,
    AdminUserMutation,
    AdminUsersResponse,
    PublicCountResponse,
    PublicSiteSettings,
    ReleaseStatus,
    SiteSettings,
    SiteSettingsUpdate
} from '@osu-wrapped/contracts';

/** Determine whether public access to Wrapped is currently gated by release, maintenance, or season close. */
export function isReleaseBlocked(release: ReleaseStatus | null | undefined): boolean {
    return Boolean(release && release.allowed !== true);
}

/** Merge a site settings update into the current ReleaseStatus when newer. */
export function mergeSiteSettingsIntoRelease(
    release: ReleaseStatus | null,
    update: {
        siteSettingsAt: number;
        maintenance: boolean;
        seasonClosed: boolean;
        generationPaused: boolean;
        notice: string;
    }
): ReleaseStatus | null {
    if (!release) {
        return null;
    }
    if (!Number.isFinite(update.siteSettingsAt) || update.siteSettingsAt < release.siteSettingsAt) {
        return release;
    }
    const restricted = update.maintenance || update.seasonClosed;
    return {
        ...release,
        maintenance: update.maintenance,
        seasonClosed: update.seasonClosed,
        generationPaused: update.generationPaused,
        notice: update.notice,
        siteSettingsAt: update.siteSettingsAt,
        allowed: restricted ? release.owner : release.publicAccess || release.admin
    };
}
