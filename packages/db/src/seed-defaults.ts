import type { DrizzleDb } from './client.js';
import { siteSettings } from './schema/admin.js';

export const DEFAULT_SITE_SETTINGS_MESSAGE =
    'osu! Wrapped will be briefly unavailable for scheduled maintenance. Please check back soon.';

export async function ensureDefaultSiteSettings(db: DrizzleDb): Promise<void> {
    await db
        .insert(siteSettings)
        .values({
            id: 1,
            generationPaused: false,
            maintenance: false,
            seasonClosed: false,
            noticeEnabled: false,
            message: DEFAULT_SITE_SETTINGS_MESSAGE,
            publicAccessOverride: false
        })
        .onConflictDoNothing({ target: siteSettings.id });
}
