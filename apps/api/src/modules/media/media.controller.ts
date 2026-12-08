import {
    Controller,
    Get,
    HttpException,
    HttpStatus,
    Inject,
    NotFoundException,
    Query,
    Req,
    Res,
    UseGuards
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import { RateLimit } from '../../common/security/rate-limit.guard.js';
import { ReleaseGateService } from '../admin/release-gate.service.js';
import { CurrentSession } from '../auth/current-session.decorator.js';
import { type AuthSession, SessionCrypto } from '../auth/session-crypto.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { MediaDiskEntry } from './media-disk-cache.js';
import { MediaService } from './media.service.js';

function applyBaseSecurityHeaders(res: Response): void {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
}

function sendBinary(res: Response, entry: MediaDiskEntry, cacheControl: string): void {
    applyBaseSecurityHeaders(res);
    res.setHeader('Content-Type', entry.contentType);
    res.setHeader('Cache-Control', cacheControl);
    res.status(HttpStatus.OK).send(entry.body);
}

@Controller()
export class MediaController {
    constructor(
        @Inject(MediaService) private readonly mediaService: MediaService,
        @Inject(ReleaseGateService) private readonly releaseGate: ReleaseGateService,
        @Inject(SessionCrypto) private readonly sessionCrypto: SessionCrypto,
        @Inject(APP_CONFIG) private readonly config: AppConfig
    ) {}

    private readOptionalSession(req: Request): AuthSession | null {
        const cookieHeader =
            typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
        return this.sessionCrypto.readSessionFromCookieHeader(cookieHeader);
    }

    private async assertReleaseOpen(session: AuthSession | null): Promise<boolean> {
        const status = await this.releaseGate.getStatus(Date.now(), session);
        if (!status.publicAccess && !status.admin) {
            throw new HttpException(
                {
                    statusCode: HttpStatus.LOCKED,
                    message: 'osu! Wrapped is not open to the public yet.',
                    releaseAt: this.config.releaseAt
                },
                HttpStatus.LOCKED
            );
        }
        return status.publicAccess;
    }

    @Get('replay')
    @UseGuards(SessionGuard)
    @RateLimit({ bucket: 'replay', max: 20, windowSec: 60 })
    async getReplay(
        @Query('id') id: unknown,
        @CurrentSession() session: AuthSession,
        @Res() res: Response
    ): Promise<void> {
        await this.assertReleaseOpen(session);
        const body = await this.mediaService.getPersonalReplay(id, session);
        sendBinary(res, { contentType: 'application/octet-stream', body }, 'no-store');
    }

    @Get('global-replay')
    @UseGuards(SessionGuard)
    @RateLimit({ bucket: 'replay', max: 20, windowSec: 60 })
    async getGlobalReplay(
        @Query('id') id: unknown,
        @Query('mode') mode: unknown,
        @CurrentSession() session: AuthSession,
        @Res() res: Response
    ): Promise<void> {
        await this.assertReleaseOpen(session);
        const body = await this.mediaService.getGlobalReplay(id, mode, session);
        sendBinary(res, { contentType: 'application/octet-stream', body }, 'no-store');
    }

    @Get('cover')
    @RateLimit({ bucket: 'media', max: 120, windowSec: 60 })
    async getCover(
        @Query('url') url: unknown,
        @Req() req: Request,
        @Res() res: Response
    ): Promise<void> {
        const publicAccess = await this.assertReleaseOpen(this.readOptionalSession(req));
        const entry = await this.mediaService.getCover(url);
        sendBinary(res, entry, publicAccess ? 'public, max-age=86400' : 'no-store');
    }

    @Get('avatar')
    @RateLimit({ bucket: 'media', max: 120, windowSec: 60 })
    async getAvatar(
        @Query('id') id: unknown,
        @Req() req: Request,
        @Res() res: Response
    ): Promise<void> {
        const publicAccess = await this.assertReleaseOpen(this.readOptionalSession(req));
        const entry = await this.mediaService.getAvatar(id);
        sendBinary(res, entry, publicAccess ? 'public, max-age=3600' : 'no-store');
    }

    @Get('medal-image')
    @RateLimit({ bucket: 'media', max: 120, windowSec: 60 })
    async getMedalImage(
        @Query('file') file: unknown,
        @Req() req: Request,
        @Res() res: Response
    ): Promise<void> {
        const publicAccess = await this.assertReleaseOpen(this.readOptionalSession(req));
        const entry = await this.mediaService.getMedalImage(file);
        sendBinary(res, entry, publicAccess ? 'public, max-age=86400' : 'no-store');
    }

    @Get('artist-image')
    @RateLimit({ bucket: 'artist-image', max: 60, windowSec: 60 })
    async getArtistImage(
        @Query('name') name: unknown,
        @Req() req: Request,
        @Res() res: Response
    ): Promise<void> {
        const publicAccess = await this.assertReleaseOpen(this.readOptionalSession(req));
        try {
            const entry = await this.mediaService.getArtistImage(name);
            sendBinary(res, entry, publicAccess ? 'public, max-age=86400' : 'no-store');
        } catch (err) {
            applyBaseSecurityHeaders(res);
            res.setHeader(
                'Cache-Control',
                err instanceof NotFoundException && publicAccess
                    ? 'public, max-age=3600'
                    : 'no-store'
            );
            throw err;
        }
    }
}
