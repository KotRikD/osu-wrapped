import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { DrizzleModule } from './common/drizzle/drizzle.module.js';
import { APP_CONFIG, type AppConfig } from './common/env/config.js';
import { EnvModule } from './common/env/env.module.js';
import { RedisModule, getQueueRedisConnectionOptions } from './common/redis/redis.module.js';
import { CommunityModule } from './modules/community/community.module.js';
import { GlobalModule } from './modules/global/global.module.js';
import { OsuApiModule } from './modules/osu-api/osu-api.module.js';
import { SnapshotsModule } from './modules/snapshots/snapshots.module.js';
import { WrappedModule } from './modules/wrapped/wrapped.module.js';

@Module({
    imports: [
        EnvModule,
        DrizzleModule,
        RedisModule,
        OsuApiModule,
        CommunityModule,
        GlobalModule,
        WrappedModule.forWorker(),
        SnapshotsModule,
        BullModule.forRootAsync({
            inject: [APP_CONFIG],
            useFactory: (config: AppConfig) => ({
                connection: getQueueRedisConnectionOptions(config)
            })
        })
    ]
})
export class WorkerModule {}
