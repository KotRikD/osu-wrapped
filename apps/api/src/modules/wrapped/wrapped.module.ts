import { BullModule } from '@nestjs/bullmq';
import { type DynamicModule, Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { AuthModule, SIGN_OUT_CLEANUP_HOOK, type SignOutCleanupHook } from '../auth/auth.module.js';
import { CommunityModule } from '../community/community.module.js';
import { OsuCacheRepository } from './cache/osu-cache.repository.js';
import { WrappedGenerationPipeline } from './pipeline/wrapped-generation.pipeline.js';
import { WrappedGenerationProcessor } from './pipeline/wrapped-generation.processor.js';
import { WrappedQueueService } from './queue/wrapped-queue.service.js';
import { WrappedReviewRepository } from './queue/wrapped-review.repository.js';
import { WRAPPED_GENERATION_QUEUE } from './wrapped.constants.js';
import { WrappedController } from './wrapped.controller.js';

@Module({})
export class WrappedModule {
    static forApi(): DynamicModule {
        return {
            module: WrappedModule,
            global: true,
            imports: [
                BullModule.registerQueue({ name: WRAPPED_GENERATION_QUEUE }),
                AuthModule,
                AdminModule,
                CommunityModule
            ],
            controllers: [WrappedController],
            providers: [
                OsuCacheRepository,
                WrappedReviewRepository,
                WrappedGenerationPipeline,
                WrappedQueueService,
                {
                    provide: SIGN_OUT_CLEANUP_HOOK,
                    useFactory:
                        (queueService: WrappedQueueService): SignOutCleanupHook =>
                        (userId: number) =>
                            queueService.removeWaitingJobsForUser(userId),
                    inject: [WrappedQueueService]
                }
            ],
            exports: [
                BullModule,
                OsuCacheRepository,
                WrappedReviewRepository,
                WrappedGenerationPipeline,
                WrappedQueueService,
                SIGN_OUT_CLEANUP_HOOK
            ]
        };
    }

    static forWorker(): DynamicModule {
        return {
            module: WrappedModule,
            imports: [
                BullModule.registerQueue({ name: WRAPPED_GENERATION_QUEUE }),
                AuthModule,
                CommunityModule
            ],
            providers: [
                OsuCacheRepository,
                WrappedReviewRepository,
                WrappedGenerationPipeline,
                WrappedGenerationProcessor
            ],
            exports: [OsuCacheRepository, WrappedReviewRepository, WrappedGenerationPipeline]
        };
    }
}
