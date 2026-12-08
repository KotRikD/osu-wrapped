import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { WRAPPED_SNAPSHOTS_QUEUE } from './snapshots.constants.js';

@Global()
@Module({
    imports: [BullModule.registerQueue({ name: WRAPPED_SNAPSHOTS_QUEUE })],
    exports: [BullModule]
})
export class SnapshotsQueueModule {}
