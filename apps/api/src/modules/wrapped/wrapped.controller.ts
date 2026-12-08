import {
    Body,
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Inject,
    Optional,
    Param,
    Post,
    Req,
    Res,
    UseGuards
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Redis } from 'ioredis';
import {
    type WrappedJobRequest,
    WrappedJobRequestSchema,
    type WrappedJobStatus,
    type WrappedRefreshRequest,
    WrappedRefreshRequestSchema,
    type WrappedReview
} from '@osu-wrapped/contracts';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { REDIS_QUEUE_CLIENT } from '../../common/redis/redis.module.js';
import { OriginGuard } from '../../common/security/origin.guard.js';
import { RateLimit } from '../../common/security/rate-limit.guard.js';
import { CurrentSession } from '../auth/current-session.decorator.js';
import type { AuthSession } from '../auth/session-crypto.js';
import { SessionGuard } from '../auth/session.guard.js';
import { WrappedQueueService } from './queue/wrapped-queue.service.js';
import {
    SSE_HEARTBEAT_INTERVAL_MS,
    WRAPPED_SSE_HEARTBEAT_MS,
    type WrappedJobStatusWithReview,
    streamWrappedJobEvents,
    toInitialSseEvent
} from './sse/wrapped-sse.helpers.js';
import { wrapEventsChannel } from './wrapped.constants.js';

function applyNoStoreHeaders(res: Response): void {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
}

@Controller('wrapped')
export class WrappedController {
    constructor(
        @Inject(WrappedQueueService) private readonly queueService: WrappedQueueService,
        @Inject(REDIS_QUEUE_CLIENT) private readonly queueRedis: Redis,
        @Optional()
        @Inject(WRAPPED_SSE_HEARTBEAT_MS)
        private readonly heartbeatMs: number = SSE_HEARTBEAT_INTERVAL_MS
    ) {}

    @Post('jobs')
    @UseGuards(SessionGuard, OriginGuard)
    @RateLimit({ bucket: 'wrapped-jobs', max: 30, windowSec: 60 })
    async createJob(
        @Body(new ZodValidationPipe(WrappedJobRequestSchema)) body: WrappedJobRequest,
        @CurrentSession() session: AuthSession,
        @Res({ passthrough: true }) res: Response
    ): Promise<WrappedReview | WrappedJobStatus> {
        applyNoStoreHeaders(res);
        const outcome = await this.queueService.requestWrap({
            session,
            mode: body.mode,
            detail: body.detail,
            playerLookup: body.playerLookup
        });
        if (outcome.kind === 'complete') {
            res.status(HttpStatus.OK);
            return outcome.review;
        }
        res.status(HttpStatus.ACCEPTED);
        res.setHeader('Retry-After', String(outcome.job.retryAfterSec ?? 5));
        return outcome.job;
    }

    @Get('jobs/:jobId')
    @UseGuards(SessionGuard)
    async getJobStatus(
        @Param('jobId') jobId: string,
        @CurrentSession() session: AuthSession,
        @Res({ passthrough: true }) res: Response
    ): Promise<WrappedJobStatusWithReview> {
        applyNoStoreHeaders(res);
        return this.queueService.getJobStatus(jobId, session.userId);
    }

    @Get('jobs/:jobId/events')
    @UseGuards(SessionGuard)
    async streamEvents(
        @Param('jobId') jobId: string,
        @CurrentSession() session: AuthSession,
        @Req() req: Request,
        @Res() res: Response
    ): Promise<void> {
        const initialStatus = await this.queueService.getJobStatus(jobId, session.userId);
        await streamWrappedJobEvents({
            req,
            res,
            queueRedis: this.queueRedis,
            channel: wrapEventsChannel(jobId),
            initialEvent: toInitialSseEvent(initialStatus),
            recheckStatus: () => this.queueService.getJobStatus(jobId, session.userId),
            heartbeatMs: this.heartbeatMs
        });
    }

    @Post('refresh')
    @HttpCode(HttpStatus.ACCEPTED)
    @UseGuards(SessionGuard, OriginGuard)
    @RateLimit({ bucket: 'wrapped-refresh', max: 15, windowSec: 60 })
    async refresh(
        @Body(new ZodValidationPipe(WrappedRefreshRequestSchema)) body: WrappedRefreshRequest,
        @CurrentSession() session: AuthSession,
        @Res({ passthrough: true }) res: Response
    ): Promise<WrappedJobStatus> {
        applyNoStoreHeaders(res);
        const job = await this.queueService.refreshWrap({
            session,
            mode: body.mode,
            upgrade: body.upgrade
        });
        res.setHeader('Retry-After', String(job.retryAfterSec ?? 5));
        return job;
    }
}
