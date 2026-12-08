import {
    Body,
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Inject,
    Post,
    Query,
    Req,
    Res,
    UseGuards
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
    type AdminReleaseAction,
    AdminReleaseActionSchema,
    type AdminSnapshotRefreshResponse,
    type AdminUserMutation,
    AdminUserMutationSchema,
    type AdminUsersResponse,
    type ReleaseStatus,
    type SiteSettings,
    type SiteSettingsUpdate,
    SiteSettingsUpdateSchema
} from '@osu-wrapped/contracts';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { OriginGuard } from '../../common/security/origin.guard.js';
import { CurrentSession } from '../auth/current-session.decorator.js';
import { OwnerGuard } from '../auth/owner.guard.js';
import { type AuthSession, SessionCrypto } from '../auth/session-crypto.js';
import { SessionGuard } from '../auth/session.guard.js';
import { AdminService } from './admin.service.js';
import { ReleaseGateService } from './release-gate.service.js';
import { SiteSettingsService } from './site-settings.service.js';

function applyNoStoreHeaders(res: Response): void {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
}

@Controller()
export class AdminController {
    constructor(
        @Inject(SiteSettingsService) private readonly siteSettings: SiteSettingsService,
        @Inject(ReleaseGateService) private readonly releaseGate: ReleaseGateService,
        @Inject(AdminService) private readonly adminService: AdminService,
        @Inject(SessionCrypto) private readonly sessionCrypto: SessionCrypto
    ) {}

    @Get('release')
    async getRelease(
        @Req() req: Request,
        @Res({ passthrough: true }) res: Response
    ): Promise<ReleaseStatus> {
        applyNoStoreHeaders(res);
        const cookieHeader =
            typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
        const session = this.sessionCrypto.readSessionFromCookieHeader(cookieHeader);
        return this.releaseGate.getStatus(Date.now(), session);
    }

    @Get('admin/site')
    @UseGuards(SessionGuard, OwnerGuard)
    async getSite(@Res({ passthrough: true }) res: Response): Promise<SiteSettings> {
        applyNoStoreHeaders(res);
        return this.siteSettings.getStatus({ fresh: true });
    }

    @Post('admin/site')
    @HttpCode(HttpStatus.OK)
    @UseGuards(SessionGuard, OwnerGuard, OriginGuard)
    async updateSite(
        @Body(new ZodValidationPipe(SiteSettingsUpdateSchema)) body: SiteSettingsUpdate,
        @Res({ passthrough: true }) res: Response
    ): Promise<SiteSettings> {
        applyNoStoreHeaders(res);
        return this.siteSettings.update(body);
    }

    @Get('admin/release')
    @UseGuards(SessionGuard, OwnerGuard)
    async getAdminRelease(
        @CurrentSession() session: AuthSession,
        @Res({ passthrough: true }) res: Response
    ): Promise<ReleaseStatus> {
        applyNoStoreHeaders(res);
        return this.releaseGate.getStatus(Date.now(), session);
    }

    @Post('admin/release')
    @HttpCode(HttpStatus.OK)
    @UseGuards(SessionGuard, OwnerGuard, OriginGuard)
    async updateAdminRelease(
        @Query('action', new ZodValidationPipe(AdminReleaseActionSchema))
        action: AdminReleaseAction,
        @CurrentSession() session: AuthSession,
        @Res({ passthrough: true }) res: Response
    ): Promise<ReleaseStatus> {
        applyNoStoreHeaders(res);
        return this.releaseGate.setPublicAccessOverride(action === 'open', Date.now(), session);
    }

    @Get('admin/users')
    @UseGuards(SessionGuard, OwnerGuard)
    async getUsers(
        @CurrentSession() session: AuthSession,
        @Res({ passthrough: true }) res: Response
    ): Promise<AdminUsersResponse> {
        applyNoStoreHeaders(res);
        return this.adminService.listUsers(session);
    }

    @Post('admin/users')
    @HttpCode(HttpStatus.OK)
    @UseGuards(SessionGuard, OwnerGuard, OriginGuard)
    async mutateUsers(
        @Query(new ZodValidationPipe(AdminUserMutationSchema)) query: AdminUserMutation,
        @CurrentSession() session: AuthSession,
        @Res({ passthrough: true }) res: Response
    ): Promise<AdminUsersResponse> {
        applyNoStoreHeaders(res);
        return this.adminService.mutateUsers(query, session);
    }

    @Post('admin/snapshots/refresh')
    @HttpCode(HttpStatus.ACCEPTED)
    @UseGuards(SessionGuard, OwnerGuard, OriginGuard)
    async refreshSnapshots(
        @Res({ passthrough: true }) res: Response
    ): Promise<AdminSnapshotRefreshResponse> {
        applyNoStoreHeaders(res);
        return this.adminService.refreshGlobalSnapshots();
    }
}
