import {
    BadRequestException,
    Inject,
    Injectable,
    ServiceUnavailableException
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import {
    type PublicSiteSettings,
    type SiteSettings,
    type SiteSettingsUpdate,
    SiteSettingsUpdateSchema
} from '@osu-wrapped/contracts';
import { DEFAULT_SITE_SETTINGS_MESSAGE, type DrizzleDb, siteSettings } from '@osu-wrapped/db';
import { DRIZZLE_DB } from '../../common/drizzle/drizzle.module.js';

const CACHE_TTL_MS = 15_000;
const SINGLETON_ID = 1;

function createDefaultSettings(): SiteSettings {
    return {
        generationPaused: false,
        maintenance: false,
        seasonClosed: false,
        noticeEnabled: false,
        message: DEFAULT_SITE_SETTINGS_MESSAGE,
        siteSettingsAt: 0
    };
}

@Injectable()
export class SiteSettingsService {
    private cache: { value: SiteSettings; until: number } | null = null;
    private inFlightRead: Promise<SiteSettings> | null = null;

    constructor(@Inject(DRIZZLE_DB) private readonly db: DrizzleDb) {}

    private remember(value: SiteSettings, now: number): SiteSettings {
        this.cache = { value, until: now + CACHE_TTL_MS };
        return value;
    }

    private async queryRow(): Promise<SiteSettings> {
        const checkedAt = Date.now();
        let rows: Array<{
            generationPaused: boolean;
            maintenance: boolean;
            seasonClosed: boolean;
            noticeEnabled: boolean;
            message: string;
        }>;
        try {
            rows = await this.db
                .select({
                    generationPaused: siteSettings.generationPaused,
                    maintenance: siteSettings.maintenance,
                    seasonClosed: siteSettings.seasonClosed,
                    noticeEnabled: siteSettings.noticeEnabled,
                    message: siteSettings.message
                })
                .from(siteSettings)
                .where(eq(siteSettings.id, SINGLETON_ID))
                .limit(1);
        } catch {
            throw new ServiceUnavailableException('Site settings storage is unavailable.');
        }

        const row = rows[0];
        if (!row) {
            throw new ServiceUnavailableException('Missing site settings row.');
        }

        return {
            generationPaused: row.generationPaused === true,
            maintenance: row.maintenance === true,
            seasonClosed: row.seasonClosed === true,
            noticeEnabled: row.noticeEnabled === true,
            message: row.message || DEFAULT_SITE_SETTINGS_MESSAGE,
            siteSettingsAt: checkedAt
        };
    }

    async getStatus(opts: { fresh?: boolean; bypassCache?: boolean } = {}): Promise<SiteSettings> {
        const now = Date.now();
        if (opts.fresh) {
            const freshValue = await this.queryRow();
            return this.remember(freshValue, Date.now());
        }
        if (!opts.bypassCache && this.cache && this.cache.until > now) {
            return this.cache.value;
        }
        if (this.inFlightRead) {
            return this.inFlightRead;
        }

        const previous = this.cache?.value ?? createDefaultSettings();
        const before = this.cache;
        const task = this.queryRow()
            .then((value) =>
                this.cache === before
                    ? this.remember(value, Date.now())
                    : (this.cache?.value ?? value)
            )
            .catch(() => previous)
            .finally(() => {
                if (this.inFlightRead === task) {
                    this.inFlightRead = null;
                }
            });
        this.inFlightRead = task;
        return task;
    }

    async update(input: SiteSettingsUpdate): Promise<SiteSettings> {
        const parsed = SiteSettingsUpdateSchema.safeParse(input);
        if (!parsed.success) {
            throw new BadRequestException({
                message: 'Enter a notice between 1 and 500 characters and valid site settings.',
                issues: parsed.error.issues
            });
        }

        const data = parsed.data;
        const now = Date.now();
        const patch: {
            generationPaused: boolean;
            maintenance: boolean;
            noticeEnabled: boolean;
            message: string;
            updatedAt: Date;
            seasonClosed?: boolean;
        } = {
            generationPaused: data.generationPaused,
            maintenance: data.maintenance,
            noticeEnabled: data.noticeEnabled,
            message: data.message,
            updatedAt: new Date(now)
        };
        if (data.seasonClosed !== undefined) {
            patch.seasonClosed = data.seasonClosed;
        }

        let rows: Array<{
            generationPaused: boolean;
            maintenance: boolean;
            seasonClosed: boolean;
            noticeEnabled: boolean;
            message: string;
        }>;
        try {
            rows = await this.db
                .update(siteSettings)
                .set(patch)
                .where(eq(siteSettings.id, SINGLETON_ID))
                .returning({
                    generationPaused: siteSettings.generationPaused,
                    maintenance: siteSettings.maintenance,
                    seasonClosed: siteSettings.seasonClosed,
                    noticeEnabled: siteSettings.noticeEnabled,
                    message: siteSettings.message
                });
        } catch {
            throw new ServiceUnavailableException('Site settings storage is unavailable.');
        }

        const updated = rows[0];
        if (!updated) {
            throw new ServiceUnavailableException('Missing site settings row.');
        }

        return this.remember(
            {
                generationPaused: updated.generationPaused === true,
                maintenance: updated.maintenance === true,
                seasonClosed: updated.seasonClosed === true,
                noticeEnabled: updated.noticeEnabled === true,
                message: updated.message || DEFAULT_SITE_SETTINGS_MESSAGE,
                siteSettingsAt: now
            },
            now
        );
    }

    publicProjection(settings: SiteSettings): PublicSiteSettings {
        return {
            maintenance: settings.maintenance,
            seasonClosed: settings.seasonClosed,
            generationPaused: settings.generationPaused,
            siteSettingsAt: settings.siteSettingsAt,
            notice: settings.noticeEnabled ? settings.message : ''
        };
    }
}
