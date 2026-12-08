import {
    Controller,
    Get,
    HttpException,
    HttpStatus,
    Inject,
    Query,
    Req,
    Res
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { type GameMode, GameModeSchema, type GlobalStatsResponse } from '@osu-wrapped/contracts';
import { APP_CONFIG, type AppConfig } from '../../common/env/config.js';
import { type SafeParseSchema, ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { RateLimit } from '../../common/security/rate-limit.guard.js';
import { ReleaseGateService } from '../admin/release-gate.service.js';
import { SessionCrypto } from '../auth/session-crypto.js';
import { GlobalService } from './global.service.js';

interface GlobalQuery {
    mode: GameMode;
}

const GlobalQuerySchema: SafeParseSchema<GlobalQuery> = {
    safeParse(input: unknown) {
        const rawMode =
            input && typeof input === 'object' ? (input as { mode?: unknown }).mode : undefined;
        const parsed = GameModeSchema.safeParse(rawMode === undefined ? 'osu' : rawMode);
        return parsed.success
            ? { success: true, data: { mode: parsed.data } }
            : { success: false, error: parsed.error };
    }
};

@Controller('global')
export class GlobalController {
    constructor(
        @Inject(GlobalService) private readonly globalService: GlobalService,
        @Inject(ReleaseGateService) private readonly releaseGate: ReleaseGateService,
        @Inject(SessionCrypto) private readonly sessionCrypto: SessionCrypto,
        @Inject(APP_CONFIG) private readonly config: AppConfig
    ) {}

    @Get()
    @RateLimit({ bucket: 'global', max: 60, windowSec: 60 })
    async getGlobal(
        @Query(new ZodValidationPipe(GlobalQuerySchema)) query: GlobalQuery,
        @Req() req: Request,
        @Res({ passthrough: true }) res: Response
    ): Promise<GlobalStatsResponse> {
        const cookieHeader =
            typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
        const session = this.sessionCrypto.readSessionFromCookieHeader(cookieHeader);
        const release = await this.releaseGate.getStatus(Date.now(), session);

        if (!release.publicAccess && !release.admin) {
            throw new HttpException(
                {
                    statusCode: HttpStatus.LOCKED,
                    message: 'osu! Wrapped is not open to the public yet.',
                    releaseAt: this.config.releaseAt
                },
                HttpStatus.LOCKED
            );
        }

        const stats = await this.globalService.getGlobalStats(query.mode);
        const cacheable = release.publicAccess && !stats.stale;
        res.setHeader('Cache-Control', cacheable ? 'public, max-age=300' : 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
        return stats;
    }
}
