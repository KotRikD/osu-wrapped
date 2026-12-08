import {
    BadRequestException,
    ConflictException,
    Inject,
    Injectable,
    ServiceUnavailableException
} from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import type { AdminUser, ReleaseStatus } from '@osu-wrapped/contracts';
import { type DrizzleDb, releaseAdmins, siteSettings } from '@osu-wrapped/db';
import { DRIZZLE_DB } from '../../common/drizzle/drizzle.module.js';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import type { AuthSession } from '../auth/session-crypto.js';
import { SiteSettingsService } from './site-settings.service.js';

const OVERRIDE_CACHE_TTL_MS = 10_000;
const SINGLETON_ID = 1;
const MAX_USERNAME_LENGTH = 64;

function isPositiveSafeInt(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

@Injectable()
export class ReleaseGateService {
    private cachedOverride: { open: boolean; until: number } | null = null;

    constructor(
        @Inject(DRIZZLE_DB) private readonly db: DrizzleDb,
        @Inject(APP_CONFIG) private readonly config: AppConfig,
        @Inject(SiteSettingsService) private readonly siteSettings: SiteSettingsService
    ) {}

    isScheduledReleaseOpen(now: number = Date.now()): boolean {
        const releaseAtMs = Date.parse(this.config.releaseAt);
        return Number.isFinite(releaseAtMs) && now >= releaseAtMs;
    }

    isOwner(userId: number): boolean {
        return isPositiveSafeInt(userId) && userId === this.config.ownerOsuUserId;
    }

    async isAdmin(userId: number): Promise<boolean> {
        if (this.isOwner(userId)) {
            return true;
        }
        if (!isPositiveSafeInt(userId)) {
            return false;
        }
        try {
            const rows = await this.db
                .select({ userId: releaseAdmins.userId })
                .from(releaseAdmins)
                .where(eq(releaseAdmins.userId, userId))
                .limit(1);
            return rows.length === 1;
        } catch {
            return false;
        }
    }

    private async readOverride(now: number): Promise<boolean> {
        if (this.cachedOverride && this.cachedOverride.until > now) {
            return this.cachedOverride.open;
        }
        try {
            const rows = await this.db
                .select({ publicAccessOverride: siteSettings.publicAccessOverride })
                .from(siteSettings)
                .where(eq(siteSettings.id, SINGLETON_ID))
                .limit(1);
            const open = rows[0]?.publicAccessOverride === true;
            this.cachedOverride = { open, until: now + OVERRIDE_CACHE_TTL_MS };
            return open;
        } catch {
            this.cachedOverride = null;
            return false;
        }
    }

    async getStatus(
        now: number = Date.now(),
        session?: AuthSession | null
    ): Promise<ReleaseStatus> {
        const scheduledRelease = this.isScheduledReleaseOpen(now);
        const publicAccess = scheduledRelease ? true : await this.readOverride(now);
        const countdownEnabled = scheduledRelease ? false : !publicAccess;

        const settings = await this.siteSettings.getStatus();
        const publicProjection = this.siteSettings.publicProjection(settings);

        const authenticated = Boolean(session);
        const owner = authenticated && this.isOwner(session!.userId);
        const admin = owner || (authenticated && (await this.isAdmin(session!.userId)));
        const restricted = publicProjection.maintenance || publicProjection.seasonClosed;
        const allowed = restricted ? owner : publicAccess || admin;

        return {
            publicAccess,
            countdownEnabled,
            scheduledRelease,
            ...publicProjection,
            allowed,
            authenticated,
            admin,
            owner,
            releaseAt: this.config.releaseAt,
            serverNow: now
        };
    }

    async setPublicAccessOverride(
        open: boolean,
        now: number = Date.now(),
        session?: AuthSession | null
    ): Promise<ReleaseStatus> {
        if (this.isScheduledReleaseOpen(now)) {
            throw new ConflictException(
                'The scheduled release has passed. Public access is now automatic.'
            );
        }

        let rows: Array<{ id: number }>;
        try {
            rows = await this.db
                .update(siteSettings)
                .set({
                    publicAccessOverride: open,
                    updatedAt: new Date(now)
                })
                .where(eq(siteSettings.id, SINGLETON_ID))
                .returning({ id: siteSettings.id });
        } catch {
            throw new ServiceUnavailableException('Unable to save countdown settings.');
        }

        if (rows.length !== 1) {
            throw new ServiceUnavailableException('Missing site settings row.');
        }

        this.cachedOverride = null;
        return this.getStatus(now, session);
    }

    async listAdmins(): Promise<AdminUser[]> {
        try {
            const rows = await this.db
                .select({
                    userId: releaseAdmins.userId,
                    username: releaseAdmins.username,
                    addedAt: releaseAdmins.addedAt
                })
                .from(releaseAdmins)
                .orderBy(asc(releaseAdmins.addedAt), asc(releaseAdmins.userId));

            return rows.map((row) => ({
                id: Number(row.userId),
                username: row.username,
                owner: false,
                addedAt:
                    row.addedAt instanceof Date ? row.addedAt.toISOString() : String(row.addedAt)
            }));
        } catch {
            throw new ServiceUnavailableException('Admin storage is unavailable.');
        }
    }

    async addAdmin(user: { id: number; username: string }): Promise<void> {
        const trimmedName = typeof user?.username === 'string' ? user.username.trim() : '';
        if (
            !isPositiveSafeInt(user?.id) ||
            this.isOwner(user.id) ||
            !trimmedName ||
            trimmedName.length > MAX_USERNAME_LENGTH
        ) {
            throw new BadRequestException('Invalid account or permanent owner account.');
        }

        try {
            await this.db
                .insert(releaseAdmins)
                .values({
                    userId: user.id,
                    username: trimmedName,
                    addedBy: this.config.ownerOsuUserId
                })
                .onConflictDoUpdate({
                    target: releaseAdmins.userId,
                    set: { username: trimmedName }
                });
        } catch {
            throw new ServiceUnavailableException('Admin storage is unavailable.');
        }
    }

    async removeAdmin(userId: number): Promise<void> {
        if (!isPositiveSafeInt(userId) || this.isOwner(userId)) {
            throw new BadRequestException('The owner account cannot be removed.');
        }

        try {
            await this.db.delete(releaseAdmins).where(eq(releaseAdmins.userId, userId));
        } catch {
            throw new ServiceUnavailableException('Admin storage is unavailable.');
        }
    }
}
