import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { DrizzleModule } from './common/drizzle/drizzle.module.js';
import { APP_CONFIG, type AppConfig } from './common/env/config.js';
import { EnvModule } from './common/env/env.module.js';
import { RedisModule, getQueueRedisConnectionOptions } from './common/redis/redis.module.js';
import { SecurityModule } from './common/security/security.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CommunityModule } from './modules/community/community.module.js';
import { GlobalModule } from './modules/global/global.module.js';
import { HealthController } from './modules/health/health.controller.js';
import { MediaModule } from './modules/media/media.module.js';
import { OsuApiModule } from './modules/osu-api/osu-api.module.js';
import { SnapshotsQueueModule } from './modules/snapshots/snapshots-queue.module.js';
import { WrappedModule } from './modules/wrapped/wrapped.module.js';

@Module({
    imports: [
        EnvModule,
        DrizzleModule,
        RedisModule,
        SecurityModule,
        OsuApiModule,
        AuthModule,
        AdminModule,
        CommunityModule,
        GlobalModule,
        MediaModule,
        BullModule.forRootAsync({
            inject: [APP_CONFIG],
            useFactory: (config: AppConfig) => ({
                connection: getQueueRedisConnectionOptions(config)
            })
        }),
        SnapshotsQueueModule,
        WrappedModule.forApi()
    ],
    controllers: [HealthController]
})
export class AppModule {}
