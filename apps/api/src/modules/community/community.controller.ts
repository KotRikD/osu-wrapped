import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { PublicCountResponse } from '@osu-wrapped/contracts';
import { SiteSettingsService } from '../admin/site-settings.service.js';
import { CommunityService } from './community.service.js';

@Controller('wrapped')
export class CommunityController {
    constructor(
        @Inject(CommunityService) private readonly communityService: CommunityService,
        @Inject(SiteSettingsService) private readonly siteSettings: SiteSettingsService
    ) {}

    @Get('count')
    async getCount(@Res({ passthrough: true }) res: Response): Promise<PublicCountResponse> {
        const [rawCount, settings] = await Promise.all([
            this.communityService.getGeneratedCount().catch(() => null),
            this.siteSettings.getStatus()
        ]);

        const count =
            typeof rawCount === 'number' && Number.isSafeInteger(rawCount) && rawCount >= 0
                ? rawCount
                : null;

        res.setHeader(
            'Cache-Control',
            count === null ? 'no-store' : 'public, max-age=30, stale-while-revalidate=30'
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');

        return {
            count,
            ...this.siteSettings.publicProjection(settings)
        };
    }
}
